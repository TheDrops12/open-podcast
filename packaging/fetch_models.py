"""Descarga los modelos de IA a packaging/models para incluirlos en la app (sirve en Mac y en Windows).

    python packaging/fetch_models.py
"""
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "packaging" / "models"
os.environ["HF_HUB_CACHE"] = str(MODELS / "hf")          # Demucs se guarda directo aquí
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
sys.path.insert(0, str(ROOT))

from app.engine import _patch_torchaudio  # noqa: E402

_patch_torchaudio()
from demucs.pretrained import get_model  # noqa: E402
from df.enhance import DEFAULT_MODEL, maybe_download_model  # noqa: E402

get_model("htdemucs")
print("Demucs (htdemucs) listo en", MODELS / "hf")

src = Path(maybe_download_model(DEFAULT_MODEL))
dst = MODELS / "DeepFilterNet3"
if dst.exists():
    shutil.rmtree(dst)
shutil.copytree(src, dst, ignore=shutil.ignore_patterns("*.log"))
print("DeepFilterNet3 listo en", dst)
