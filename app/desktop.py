"""Open Podcast como aplicación de escritorio (Windows y Mac).

Arranca el servidor local en un puerto libre (solo accesible desde este equipo) y lo
muestra en una ventana nativa: WebView2 (el motor de Edge) en Windows y WebKit en Mac.
"""
from __future__ import annotations

import os
import shutil
import socket
import sys
import threading
import time
from pathlib import Path

from .paths import DATA, FROZEN, MAC, RES

# En la app empaquetada no hay consola: los mensajes van a un archivo de registro.
if FROZEN or sys.stdout is None:
    _log = open(DATA / "open-podcast.log", "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr = _log
    import faulthandler
    faulthandler.enable(_log)  # si algo se cuelga o cierra de golpe, queda registrado
    if os.environ.get("OPENPODCAST_DEBUG"):
        faulthandler.dump_traceback_later(int(os.environ["OPENPODCAST_DEBUG"]), repeat=True, file=_log)
    print(f"--- Open Podcast {time.strftime('%Y-%m-%d %H:%M:%S')}")


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Api:
    """Funciones que la interfaz puede llamar (window.pywebview.api.*)."""

    def __init__(self) -> None:
        self._window = None  # privado: pywebview no recorre atributos con _
        self._dest = None  # destino elegido en "Guardar como"

    def choose_destination(self, job_id: str, fmt: str, lang: str = "es") -> dict:
        """Abre el diálogo "Guardar como"; el audio se prepara después, si no se cancela."""
        from .server import final_name, jobs
        import webview

        job = jobs.get(job_id)
        if not job:
            return {"ok": False, "error": "El audio ya no está disponible"}
        name = final_name(job, f".{fmt}", lang)
        start = str(Path.home() / "Music") if (Path.home() / "Music").exists() else str(Path.home())
        kinds = (f"{fmt.upper()} audio (*.{fmt})" if lang == "en" else f"Audio {fmt.upper()} (*.{fmt})",)
        dest = self._window.create_file_dialog(webview.SAVE_DIALOG, directory=start, save_filename=name,
                                              file_types=kinds)
        if not dest:
            return {"ok": False, "cancelled": True}
        self._dest = dest if isinstance(dest, str) else dest[0]
        return {"ok": True}

    def save_final(self, job_id: str) -> dict:
        """Copia el audio ya preparado al destino elegido."""
        from .server import WORK, jobs

        job = jobs.get(job_id)
        if not job or "final" not in job or not self._dest:
            return {"ok": False, "error": "El archivo aún no está listo"}
        try:
            shutil.copyfile(WORK / job_id / job["final"], self._dest)
        except OSError as exc:
            return {"ok": False, "error": exc.strerror or str(exc)}
        return {"ok": True, "path": self._dest}

    def set_theme(self, theme: str) -> None:
        """Pone la barra de título de Windows a juego con el tema (en Mac sigue al sistema)."""
        if MAC or not self._window or not self._window.native:
            return
        form = self._window.native
        if theme == "system":
            form.update_title_bar_theme()
            return
        import ctypes
        dark = ctypes.c_int(theme == "dark")
        ctypes.windll.dwmapi.DwmSetWindowAttribute(  # 20 = DWMWA_USE_IMMERSIVE_DARK_MODE
            ctypes.c_void_p(form.Handle.ToInt64()), 20, ctypes.byref(dark), 4)

    def show_in_folder(self, path: str) -> None:
        import subprocess
        if MAC:
            subprocess.Popen(["open", "-R", path])  # lo muestra seleccionado en el Finder
        else:
            subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])


def main() -> None:
    import uvicorn
    import webview

    from .server import app, enhancer, load_settings

    port = int(os.environ.get("OPENPODCAST_PORT") or 0) or _free_port()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_config=None,
                                           log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()

    def preload():  # los modelos se cargan mientras la ventana se abre
        try:
            enhancer.load()
            enhancer.load_demucs()
        except Exception as exc:
            print("Error al precargar modelos:", exc)

    threading.Thread(target=preload, daemon=True).start()
    for _ in range(200):
        if server.started:
            break
        time.sleep(0.05)

    api = Api()
    theme = load_settings().theme
    window = webview.create_window(
        "Open Podcast", f"http://127.0.0.1:{port}/", js_api=api,
        width=1220, height=900, min_size=(760, 620), text_select=True,
        background_color="#e4e2dc" if theme == "light" else "#141413")
    api._window = window
    window.events.shown += lambda: api.set_theme(theme)
    if MAC:  # el icono lo pone el paquete .app
        webview.start(private_mode=False, storage_path=str(DATA / "webview"))
    else:
        icon = RES / "packaging" / "open-podcast.ico"
        webview.start(gui="edgechromium", icon=str(icon) if icon.exists() else None, private_mode=False,
                      storage_path=str(DATA / "webview"))
    server.should_exit = True


if __name__ == "__main__":
    main()
