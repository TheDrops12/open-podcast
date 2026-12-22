"""Arma dist/OpenPodcast-para-Mac.zip: lo necesario para construir la app en un Mac."""
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "OpenPodcast-para-Mac.zip"
FILES = ["build_mac.sh", "muestras/voz_ruidosa.mp3"]
FILES += [f"packaging/{n}" for n in ("open_podcast_mac.spec", "launcher.py", "requirements-mac.txt",
                                     "fetch_models.py", "smoke_test.py", "make_icon.py", "open-podcast.icns")]
for folder in ("app", "static", "packaging/models"):
    FILES += [p.relative_to(ROOT).as_posix() for p in sorted((ROOT / folder).rglob("*"))
              if p.is_file() and "__pycache__" not in p.parts]

OUT.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for name in FILES + ["LEEME.txt"]:
        src = ROOT / ("packaging/LEEME-MAC.txt" if name == "LEEME.txt" else name)
        info = zipfile.ZipInfo.from_file(src, f"OpenPodcast-para-Mac/{name}")
        info.create_system = 3  # permisos de Unix
        info.external_attr = (0o100755 if name.endswith(".sh") else 0o100644) << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        data = src.read_bytes()
        if name.endswith((".sh", ".py", ".spec")):
            data = data.replace(b"\r\n", b"\n")  # bash en Mac no acepta saltos de línea de Windows
        z.writestr(info, data)
print(OUT, f"{OUT.stat().st_size / 1e6:.0f} MB")
