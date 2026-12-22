"""Crea un perfil de tono a partir de audios ya procesados con Adobe Podcast (u otro).

Uso:
    .venv\\Scripts\\python crear_perfil.py adobe "ruta\\audio1.wav" "ruta\\audio2.wav" ...

Cuantos más ejemplos (distintas voces y micrófonos), más fiel es el perfil.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from app.tone import CENTERS, PROFILES, SR, make_profile


def main() -> None:
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    name, files = sys.argv[1], sys.argv[2:]
    profiles = []
    with tempfile.TemporaryDirectory() as tmp:
        for f in files:
            wav = Path(tmp) / "a.wav"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-ac", "1", "-ar", str(SR),
                            "-c:a", "pcm_f32le", str(wav)], check=True)
            audio, _ = sf.read(wav, dtype="float32")
            profiles.append(make_profile(audio))
            print("analizado:", f)
    PROFILES.mkdir(exist_ok=True)
    out = PROFILES / f"{name}.json"
    out.write_text(json.dumps({
        "name": name,
        "sources": [Path(f).name for f in files],
        "centers_hz": CENTERS.round(1).tolist(),
        "bands_db": np.mean(profiles, axis=0).round(2).tolist(),
    }, indent=1), encoding="utf-8")
    print("perfil guardado en", out)


if __name__ == "__main__":
    main()
