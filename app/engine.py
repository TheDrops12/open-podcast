"""Motor de mejora de voz.

Al procesar, el audio se separa UNA vez en capas que suman exactamente el original:

    original = voz + ruido + música

  1. ffmpeg decodifica cualquier formato a 48 kHz mono.
  2. Demucs (IA de Meta) separa la parte vocal de la música.
  3. DeepFilterNet3 limpia la parte vocal: voz = DF(vocal); ruido = vocal - voz.
  4. voz_mejorada = excitador armónico + ecualización adaptativa hacia un perfil (Adobe).

El navegador mezcla las capas en vivo con tres perillas (sacar ruido, sacar música,
mejorar voz). Al descargar, el servidor hace la misma mezcla y le aplica ecualizador,
compresión suave y volumen.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import threading
import types
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

from . import tone
from .device import detect
from .paths import BIN, EXE, MODELS, NO_WINDOW

SR = 48_000
CHUNK_SECONDS = 30
OVERLAP_SECONDS = 1


def _patch_torchaudio() -> None:
    """DeepFilterNet importa un módulo que las versiones nuevas de torchaudio quitaron."""
    try:
        import torchaudio.backend.common  # noqa: F401
    except Exception:
        mod = types.ModuleType("torchaudio.backend.common")

        @dataclass
        class AudioMetaData:  # firma mínima que usa df.io
            sample_rate: int = 0
            num_frames: int = 0
            num_channels: int = 0
            bits_per_sample: int = 0
            encoding: str = ""

        mod.AudioMetaData = AudioMetaData
        backend = sys.modules.get("torchaudio.backend") or types.ModuleType("torchaudio.backend")
        backend.common = mod
        sys.modules["torchaudio.backend"] = backend
        sys.modules["torchaudio.backend.common"] = mod


def find_ffmpeg() -> str:
    bundled = BIN / f"ffmpeg{EXE}"
    if bundled.exists():
        return str(bundled)
    path = shutil.which("ffmpeg")
    if not path and sys.platform == "darwin":  # al abrir desde el Finder, el PATH no incluye Homebrew
        path = next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if Path(p).exists()), None)
    if not path:
        raise RuntimeError("No se encontró ffmpeg. Instálalo y asegúrate de que esté en el PATH.")
    return path


def _run(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                          creationflags=NO_WINDOW)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg falló:\n{proc.stderr[-2000:]}")


def _patch_demucs_for_directml() -> None:
    """DirectML no admite números complejos. En Demucs solo la transformada de Fourier
    (STFT/ISTFT) los usa: esa parte va al procesador y la red neuronal sigue en la GPU."""
    from demucs.htdemucs import HTDemucs

    if getattr(HTDemucs, "_op_patched", False):
        return
    spec, mask, ispec, fwd = HTDemucs._spec, HTDemucs._mask, HTDemucs._ispec, HTDemucs.forward

    def _spec(self, x):
        return spec(self, x.cpu())

    def _mask(self, z, m):
        return mask(self, z, m.cpu())

    def _ispec(self, z, length=None, scale=0):
        return ispec(self, z, length, scale).to(self._op_device)

    def forward(self, mix):
        self._op_device = mix.device
        return fwd(self, mix)

    HTDemucs._spec, HTDemucs._mask, HTDemucs._ispec, HTDemucs.forward = _spec, _mask, _ispec, forward
    HTDemucs._op_patched = True


class Enhancer:
    def __init__(self) -> None:
        self._model = None
        self._state = None
        self._demucs = None
        self._lock = threading.Lock()
        self._load_lock = threading.Lock()
        self.info = None              # tarjeta detectada (ver device.py)
        self.df_device = None         # dónde corre DeepFilterNet
        self.demucs_device = None     # dónde corre Demucs
        self.notes: list[str] = []    # avisos (p. ej. un modelo que tuvo que pasar a CPU)

    def load(self) -> None:
        with self._load_lock:
            if self._model is not None:
                return
            _patch_torchaudio()
            import torch
            import df.enhance  # noqa: F401
            dfe = sys.modules["df.enhance"]  # el paquete tapa el módulo con la función homónima

            self.info = detect()
            # En Mac este modelo va al procesador: es liviano y la GPU de Apple no admite todas sus operaciones
            dev = torch.device("cpu") if self.info.backend == "mps" else self.info.device
            dfe.get_device = lambda: dev      # DeepFilterNet solo conoce CUDA/CPU: lo redirigimos
            base = MODELS / "DeepFilterNet3"
            kw = {"model_base_dir": str(base)} if base.exists() else {}
            self._model, self._state, _ = dfe.init_df(log_level="ERROR", log_file=None, **kw)
            self.df_device = dev
            if self.info.backend not in ("cpu", "mps"):
                try:  # prueba corta: si el driver no soporta alguna operación, se usa la CPU
                    with torch.no_grad():
                        dfe.enhance(self._model, self._state, torch.zeros(1, SR // 2))
                except Exception as exc:
                    cpu = torch.device("cpu")
                    dfe.get_device = lambda: cpu
                    self._model.to(cpu)
                    self.df_device = cpu
                    self.notes.append(f"Limpieza de voz en CPU ({type(exc).__name__})")

    def load_demucs(self):
        self.load()
        with self._load_lock:
            if self._demucs is not None:
                return self._demucs
            import torch
            from demucs.apply import apply_model
            from demucs.pretrained import get_model

            if self.info.backend == "directml":
                _patch_demucs_for_directml()
            model = get_model("htdemucs").eval()
            dev = self.info.device
            if self.info.backend != "cpu":
                try:
                    model.to(dev)
                    with torch.no_grad():
                        # segmento completo: así DirectML compila sus shaders al abrir y no con el primer audio
                        seg = int(float(model.max_allowed_segment) * model.samplerate)
                        apply_model(model, torch.randn(1, 2, seg) * 0.1, device=dev, split=True, progress=False)
                except Exception as exc:
                    dev = torch.device("cpu")
                    self.notes.append(f"Separación de música en CPU ({type(exc).__name__})")
            model.to(dev)
            self.demucs_device = dev
            self._demucs = model
            return model

    def status(self) -> dict:
        info = self.info or detect()
        return {"backend": info.backend, "name": info.name, "label": info.label, "notes": self.notes}

    def separate_vocals(self, audio: np.ndarray) -> np.ndarray:
        """Devuelve solo la parte vocal (voz + ruido cercano), sin la música."""
        import torch
        import torchaudio.functional as AF
        from demucs.apply import apply_model

        self.load()
        model = self.load_demucs()
        x = torch.from_numpy(audio).float()
        x = AF.resample(x, SR, model.samplerate)
        mix = torch.stack([x, x])  # el modelo espera estéreo
        mean, std = mix.mean(), mix.std() + 1e-8
        with self._lock, torch.no_grad():
            out = apply_model(model, ((mix - mean) / std)[None], device=self.demucs_device,
                              split=True, overlap=0.25, progress=False)[0]
        vocals = out[model.sources.index("vocals")] * std + mean
        v = AF.resample(vocals.mean(0).cpu(), model.samplerate, SR).numpy()
        v = np.pad(v, (0, max(0, len(audio) - len(v))))[: len(audio)]
        return v.astype(np.float32)

    # -- pasos ---------------------------------------------------------------
    def decode(self, src: Path, dst: Path) -> None:
        _run([find_ffmpeg(), "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", str(SR),
              "-c:a", "pcm_f32le", str(dst)])

    def denoise(self, audio: np.ndarray, strength: int, progress=None) -> np.ndarray:
        """strength 0..100. 100 = máxima limpieza; menos = deja algo del ambiente."""
        if strength <= 0:
            return audio
        self.load()  # aplica el parche de torchaudio antes de importar df
        import torch
        from df.enhance import enhance

        # Limitar la atenuación conserva naturalidad (parecido al control de intensidad).
        # Con 65 (por defecto) el fondo queda ~41 dB por debajo de la voz, como en Adobe.
        atten = None if strength >= 100 else 10 + (strength / 100) * 40

        chunk, overlap = CHUNK_SECONDS * SR, OVERLAP_SECONDS * SR
        out = np.zeros_like(audio)
        weight = np.zeros_like(audio)
        fade = np.linspace(0, 1, overlap, dtype=np.float32)
        starts = list(range(0, max(len(audio) - overlap, 1), chunk - overlap))
        for i, start in enumerate(starts):
            piece = audio[start:start + chunk]
            with self._lock, torch.no_grad():
                res = enhance(self._model, self._state, torch.from_numpy(piece[None, :].copy()),
                              atten_lim_db=atten)
            res = res.squeeze(0).cpu().numpy()[: len(piece)]
            w = np.ones(len(piece), dtype=np.float32)
            if start > 0:
                n = min(overlap, len(piece))
                w[:n] = fade[:n]
            if start + chunk < len(audio):
                n = min(overlap, len(piece))
                w[-n:] = np.minimum(w[-n:], fade[::-1][:n])
            out[start:start + len(piece)] += res * w
            weight[start:start + len(piece)] += w
            if progress:
                progress((i + 1) / len(starts))
        return out / np.maximum(weight, 1e-6)

    def finish(self, src: Path, dst: Path, studio: bool, fmt: str, loudness: float,
               channels: int, eq: list[dict] | None = None) -> bool:
        """Exporta el audio final. Devuelve True si quedó prácticamente en silencio."""
        filters = eq_filters(eq or [])
        if studio:
            # compresión suave: Adobe deja más dinámica que un compresor de radio
            filters.append("acompressor=threshold=-20dB:ratio=1.5:attack=20:release=200:makeup=1")
        pre = ",".join(filters + [f"loudnorm=I={loudness}:TP=-2:LRA=20:print_format=json"])
        proc = subprocess.run([find_ffmpeg(), "-hide_banner", "-i", str(src), "-af", pre, "-f", "null", "-"],
                              capture_output=True, text=True, encoding="utf-8", errors="replace",
                              creationflags=NO_WINDOW)
        m = json.loads(proc.stderr[proc.stderr.rfind("{"):proc.stderr.rfind("}") + 1])
        measured = np.isfinite(float(m["input_i"]))
        if measured:
            # segunda pasada en modo lineal: sube o baja el volumen sin aplastar la dinámica
            filters.append(
                f"loudnorm=I={loudness}:TP=-2:LRA=20:linear=true:measured_I={m['input_i']}"
                f":measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
                f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}")
        else:
            # silencio o menos de 0,4 s: no hay volumen que medir (-inf) y loudnorm lo rechaza.
            # Se deja el nivel como está y solo se limitan los picos a -2 dB.
            filters.append("alimiter=limit=0.794:level=false")
        codec = {"mp3": ["-c:a", "libmp3lame", "-b:a", "192k"],
                 "wav": ["-c:a", "pcm_s24le"]}[fmt]
        _run([find_ffmpeg(), "-y", "-i", str(src), "-af", ",".join(filters),
              "-ar", str(SR), "-ac", str(channels), *codec, str(dst)])
        return not measured and float(m["input_tp"]) < -40

    # -- análisis (una vez por archivo) --------------------------------------
    def analyze(self, src: Path, folder: Path, profile: str | None = "adobe",
                brightness: float = 1.0, progress=None) -> dict:
        def report(stage: str, value: float) -> None:
            if progress:
                progress(stage, value)

        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "raw.wav"
            report("Decodificando", 0.03)
            self.decode(src, raw)
            x, _ = sf.read(raw, dtype="float32")
        x = lift_quiet(x)
        report("Separando la música", 0.08)
        vocal = self.separate_vocals(x)
        report("Limpiando la voz con IA", 0.45)
        voice = self.denoise(vocal, 100, lambda p: report("Limpiando la voz con IA", 0.45 + 0.35 * p))
        noise = vocal - voice
        music = x - vocal
        report("Mejorando el tono", 0.82)
        if profile:
            target = tone.load_profile(profile)
            enh = tone.exciter(voice, brightness)
            enh = tone.match(enh, target)
            enh = tone.match(enh, target, max_boost=6, max_cut=6, smooth=False)
        else:
            enh = tone._convolve(voice, tone._fir(np.where(tone.CENTERS < 60, -24.0, 0)))
        for name, data in (("voice", voice), ("enh", enh), ("noise", noise), ("music", music)):
            sf.write(folder / f"stem_{name}.wav", data.astype(np.float32), SR, subtype="FLOAT")
        report("Midiendo volumen", 0.93)
        default = mix_stems(folder, DEFAULT_MIX)
        meta = {"mix_lufs": measure_lufs(default), "orig_lufs": measure_lufs(x),
                "duration": len(x) / SR, "channels": probe_channels(src)}
        report("Listo", 1.0)
        return meta

    # -- exportación ---------------------------------------------------------
    def render(self, folder: Path, dst: Path, mix: dict, eq: list[dict], loudness: float,
               fmt: str, channels: int) -> bool:
        audio = mix_stems(folder, mix)
        with tempfile.TemporaryDirectory() as tmp:
            mid = Path(tmp) / "mix.wav"
            sf.write(mid, audio, SR, subtype="FLOAT")
            return self.finish(mid, dst, float(mix.get("enhance", 1)) > 0, fmt, loudness, channels, eq)


def _active_rms(x: np.ndarray) -> float:
    """Nivel medio de los tramos con voz (sin contar las pausas)."""
    n = SR // 10
    if len(x) < n:
        return float(np.sqrt((x ** 2).mean())) if len(x) else 0.0
    p = (x[: len(x) // n * n].reshape(-1, n) ** 2).mean(1)
    return float(np.sqrt(p[p >= p.max() / 100].mean()))


def lift_quiet(x: np.ndarray) -> np.ndarray:
    """Sube las grabaciones muy bajas: por debajo de unos -45 dB, la limpieza toma la voz
    por ruido y la borra. El volumen final no cambia, porque se ajusta al exportar."""
    level, peak = _active_rms(x), float(np.abs(x).max(initial=0))
    if peak < 1e-4 or level > 10 ** (-35 / 20):  # silencio, o volumen suficiente
        return x
    return x * min(10 ** (-24 / 20) / level, 0.95 / peak)


# ---- mezcla de capas (la misma fórmula que usa el navegador, en static/player.js) ----
DEFAULT_MIX = {"noise": 0.9, "music": 1.0, "enhance": 1.0}
REMOVE_RANGE_DB = 45


def remove_gain(p: float) -> float:
    """0 = deja la capa entera, 1 = la quita del todo; en medio, curva en dB."""
    p = min(max(float(p), 0.0), 1.0)
    return 0.0 if p >= 1 else 10 ** (-p * REMOVE_RANGE_DB / 20)


def mix_stems(folder: Path, mix: dict) -> np.ndarray:
    a = min(max(float(mix.get("enhance", 1)), 0.0), 1.0)
    voice, _ = sf.read(folder / "stem_voice.wav", dtype="float32")
    enh, _ = sf.read(folder / "stem_enh.wav", dtype="float32")
    out = (1 - a) * voice + a * enh
    del voice, enh
    for name in ("noise", "music"):
        g = remove_gain(mix.get(name, 1))
        if g:
            out += g * sf.read(folder / f"stem_{name}.wav", dtype="float32")[0]
    return out


def measure_lufs(audio: np.ndarray) -> float:
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "m.wav"
        sf.write(p, audio, SR, subtype="FLOAT")
        err = subprocess.run([find_ffmpeg(), "-hide_banner", "-nostats", "-i", str(p), "-af", "ebur128",
                              "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8",
                             errors="replace", creationflags=NO_WINDOW).stderr
    try:
        return float(err[err.rfind("I:"):].split()[1])
    except Exception:
        return -23.0


EQ_TYPES = {"lowshelf", "highshelf", "peaking", "highpass", "lowpass", "notch"}


def eq_filters(bands: list[dict]) -> list[str]:
    """Convierte las bandas del ecualizador de la interfaz en filtros de ffmpeg.

    Usa las mismas fórmulas (RBJ) que los BiquadFilter del navegador, así lo que se
    escucha en la vista previa es lo que se exporta.
    """
    out = []
    for b in bands:
        kind = str(b.get("type"))
        f, g, q = float(b.get("f", 0)), float(b.get("g", 0)), float(b.get("q", 1))
        if kind not in EQ_TYPES or not (20 <= f <= 20_000):
            continue
        g = max(-24.0, min(g, 24.0))
        q = max(0.1, min(q, 30.0))
        if kind in ("highpass", "lowpass"):
            out.append(f"{kind}=f={f:.1f}:p=2:t=q:w={q:.3f}")
        elif kind == "notch":
            out.append(f"bandreject=f={f:.1f}:t=q:w={q:.3f}")
        elif abs(g) < 0.05:
            continue
        elif kind == "peaking":
            out.append(f"equalizer=f={f:.1f}:t=q:w={q:.3f}:g={g:.2f}")
        else:
            out.append(f"{'bass' if kind == 'lowshelf' else 'treble'}=f={f:.1f}:t=s:w=1:g={g:.2f}")
    return out


def probe_channels(src: Path) -> int:
    ff = Path(find_ffmpeg())
    ffprobe = ff.with_name("ffprobe" + ff.suffix)
    try:
        if ffprobe.exists() or shutil.which("ffprobe"):
            out = subprocess.run([str(ffprobe) if ffprobe.exists() else "ffprobe", "-v", "error",
                                  "-select_streams", "a:0", "-show_entries", "stream=channels",
                                  "-of", "csv=p=0", str(src)],
                                 capture_output=True, text=True, creationflags=NO_WINDOW).stdout.strip()
            return 2 if int(out.split()[0]) >= 2 else 1
        # sin ffprobe (p. ej. el ffmpeg incluido en la app de Mac): se lee lo que informa ffmpeg
        info = subprocess.run([str(ff), "-hide_banner", "-i", str(src)], capture_output=True, text=True,
                              encoding="utf-8", errors="replace", creationflags=NO_WINDOW).stderr
        line = next(l for l in info.splitlines() if "Audio:" in l)
        return 1 if (" mono" in line or " 1 channels" in line) else 2
    except Exception:
        return 1


def preview_copy(src: Path, dst: Path) -> None:
    """Versión del original reproducible en el navegador (para comparar A/B)."""
    _run([find_ffmpeg(), "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", str(SR),
          "-c:a", "libmp3lame", "-b:a", "192k", str(dst)])
