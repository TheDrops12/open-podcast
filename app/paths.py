"""Rutas de la app, tanto en desarrollo como empaquetada (PyInstaller).

- RES: archivos de solo lectura que viajan con la app (interfaz, perfiles, modelos, ffmpeg).
- DATA: carpeta escribible del usuario para los trabajos:
  Windows %LOCALAPPDATA%\\OpenPodcast · Mac ~/Library/Application Support/Open Podcast
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
MAC = sys.platform == "darwin"
EXE = ".exe" if os.name == "nt" else ""
RES = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
STATIC = RES / "static"
MODELS = RES / "models"
if not FROZEN and not MODELS.exists():  # en desarrollo, los que se preparan para empaquetar
    MODELS = RES / "packaging" / "models"
BIN = RES / "bin"

if FROZEN and MAC:
    DATA = Path.home() / "Library" / "Application Support" / "Open Podcast"
elif FROZEN:
    DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "OpenPodcast"
else:
    DATA = RES
WORK = DATA / "work"
WORK.mkdir(parents=True, exist_ok=True)
SETTINGS = DATA / "ajustes.json"  # preferencias del usuario (tema)

# Modelos incluidos en la app: no se descarga nada de internet.
if (MODELS / "hf").exists():
    os.environ.setdefault("HF_HUB_CACHE", str(MODELS / "hf"))
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

# En Windows, que ffmpeg no abra ventanas de consola.
NO_WINDOW = 0x08000000 if os.name == "nt" else 0
