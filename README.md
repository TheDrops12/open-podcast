# Open Podcast: local voice enhancer

**English** · [Español](#español)

Your own tool for making a voice sound like it was recorded in a studio. It runs on your computer: your audio never leaves it. The app is available in English and Spanish.

## Download

From [Releases](https://github.com/TheDrops12/open-podcast/releases):

| Computer | File |
|---|---|
| Windows with NVIDIA (GeForce / RTX) | `OpenPodcast-1.3.0-Windows-NVIDIA.exe` |
| Windows with AMD, Intel or no graphics card | `OpenPodcast-1.3.0-Windows-AMD-Intel.exe` |
| Mac with an M chip and macOS 14 or later | `OpenPodcast-1.0.0-AppleSilicon.dmg`, in [version 1.0.0](https://github.com/TheDrops12/open-podcast/releases/tag/v1.0.0) (1.3.0 is on its way) |

The installers aren't signed with a paid certificate, so the system warns you the first time. On Windows: **More info → Run anyway**. On Mac: **System Settings → Privacy & Security → Open Anyway**.

## How it works

When you press **Process**, the audio is split once into layers that add up to exactly the original:

1. **ffmpeg** converts any audio or video to 48 kHz.
2. **Demucs** (Meta's AI) separates the vocals from the **music**.
3. **DeepFilterNet3** cleans the vocals, leaving the **voice** on one side and the **noise** (background, echo, room) on the other.
4. An **enhanced voice** is created with a harmonic exciter (it regenerates the highs) and adaptive equalization towards a tone profile (`adobe` by default).

Then those layers are mixed **live** with three knobs, like the controls in Adobe Enhance v2:

| Knob | What it does |
|---|---|
| **Remove noise** | 0% = original noise, 100% = no noise. 90% by default (keeps a minimal ambience, like Adobe). |
| **Remove music** | 0% = original music, 100% = no music. |
| **Enhance voice** | Blends the clean voice with its original tone (0%) and the voice with a studio tone (100%). |

Turning the knobs doesn't reprocess anything. Drag up/down, or use the wheel or the arrow keys; hold Shift for fine adjustment and double-click to go back to the default. **Original/Enhanced** compares with the untouched audio at the same loudness. Audio is only processed when you press **Save as…**: you choose the folder and name, and the app makes the same mix and applies the equalizer, gentle compression and the chosen loudness.

The **theme** (system, light or dark) and the **language** (English or Spanish) are chosen at the top right and remembered the next time you open the app. Until you choose a language, the app uses your system's.

**Updates:** when it opens, the app asks GitHub which version is the latest and, if there is a newer one for your computer, shows a notice with the download. It doesn't install anything by itself, and nothing about you or your audio is sent. You can turn the notice off or check by hand at the bottom of the window.

## Equalizer

Once the audio is processed, a parametric equalizer appears that you can hear in real time:

- **Drag** a point: horizontal = frequency, vertical = gain. Hold **Shift** for fine adjustment.
- **Wheel** over a point: width (Q).
- **Double-click** the curve: new band (up to 16). Double-click a point: back to 0 dB.
- **Right-click** or **Del**: delete the band.
- **Types**: bell, low and high shelf, high-pass, low-pass and notch.
- **Solo**: isolates the band's range to track down whistles or resonances.
- **Guide**: depending on the point's frequency, explains what that part of the voice is (Rumble, Body, Mud, Nasal, Clarity, Presence, Sibilance, Air) and when to boost or cut it.
- **Quick fixes** ("Shrill", "Boxy", "Radio voice"…) and classic gain sliders.

When you save, the same curve is applied with ffmpeg and the loudness is readjusted to the chosen level.

## Tone profiles

A profile is the average "color" of a processed voice. To fine-tune the Adobe profile, process several different recordings in Adobe Podcast (other voices and microphones) and then run:

```powershell
.\.venv\Scripts\python crear_perfil.py adobe "audio1_adobe.wav" "audio2_adobe.wav" "audio3_adobe.wav"
```

With another name (for example, `radio`) you create a new profile, which will appear in the **Enhanced voice tone** selector.

## Windows app

There is one installer per type of graphics card (64-bit Windows 10 or 11). If you pick the wrong one, the installer tells you:

| Edition | Cards | How it speeds things up |
|---|---|---|
| NVIDIA | GeForce / RTX | CUDA: the fastest |
| AMD / Intel | Radeon, Arc, integrated | DirectML: music separation on the GPU, voice cleanup on the processor |

Without a compatible card, both run on the processor (slower). The app opens in its own window, works without internet, saves with the Windows "Save as" dialog and keeps its temporary files in `%LOCALAPPDATA%\OpenPodcast` (`open-podcast.log` is there too, in case something fails).

To force an engine, set the environment variable `OPENPODCAST_DEVICE=cuda`, `directml` or `cpu`.

## Mac app (M processors: M1, M2, M3, M4…)

The app uses Apple's GPU (Metal) to separate the music and the processor to clean the voice, in a native macOS window. To build it yourself you need **a Mac** with macOS 14 or later, internet and about 10 GB free:

1. On Windows: `.\.venv\Scripts\python packaging\make_mac_zip.py` creates `dist\OpenPodcast-para-Mac.zip`.
2. On the Mac: unzip it and run `bash build_mac.sh` in Terminal (step-by-step instructions, in Spanish, in `LEEME.txt` inside the ZIP).

The script doesn't use Homebrew or need administrator rights: it installs everything in `~/OpenPodcast-build`, tests the app and creates `dist/mac/OpenPodcast-1.3.0-AppleSilicon.dmg` there, with models and ffmpeg included. If it fails, the details are in `~/OpenPodcast-build/construccion.log`.

**Gatekeeper:** without an Apple Developer account the app is only signed locally. It opens normally on the Mac where it was built; on another Mac, the first time you have to try to open it and then go to System Settings → Privacy & Security → **Open Anyway**. With a developer account (99 USD/year), `build_mac.sh` signs and notarizes it if you set `SIGN_IDENTITY` and `NOTARY_PROFILE`.

Temporary files are kept in `~/Library/Application Support/Open Podcast`.

## Development

You need **Python 3.11** (DeepFilterNet has no prebuilt version for 3.12 or later) and [ffmpeg](https://ffmpeg.org/) in the PATH.

```powershell
# NVIDIA environment (.venv)
py -3.11 -m venv .venv
.\.venv\Scripts\python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu126
.\.venv\Scripts\python -m pip install -r requirements.txt pywebview pyinstaller pillow

# AMD / Intel environment (.venv-dml)
py -3.11 -m venv .venv-dml
.\.venv-dml\Scripts\python -m pip install torch-directml "torchaudio==2.4.1"
.\.venv-dml\Scripts\python -m pip install -r requirements.txt pywebview pyinstaller pillow
```

- Desktop window: `.\.venv\Scripts\python -m app.desktop`
- In the browser: `iniciar.bat` (opens http://127.0.0.1:8765)
- Build the installers (needs Inno Setup 6, and having processed one file before so the models are cached):
  `powershell -ExecutionPolicy Bypass -File build.ps1`

The code and its comments are in Spanish. Interface texts are written in Spanish and translated in `static/i18n.js`.

## Structure

- `app/engine.py`: layer separation (Demucs + DeepFilterNet), mixing and export.
- `app/tone.py`: exciter and adaptive equalization by profile.
- `app/profiles/`: tone profiles (`adobe.json`).
- `crear_perfil.py`: creates profiles from reference audio.
- `app/server.py`: local server (FastAPI) with background jobs and settings.
- `static/index.html`: interface with Original/Enhanced comparison.
- `static/i18n.js`: English translation and language switching.
- `static/style.css`: "studio gear" look (light and dark themes) and animations.
- `static/player.js`: live layer mixer and knobs.
- `static/eq.js`: interactive parametric equalizer and its guide.
- `static/updates.js`: new version notice.
- `app/device.py`: picks the acceleration (CUDA, Metal, DirectML or processor).
- `app/desktop.py`: desktop window (pywebview).
- `app/paths.py`: paths in development and in the installed app.
- `packaging/`: icon, PyInstaller and installer configuration.
- `build.ps1`: builds both Windows editions and their installers.
- `build_mac.sh`: builds the Mac app and DMG (Apple Silicon).
- `packaging/make_mac_zip.py`: creates the package to take to a Mac.
- `packaging/smoke_test.py`: automated test for the finished app.
- `packaging/fetch_models.py`: downloads the models to include in the app.
- `work/`: processed files (can be deleted).

## License

Open Podcast's code is under the [MIT](LICENSE) license. The installers also include third-party programs and models, each under its own license, among them [FFmpeg](https://ffmpeg.org/legal.html), [Demucs](https://github.com/adefossez/demucs), [DeepFilterNet](https://github.com/Rikorose/DeepFilterNet) and [PyTorch](https://github.com/pytorch/pytorch).

Independent project, not affiliated with Adobe.

---

# Español

[English](#open-podcast-local-voice-enhancer) · **Español**

Tu propia herramienta para que la voz suene como grabada en un estudio. Corre en tu equipo: tus audios no salen de él. La app está en español y en inglés.

## Descargar

En [Releases](https://github.com/TheDrops12/open-podcast/releases):

| Equipo | Archivo |
|---|---|
| Windows con NVIDIA (GeForce / RTX) | `OpenPodcast-1.3.0-Windows-NVIDIA.exe` |
| Windows con AMD, Intel o sin tarjeta | `OpenPodcast-1.3.0-Windows-AMD-Intel.exe` |
| Mac con chip M y macOS 14 o posterior | `OpenPodcast-1.0.0-AppleSilicon.dmg`, en la [versión 1.0.0](https://github.com/TheDrops12/open-podcast/releases/tag/v1.0.0) (la 1.3.0 está en camino) |

Los instaladores no están firmados con un certificado de pago, así que el sistema avisa la primera vez. En Windows: **Más información → Ejecutar de todas formas**. En Mac: **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**.

## Cómo funciona

Al pulsar **Procesar**, el audio se separa una sola vez en capas que, sumadas, dan exactamente el original:

1. **ffmpeg** convierte cualquier audio o vídeo a 48 kHz.
2. **Demucs** (IA de Meta) separa la parte vocal de la **música**.
3. **DeepFilterNet3** limpia la parte vocal y deja la **voz** por un lado y el **ruido** (fondo, eco, sala) por otro.
4. Se crea una **voz mejorada** con un excitador armónico (regenera agudos) y una ecualización adaptativa hacia un perfil de tono (por defecto, `adobe`).

Después, el navegador mezcla esas capas **en vivo** con tres perillas, como los controles de Adobe Enhance v2:

| Perilla | Qué hace |
|---|---|
| **Sacar ruido** | 0% = ruido original, 100% = sin ruido. Por defecto 90% (deja un ambiente mínimo, como Adobe). |
| **Sacar música** | 0% = música original, 100% = sin música. |
| **Mejorar voz** | Mezcla entre la voz limpia con su tono original (0%) y la voz con tono de estudio (100%). |

Mover las perillas no vuelve a procesar nada. Para girarlas, arrastra arriba/abajo o usa la rueda o las flechas; con Mayús el ajuste es fino y con doble clic vuelven al valor inicial. **Original/Mejorado** compara con el audio sin tocar, al mismo volumen. Solo se procesa al pulsar **Guardar como…**: eliges carpeta y nombre, y el servidor hace la misma mezcla y le aplica el ecualizador, una compresión suave y el volumen elegido.

El **tema** (del sistema, claro u oscuro) y el **idioma** (español o inglés) se eligen arriba a la derecha y se recuerdan al volver a abrir la app. Mientras no elijas idioma, la app usa el de tu sistema.

**Actualizaciones:** al abrirse, la app le pregunta a GitHub cuál es la última versión y, si hay una más nueva para tu equipo, muestra un aviso con la descarga. No instala nada por su cuenta ni envía datos tuyos o de tus audios. Abajo de la ventana puedes apagar el aviso o buscar a mano.

## Ecualizador

Después de mejorar un audio aparece un ecualizador paramétrico que se escucha en tiempo real:

- **Arrastra** un punto: horizontal = frecuencia, vertical = ganancia. Con **Mayús**, ajuste fino.
- **Rueda** sobre un punto: ancho (Q).
- **Doble clic** en la curva: nueva banda (hasta 16). Doble clic en un punto: vuelve a 0 dB.
- **Clic derecho** o **Supr**: borrar la banda.
- **Tipos**: campana, estantes grave y agudo, pasa altos, pasa bajos y muesca.
- **Escuchar sola**: aísla la zona de la banda para localizar silbidos o resonancias.
- **Guía**: según la frecuencia del punto, explica qué es esa zona de la voz (Retumbe, Cuerpo, Barro, Nasal, Claridad, Presencia, Eses, Aire) y cuándo subirla o bajarla.
- **Arreglos rápidos** ("Chillona", "Encajonada", "Voz de radio"…) y barras de ganancia clásicas.

Al guardar, la misma curva se aplica con ffmpeg y el volumen se reajusta al nivel elegido.

## Perfiles de tono

Un perfil es el "color" medio de una voz procesada. Para afinar el perfil de Adobe, procesa en Adobe Podcast varios audios distintos (otras voces y micrófonos) y luego:

```powershell
.\.venv\Scripts\python crear_perfil.py adobe "audio1_adobe.wav" "audio2_adobe.wav" "audio3_adobe.wav"
```

Con otro nombre (por ejemplo, `radio`) creas un perfil nuevo, que aparecerá en el selector **Tono de la voz mejorada**.

## App de Windows

Hay un instalador por tipo de tarjeta gráfica (Windows 10 u 11 de 64 bits). Si te equivocas, el instalador te avisa:

| Edición | Tarjetas | Cómo acelera |
|---|---|---|
| NVIDIA | GeForce / RTX | CUDA: la más rápida |
| AMD / Intel | Radeon, Arc, integradas | DirectML: separación de música en la GPU, limpieza de voz en el procesador |

Sin tarjeta compatible, las dos funcionan en el procesador (más lento). La app se abre en su propia ventana, funciona sin internet, guarda con el diálogo "Guardar como" de Windows y deja sus temporales en `%LOCALAPPDATA%\OpenPodcast` (ahí también está `open-podcast.log` si algo falla).

Para forzar un motor: variable de entorno `OPENPODCAST_DEVICE=cuda`, `directml` o `cpu`.

## App de Mac (procesadores M: M1, M2, M3, M4…)

La app usa la GPU de Apple (Metal) para separar la música y el procesador para limpiar la voz, en una ventana nativa de macOS. Para construirla tú hace falta **un Mac** con macOS 14 o posterior, internet y unos 10 GB libres:

1. En Windows: `.\.venv\Scripts\python packaging\make_mac_zip.py` genera `dist\OpenPodcast-para-Mac.zip`.
2. En el Mac: descomprimirlo y ejecutar `bash build_mac.sh` en la Terminal (pasos detallados en `LEEME.txt`, dentro del ZIP).

El script no usa Homebrew ni administrador: instala todo en `~/OpenPodcast-build`, prueba la app y genera ahí `dist/mac/OpenPodcast-1.3.0-AppleSilicon.dmg`, con modelos y ffmpeg incluidos. Si falla, el detalle queda en `~/OpenPodcast-build/construccion.log`.

**Gatekeeper:** sin cuenta de Apple Developer la app va firmada solo localmente. En el Mac donde se construyó abre normal; en otro Mac, la primera vez hay que intentar abrirla y luego ir a Ajustes del Sistema → Privacidad y seguridad → **Abrir igualmente**. Con cuenta de desarrollador (99 USD/año), `build_mac.sh` firma y notariza si defines `SIGN_IDENTITY` y `NOTARY_PROFILE`.

Los trabajos temporales quedan en `~/Library/Application Support/Open Podcast`.

## Desarrollo

Necesitas **Python 3.11** (DeepFilterNet no tiene versión precompilada para 3.12 o posterior) y [ffmpeg](https://ffmpeg.org/) en el PATH.

```powershell
# Entorno NVIDIA (.venv)
py -3.11 -m venv .venv
.\.venv\Scripts\python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu126
.\.venv\Scripts\python -m pip install -r requirements.txt pywebview pyinstaller pillow

# Entorno AMD / Intel (.venv-dml)
py -3.11 -m venv .venv-dml
.\.venv-dml\Scripts\python -m pip install torch-directml "torchaudio==2.4.1"
.\.venv-dml\Scripts\python -m pip install -r requirements.txt pywebview pyinstaller pillow
```

- Ventana de escritorio: `.\.venv\Scripts\python -m app.desktop`
- En el navegador: `iniciar.bat` (abre http://127.0.0.1:8765)
- Construir el instalador (necesita Inno Setup 6 y haber procesado un audio una vez, para tener los modelos en caché):
  `powershell -ExecutionPolicy Bypass -File build.ps1`

Los textos de la interfaz se escriben en español y se traducen en `static/i18n.js`.

## Estructura

- `app/engine.py`: separación en capas (Demucs + DeepFilterNet), mezcla y exportación.
- `app/tone.py`: excitador y ecualización adaptativa por perfiles.
- `app/profiles/`: perfiles de tono (`adobe.json`).
- `crear_perfil.py`: crea perfiles a partir de audios de referencia.
- `app/server.py`: servidor local (FastAPI) con trabajos en segundo plano y ajustes.
- `static/index.html`: interfaz con comparación Original/Mejorado.
- `static/i18n.js`: traducción al inglés y cambio de idioma.
- `static/style.css`: estilo de "equipo de estudio" (temas claro y oscuro) y animaciones.
- `static/player.js`: mezclador en vivo de las capas y perillas.
- `static/eq.js`: ecualizador paramétrico interactivo y su guía.
- `static/updates.js`: aviso de versión nueva.
- `app/device.py`: elige la aceleración (CUDA, DirectML o procesador).
- `app/desktop.py`: ventana de escritorio (pywebview / WebView2).
- `app/paths.py`: rutas en desarrollo y en la app instalada.
- `packaging/`: icono, configuración de PyInstaller y del instalador.
- `build.ps1`: construye las dos ediciones de Windows y sus instaladores.
- `build_mac.sh`: construye la app y el DMG de Mac (Apple Silicon).
- `packaging/make_mac_zip.py`: arma el paquete para llevar al Mac.
- `packaging/smoke_test.py`: prueba automática que usa `build_mac.sh`.
- `packaging/fetch_models.py`: descarga los modelos para incluirlos en la app.
- `work/`: archivos procesados (se puede borrar).

## Licencia

El código de Open Podcast usa la licencia [MIT](LICENSE). Los instaladores incluyen además programas y modelos de terceros, cada uno con su propia licencia: entre ellos [FFmpeg](https://ffmpeg.org/legal.html), [Demucs](https://github.com/adefossez/demucs), [DeepFilterNet](https://github.com/Rikorose/DeepFilterNet) y [PyTorch](https://github.com/pytorch/pytorch).

Proyecto independiente, sin relación con Adobe.
