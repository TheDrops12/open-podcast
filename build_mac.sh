#!/bin/bash
# Construye y prueba Open Podcast para Mac con procesador M: "Open Podcast.app" y un DMG.
#
#   bash build_mac.sh
#
# Requisitos: macOS 14 o posterior, internet y unos 10 GB libres. No usa Homebrew ni administrador:
# Python y todo lo demás quedan dentro de ~/OpenPodcast-build, que se puede borrar al terminar.
# Opcional, para distribuir sin avisos de Gatekeeper (necesita cuenta de Apple Developer):
#   SIGN_IDENTITY="Developer ID Application: Tu Nombre (TEAMID)"  NOTARY_PROFILE="perfil-notarytool"
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HOME/OpenPodcast-build"

fail() { echo; echo "ERROR: $*"; exit 1; }

[[ "$(uname -s)" == "Darwin" ]] || fail "este script se ejecuta en un Mac."
# hw.optional.arm64 detecta el chip aunque la Terminal corra con Rosetta
[[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" == "1" ]] || fail "este Mac no tiene procesador M."
[[ "$(uname -m)" == "arm64" ]] || exec arch -arm64 /bin/bash "$0" "$@"
OS="$(sw_vers -productVersion)"
[[ "${OS%%.*}" -ge 14 ]] || fail "hace falta macOS 14 o posterior (este tiene $OS): PyTorch no funciona en versiones anteriores."
if ! xcode-select -p >/dev/null 2>&1; then
  xcode-select --install || true
  fail "faltan las herramientas de Apple. Acepta la ventana que se abrió, espera a que termine y vuelve a ejecutar este script."
fi
FREE="$(df -g "$HOME" | awk 'NR==2 {print $4}')"
[[ "$FREE" -ge 10 ]] || fail "quedan $FREE GB libres y hacen falta unos 10."

# Se trabaja siempre en una carpeta local: un USB o iCloud Drive rompen los enlaces y la firma de la app.
mkdir -p "$ROOT"
if [[ "$SRC" != "$ROOT" ]]; then
  for d in app static packaging muestras; do
    mkdir -p "$ROOT/$d"
    rsync -a --delete --exclude bin-mac "$SRC/$d/" "$ROOT/$d/"
  done
  cp "$SRC/build_mac.sh" "$ROOT/build_mac.sh"
fi
cd "$ROOT"
xattr -cr app static packaging muestras 2>/dev/null || true
LOG="$ROOT/construccion.log"
exec > >(tee "$LOG") 2>&1
trap 'echo; echo "ERROR en la línea $LINENO. El detalle está en: $LOG"' ERR
echo "Open Podcast para Mac · macOS $OS · $(sysctl -n machdep.cpu.brand_string)"

PKG="$ROOT/packaging"; VENV="$ROOT/.venv-mac"; TOOLS="$ROOT/.herramientas"
export UV_PYTHON_INSTALL_DIR="$TOOLS/python" UV_CACHE_DIR="$TOOLS/cache" UV_NO_MODIFY_PATH=1
export PYTHONUTF8=1

echo "==> 1/7 Python y bibliotecas (la primera vez descarga cerca de 1 GB)"
if [[ ! -x "$TOOLS/uv" ]]; then
  curl -LsSf "https://astral.sh/uv/0.14.0/install.sh" -o "$ROOT/uv-install.sh"
  UV_INSTALL_DIR="$TOOLS" sh "$ROOT/uv-install.sh"
fi
[[ -x "$VENV/bin/python" ]] || "$TOOLS/uv" venv --python 3.11 --python-preference only-managed "$VENV"
"$TOOLS/uv" pip install --python "$VENV/bin/python" -r "$PKG/requirements-mac.txt"

echo "==> 2/7 Modelos de IA"
if [[ -f "$PKG/models/DeepFilterNet3/config.ini" && -d "$PKG/models/hf" ]]; then
  echo "    incluidos en el paquete"
else
  "$VENV/bin/python" "$PKG/fetch_models.py"
fi

echo "==> 3/7 ffmpeg"
mkdir -p "$PKG/bin-mac"
cp "$("$VENV/bin/python" -c 'import imageio_ffmpeg as i; print(i.get_ffmpeg_exe())')" "$PKG/bin-mac/ffmpeg"
chmod +x "$PKG/bin-mac/ffmpeg"
# se guarda la lista antes de buscar: con pipefail, "ffmpeg | grep -q" puede fallar sin motivo
FILTERS="$("$PKG/bin-mac/ffmpeg" -hide_banner -filters 2>/dev/null)"
ENCODERS="$("$PKG/bin-mac/ffmpeg" -hide_banner -encoders 2>/dev/null)"
for f in loudnorm ebur128 acompressor alimiter equalizer highpass lowpass bandreject bass treble; do
  grep -qw "$f" <<<"$FILTERS" || fail "a este ffmpeg le falta el filtro $f."
done
grep -q libmp3lame <<<"$ENCODERS" || fail "este ffmpeg no puede exportar MP3."

echo "==> 4/7 Prueba de la IA en este Mac"
PATH="$PKG/bin-mac:$PATH" "$VENV/bin/python" -W ignore "$PKG/smoke_test.py" engine "$ROOT/muestras/voz_ruidosa.mp3"

echo "==> 5/7 Open Podcast.app (unos minutos)"
"$VENV/bin/python" -m PyInstaller "$PKG/open_podcast_mac.spec" --noconfirm --clean --log-level WARN \
  --distpath "$ROOT/dist/mac" --workpath "$ROOT/build/mac"
APP="$ROOT/dist/mac/Open Podcast.app"
if [[ -n "${SIGN_IDENTITY:-}" ]]; then
  codesign --force --deep --options runtime --timestamp --sign "$SIGN_IDENTITY" "$APP"
fi
codesign --verify --deep "$APP"

echo "==> 6/7 Prueba de la app terminada (se abre y se cierra sola)"
OPENPODCAST_PORT=8799 "$APP/Contents/MacOS/Open Podcast" & APP_PID=$!
if "$VENV/bin/python" "$PKG/smoke_test.py" app "$ROOT/muestras/voz_ruidosa.mp3" 8799 AppleSilicon.dmg; then OK=1; else OK=0; fi
kill "$APP_PID" 2>/dev/null || true
wait "$APP_PID" 2>/dev/null || true
if [[ "$OK" != 1 ]]; then
  echo "--- registro de la app"
  tail -60 "$HOME/Library/Application Support/Open Podcast/open-podcast.log" || true
  fail "la app no pasó la prueba. El detalle está en: $LOG"
fi

echo "==> 7/7 Instalador DMG"
STAGE="$ROOT/build/dmg"; rm -rf "$STAGE"; mkdir -p "$STAGE"
ditto "$APP" "$STAGE/Open Podcast.app"; ln -s /Applications "$STAGE/Aplicaciones"
DMG="$ROOT/dist/mac/OpenPodcast-1.3.0-AppleSilicon.dmg"; rm -f "$DMG"
hdiutil create -volname "Open Podcast" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null
rm -rf "$STAGE"
if [[ -n "${SIGN_IDENTITY:-}" && -n "${NOTARY_PROFILE:-}" ]]; then
  codesign --sign "$SIGN_IDENTITY" --timestamp "$DMG"
  xcrun notarytool submit "$DMG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG"
fi
echo
echo "LISTO. Instalador: $DMG"
if [[ -z "${CI:-}" ]]; then
  echo "Se abre ahora: arrastra Open Podcast a Aplicaciones."
  open "$DMG" || true
fi
