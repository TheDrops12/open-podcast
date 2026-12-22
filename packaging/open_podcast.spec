# PyInstaller: empaqueta Open Podcast en una carpeta con todo incluido.
# Se ejecuta una vez por edición (cada una con su entorno de Python):
#   OPENPODCAST_EDITION=cuda      → .venv      (PyTorch con CUDA, para NVIDIA)
#   OPENPODCAST_EDITION=directml  → .venv-dml  (PyTorch + DirectML, para AMD/Intel)
# Lo más fácil es usar build.ps1, que hace todo.
import os
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules

ROOT = Path(SPECPATH).parent
PKG = ROOT / "packaging"
EDITION = os.environ.get("OPENPODCAST_EDITION", "cuda")

datas = [
    (str(ROOT / "static"), "static"),
    (str(ROOT / "app" / "profiles"), "app/profiles"),
    (str(PKG / "models"), "models"),
    (str(PKG / "bin"), "bin"),
    (str(PKG / "open-podcast.ico"), "packaging"),
]
datas += collect_data_files("demucs") + collect_data_files("df") + collect_data_files("webview")
binaries = collect_dynamic_libs("libdf")
def submodules_from_files(pkg):
    """Como collect_submodules, pero sin importar el paquete (df falla al importarse aquí
    porque necesita el parche de torchaudio que la app aplica al arrancar)."""
    import importlib.util
    root = Path(importlib.util.find_spec(pkg).submodule_search_locations[0])
    return [pkg + "." + ".".join(p.relative_to(root).with_suffix("").parts).replace(".__init__", "")
            for p in root.rglob("*.py") if p.name != "__init__.py" or p.parent != root]


SKIP = ("df.scripts", "df.train", "df.evaluation_utils", "df.visualization", "df.stoi", "df.sepm")
hidden = ([m for m in submodules_from_files("df") if not m.startswith(SKIP)] + collect_submodules("demucs") + collect_submodules("uvicorn")
          + ["libdf", "app.server", "app.engine", "app.tone", "app.device", "app.paths"])
if EDITION == "directml":
    datas += collect_data_files("torch_directml")
    binaries += collect_dynamic_libs("torch_directml")
    hidden += collect_submodules("torch_directml")

a = Analysis(
    [str(PKG / "launcher.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hidden,
    excludes=["tkinter", "matplotlib", "IPython", "jupyter", "pytest", "tensorboard", "torchvision"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="Open Podcast",
    icon=str(PKG / "open-podcast.ico"),
    version=str(PKG / "version.txt"),
    console=False,
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, upx=False, name="Open Podcast")
