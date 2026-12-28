"""Servidor web local: separa el audio en capas y exporta la mezcla final."""
from __future__ import annotations

import json
import shutil
import threading
import uuid
import webbrowser
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import VERSION
from .engine import DEFAULT_MIX, REMOVE_RANGE_DB, Enhancer
from .paths import FROZEN, MAC, SETTINGS, STATIC, WORK
from .tone import PROFILES
STEMS = ("voice", "enh", "noise", "music")

app = FastAPI(title="Open Podcast")
enhancer = Enhancer()
jobs: dict[str, dict] = {}
queue_lock = threading.Lock()  # un trabajo a la vez en la GPU


def list_profiles() -> list[str]:
    return sorted(p.stem for p in PROFILES.glob("*.json"))


def _run_job(job_id: str, src: Path, profile: str | None) -> None:
    job = jobs[job_id]

    def progress(stage: str, value: float) -> None:
        job.update(stage=stage, progress=round(value, 3))

    try:
        with queue_lock:
            job["meta"] = enhancer.analyze(src, WORK / job_id, profile, progress=progress)
        job.update(status="done")
    except Exception as exc:  # se muestra en la interfaz
        job.update(status="error", error=str(exc))


@app.post("/api/enhance")
async def create_job(file: UploadFile = File(...), profile: str = Form("adobe")):
    if profile and profile not in list_profiles():
        raise HTTPException(400, "Perfil no encontrado")
    job_id = uuid.uuid4().hex[:12]
    folder = WORK / job_id
    folder.mkdir()
    suffix = Path(file.filename or "audio").suffix or ".bin"
    src = folder / f"input{suffix}"
    with src.open("wb") as fh:
        shutil.copyfileobj(file.file, fh)
    jobs[job_id] = {"id": job_id, "name": file.filename, "status": "running",
                    "stage": "En cola", "progress": 0}
    threading.Thread(target=_run_job, args=(job_id, src, profile or None), daemon=True).start()
    return jobs[job_id]


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "No existe")
    return jobs[job_id]


@app.get("/api/jobs/{job_id}/stem/{name}")
def get_stem(job_id: str, name: str):
    path = WORK / job_id / f"stem_{name}.wav"
    if job_id not in jobs or name not in STEMS or not path.exists():
        raise HTTPException(404, "No existe")
    return FileResponse(path, media_type="audio/wav")


class RenderRequest(BaseModel):
    mix: dict = DEFAULT_MIX
    bands: list[dict] = []
    loudness: float = -21
    fmt: str = "wav"


@app.post("/api/jobs/{job_id}/render")
def render(job_id: str, req: RenderRequest):
    """Hace la mezcla elegida en el navegador y le aplica ecualizador y volumen."""
    job = jobs.get(job_id)
    if not job or job.get("status") != "done":
        raise HTTPException(404, "No existe")
    if req.fmt not in ("wav", "mp3"):
        raise HTTPException(400, "Formato no válido")
    loudness = max(-30.0, min(req.loudness, -10.0))
    dst = WORK / job_id / f"final.{req.fmt}"
    try:
        with queue_lock:
            silent = enhancer.render(WORK / job_id, dst, req.mix, req.bands[:16], loudness, req.fmt,
                                     job["meta"]["channels"])
    except Exception as exc:  # el detalle va al registro; en la interfaz, un mensaje corto
        print("Error al exportar:", exc)
        raise HTTPException(500, "falló la preparación del audio") from exc
    job["final"] = dst.name
    return {"ok": True, "silent": silent}


def final_name(job: dict, ext: str, lang: str = "es") -> str:
    return f"{Path(job['name'] or 'audio').stem}_{'enhanced' if lang == 'en' else 'mejorado'}{ext}"


@app.get("/api/jobs/{job_id}/final")
def get_final(job_id: str, lang: str = "es"):
    job = jobs.get(job_id)
    if not job or "final" not in job:
        raise HTTPException(404, "Aún no está listo")
    path = WORK / job_id / job["final"]
    return FileResponse(path, filename=final_name(job, path.suffix, lang))


def edition() -> str:
    """Final del nombre del instalador de esta edición; vacío si se usa desde el código."""
    if not FROZEN:
        return ""
    if MAC:
        return "AppleSilicon.dmg"
    import torch
    return "Windows-NVIDIA.exe" if torch.version.cuda else "Windows-AMD-Intel.exe"


@app.get("/api/status")
def status():
    s = load_settings()
    return {"device": enhancer.status(), "profiles": list_profiles(), "default_mix": DEFAULT_MIX,
            "remove_range_db": REMOVE_RANGE_DB,
            "update": {"version": VERSION, "edition": edition(), "auto": s.updates, "skip": s.skip}}


class Settings(BaseModel):
    theme: Literal["system", "light", "dark"] = "system"
    lang: Literal["system", "es", "en"] = "system"
    updates: bool = True  # avisar si hay una versión nueva
    skip: str = ""  # versión de la que no se quiere volver a avisar


def load_settings() -> Settings:
    try:
        return Settings(**json.loads(SETTINGS.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError):  # no existe o está dañado
        return Settings()


@app.put("/api/settings")
def put_settings(settings: Settings):
    # En un archivo y no en localStorage: la app de escritorio cambia de puerto en cada
    # arranque y el navegador lo trataría como otro sitio. Solo cambia lo que se envía.
    settings = load_settings().model_copy(update=settings.model_dump(exclude_unset=True))
    SETTINGS.write_text(json.dumps(settings.model_dump()), encoding="utf-8")
    return settings


@app.get("/", response_class=HTMLResponse)
def index():
    """La página sale ya con el tema y el idioma elegidos, para que no parpadee al abrir."""
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    s = load_settings()
    html = html.replace('data-theme="system" data-lang="system"', f'data-theme="{s.theme}" data-lang="{s.lang}"', 1)
    return HTMLResponse(html, headers={"Cache-Control": "no-store"})


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")


def main() -> None:
    import uvicorn

    def preload():
        enhancer.load()
        enhancer.load_demucs()

    threading.Thread(target=preload, daemon=True).start()
    threading.Timer(1.5, lambda: webbrowser.open("http://127.0.0.1:8765")).start()
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")


if __name__ == "__main__":
    main()
