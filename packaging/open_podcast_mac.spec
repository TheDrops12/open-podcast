# PyInstaller para Mac con procesador M (Apple Silicon): genera "Open Podcast.app".
# Se usa desde build_mac.sh, en un Mac.
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules

ROOT = Path(SPECPATH).parent
PKG = ROOT / "packaging"


def submodules_from_files(pkg):
    """Como collect_submodules, pero sin importar el paquete (df necesita un parche al importarse)."""
    import importlib.util
    root = Path(importlib.util.find_spec(pkg).submodule_search_locations[0])
    return [pkg + "." + ".".join(p.relative_to(root).with_suffix("").parts).replace(".__init__", "")
            for p in root.rglob("*.py") if p.name != "__init__.py" or p.parent != root]


SKIP = ("df.scripts", "df.train", "df.evaluation_utils", "df.visualization", "df.stoi", "df.sepm")
hidden = ([m for m in submodules_from_files("df") if not m.startswith(SKIP)]
          + collect_submodules("demucs") + collect_submodules("uvicorn")
          + ["libdf", "app.server", "app.engine", "app.tone", "app.device", "app.paths"])

datas = [
    (str(ROOT / "static"), "static"),
    (str(ROOT / "app" / "profiles"), "app/profiles"),
    (str(PKG / "models"), "models"),
]
datas += collect_data_files("demucs") + collect_data_files("df") + collect_data_files("webview")
# ffmpeg va como binario (no como dato) para que quede firmado junto con la app
binaries = collect_dynamic_libs("libdf") + [(str(PKG / "bin-mac" / "ffmpeg"), "bin")]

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
    console=False,
    upx=False,
    target_arch="arm64",
    codesign_identity=None,   # firma ad-hoc; con cuenta de Apple Developer se pone aquí la identidad
)
coll = COLLECT(exe, a.binaries, a.datas, upx=False, name="Open Podcast")
app = BUNDLE(
    coll,
    name="Open Podcast.app",
    icon=str(PKG / "open-podcast.icns"),
    bundle_identifier="app.openpodcast.desktop",
    version="1.2.0",
    info_plist={
        "CFBundleDisplayName": "Open Podcast",
        # sin esto, macOS le dice a la ventana que el idioma siempre es inglés
        "CFBundleDevelopmentRegion": "en",
        "CFBundleLocalizations": ["en", "es"],
        "CFBundleShortVersionString": "1.2.0",
        "LSMinimumSystemVersion": "14.0",   # lo exige PyTorch
        "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},   # la ventana lee 127.0.0.1
        "LSArchitecturePriority": ["arm64"],
        "NSHighResolutionCapable": True,
        "NSRequiresAquaSystemAppearance": False,   # respeta el modo oscuro del sistema
        "LSApplicationCategoryType": "public.app-category.music",
    },
)
