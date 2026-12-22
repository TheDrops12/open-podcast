# Open Podcast: mejora de voz local

Tu propia herramienta para que la voz suene como grabada en un estudio. Corre en tu equipo y abre una página en el navegador. Tus audios no salen de tu ordenador.

## Descargar

En [Releases](https://github.com/TheDrops12/open-podcast/releases):

| Equipo | Archivo |
|---|---|
| Windows con NVIDIA (GeForce / RTX) | `OpenPodcast-1.1.0-Windows-NVIDIA.exe` |
| Windows con AMD, Intel o sin tarjeta | `OpenPodcast-1.1.0-Windows-AMD-Intel.exe` |
| Mac con chip M y macOS 14 o posterior | `OpenPodcast-1.1.0-AppleSilicon.dmg` |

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

El **tema** (del sistema, claro u oscuro) se elige arriba a la derecha y se recuerda al volver a abrir la app.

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

Con otro nombre (por ejemplo, `radio`) creas un perfil nuevo, que aparecerá en el selector **Tono**.

## App de Windows

Hay un instalador por tipo de tarjeta gráfica (Windows 10 u 11 de 64 bits). Si te equivocas, el instalador te avisa:

| Edición | Tarjetas | Cómo acelera |
|---|---|---|
| NVIDIA | GeForce / RTX | CUDA: la más rápida |
| AMD / Intel | Radeon, Arc, integradas | DirectML: separación de música en la GPU, limpieza de voz en el procesador |

Sin tarjeta compatible, las dos funcionan en el procesador (más lento). La app se abre en su propia ventana, no necesita internet, guarda con el diálogo "Guardar como" de Windows y deja sus temporales en `%LOCALAPPDATA%\OpenPodcast` (ahí también está `open-podcast.log` si algo falla).

Para forzar un motor: variable de entorno `OPENPODCAST_DEVICE=cuda`, `directml` o `cpu`.

## App de Mac (procesadores M: M1, M2, M3, M4…)

La app usa la GPU de Apple (Metal) para separar la música y el procesador para limpiar la voz, en una ventana nativa de macOS. Hay que construirla **en un Mac** con macOS 14 o posterior, internet y unos 10 GB libres:

1. En Windows: `.\.venv\Scripts\python packaging\make_mac_zip.py` genera `dist\OpenPodcast-para-Mac.zip`.
2. En el Mac: descomprimirlo y ejecutar `bash build_mac.sh` en la Terminal (pasos detallados en `LEEME.txt`, dentro del ZIP).

El script no usa Homebrew ni administrador: instala todo en `~/OpenPodcast-build`, prueba la app y genera ahí `dist/mac/OpenPodcast-1.1.0-AppleSilicon.dmg`, con modelos y ffmpeg incluidos. Si falla, el detalle queda en `~/OpenPodcast-build/construccion.log`.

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

## Estructura

- `app/engine.py`: separación en capas (Demucs + DeepFilterNet), mezcla y exportación.
- `app/tone.py`: excitador y ecualización adaptativa por perfiles.
- `app/profiles/`: perfiles de tono (`adobe.json`).
- `crear_perfil.py`: crea perfiles a partir de audios de referencia.
- `app/server.py`: servidor local (FastAPI) con trabajos en segundo plano.
- `static/index.html`: interfaz con comparación Original/Mejorado.
- `static/style.css`: estilo de "equipo de estudio" (tema claro y oscuro según el sistema) y animaciones.
- `static/player.js`: mezclador en vivo de las capas y perillas.
- `static/eq.js`: ecualizador paramétrico interactivo y su guía.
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
