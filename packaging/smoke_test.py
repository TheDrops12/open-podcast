"""Prueba rápida que usa build_mac.sh.

    smoke_test.py engine audio          compara la separación en la GPU con la del procesador
    smoke_test.py app audio puerto instalador
                                        sube, procesa y exporta un audio con la app abierta, y comprueba
                                        su versión y el instalador que buscaría para actualizarse
"""
import json
import sys
import time
import urllib.request
import uuid
from pathlib import Path


def engine(path: Path) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    import tempfile

    import numpy as np
    import soundfile as sf
    import torch

    from app.engine import Enhancer

    e = Enhancer()
    e.load_demucs()
    print("    motor:", e.status()["label"], "| música en", e.demucs_device, "| voz en", e.df_device, e.notes or "")
    with tempfile.TemporaryDirectory() as d:
        e.decode(path, Path(d) / "a.wav")
        x = sf.read(Path(d) / "a.wav", dtype="float32")[0][: 48000 * 8]
    t = time.time()
    gpu = e.separate_vocals(x)
    print(f"    separación: {time.time() - t:.1f} s para {len(x) / 48000:.0f} s de audio")
    if str(e.demucs_device) != "cpu":
        e._demucs.to("cpu")
        e.demucs_device = torch.device("cpu")
        cpu = e.separate_vocals(x)
        corr = float(np.corrcoef(gpu, cpu)[0, 1])
        print(f"    parecido entre GPU y procesador: {corr:.4f}")
        if not corr > 0.95:
            sys.exit("    La GPU da un resultado distinto al del procesador.")
    voz = e.denoise(x, 100)
    if not (np.isfinite(voz).all() and np.abs(voz).max() > 0.001):
        sys.exit("    La limpieza de voz no dio un audio válido.")


def app(path: Path, port: str, installer: str) -> None:
    base = f"http://127.0.0.1:{port}"

    def call(url, data=None, kind="application/json"):
        req = urllib.request.Request(base + url, data, {"Content-Type": kind} if data else {})
        return urllib.request.urlopen(req, timeout=120).read()

    for _ in range(120):  # la primera apertura puede tardar: macOS revisa cada biblioteca
        try:
            status = json.loads(call("/api/status"))
            break
        except OSError:
            time.sleep(1)
    else:
        sys.exit("    La app no respondió en 2 minutos.")
    print("    motor:", status["device"]["label"])
    source = (Path(__file__).resolve().parent.parent / "app" / "__init__.py").read_text(encoding="utf-8")
    expected, up = (source.split('"')[1], installer), status["update"]
    if (up["version"], up["edition"]) != expected:
        sys.exit(f"    Versión o edición equivocada: {up}, se esperaba {expected}")
    print("    versión:", *expected)
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="profile"\r\n\r\nadobe\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="prueba.mp3"\r\n'
            f"Content-Type: audio/mpeg\r\n\r\n").encode() + path.read_bytes() + f"\r\n--{b}--\r\n".encode()
    jid = json.loads(call("/api/enhance", body, f"multipart/form-data; boundary={b}"))["id"]
    t = time.time()
    while True:
        job = json.loads(call(f"/api/jobs/{jid}"))
        if job["status"] == "error":
            sys.exit(f"    Error al procesar: {job.get('error')}")
        if job["status"] == "done":
            break
        if time.time() - t > 600:
            sys.exit("    El procesamiento tardó más de 10 minutos.")
        time.sleep(0.5)
    print(f"    procesado en {time.time() - t:.1f} s")
    for fmt in ("wav", "mp3"):
        call(f"/api/jobs/{jid}/render", json.dumps({
            "mix": {"noise": .9, "music": 1, "enhance": 1}, "loudness": -21, "fmt": fmt,
            "bands": [{"type": "peaking", "f": 1000, "g": 2, "q": 1}]}).encode())
        out = call(f"/api/jobs/{jid}/final")
        if len(out) < 10_000:
            sys.exit(f"    La exportación a {fmt} salió vacía.")
        print(f"    exportación {fmt}: {len(out) // 1024} KB")


if sys.argv[1] == "engine":
    engine(Path(sys.argv[2]))
else:
    app(Path(sys.argv[2]), *sys.argv[3:5])
