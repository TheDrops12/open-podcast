"""Ecualización adaptativa ("match EQ") y excitador armónico.

Un *perfil* es el espectro medio de la voz (en bandas de 1/6 de octava) de un audio
de referencia, por ejemplo uno procesado con Adobe Podcast. Al mejorar un audio nuevo
medimos su espectro y aplicamos la curva que lo acerca al perfil: así todos los audios
salen con el mismo "color" de voz, sea cual sea el micrófono.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

SR = 48_000
NFFT = 4096
from .paths import RES
PROFILES = (RES / "app" / "profiles") if (RES / "app" / "profiles").exists() else Path(__file__).resolve().parent / "profiles"

# centros de banda de 1/6 de octava, 40 Hz .. 22 kHz
CENTERS = 1000 * 2 ** (np.arange(-36, 28) / 6)
CENTERS = CENTERS[(CENTERS >= 40) & (CENTERS <= 22_000)]
FREQS = np.fft.rfftfreq(NFFT, 1 / SR)


def _voiced_ltas(audio: np.ndarray) -> np.ndarray:
    """Espectro medio de potencia en tramos con voz."""
    win = np.hanning(NFFT)
    hop = NFFT // 2
    n = (len(audio) - NFFT) // hop
    if n < 4:
        raise ValueError("Audio demasiado corto")
    idx = np.arange(NFFT)[None, :] + hop * np.arange(n)[:, None]
    frames = audio[idx]
    rms = np.sqrt((frames ** 2).mean(1)) + 1e-12
    voiced = frames[rms >= np.percentile(rms, 55)]  # >=: en silencio absoluto todos son iguales
    return (np.abs(np.fft.rfft(voiced * win, axis=1)) ** 2).mean(0)


def _bands(power: np.ndarray) -> np.ndarray:
    out = []
    for c in CENTERS:
        sel = (FREQS >= c / 2 ** (1 / 12)) & (FREQS < c * 2 ** (1 / 12))
        if not sel.any():
            sel = np.argmin(np.abs(FREQS - c))
        out.append(10 * np.log10(np.mean(power[sel]) + 1e-20))
    out = np.array(out)
    ref = out[(CENTERS >= 300) & (CENTERS <= 3000)].mean()
    return out - ref


def make_profile(audio: np.ndarray) -> list[float]:
    return _bands(_voiced_ltas(audio)).round(2).tolist()


def load_profile(name: str) -> np.ndarray:
    data = json.loads((PROFILES / f"{name}.json").read_text(encoding="utf-8"))
    return np.array(data["bands_db"])


def _fir(gain_db_bands: np.ndarray) -> np.ndarray:
    """Filtro FIR de fase lineal con la respuesta pedida."""
    logf = np.log(np.maximum(FREQS, 1))
    g = np.interp(logf, np.log(CENTERS), gain_db_bands)
    h = np.fft.irfft(10 ** (g / 20), NFFT)
    h = np.roll(h, NFFT // 2) * np.hanning(NFFT)
    return h.astype(np.float32)


def _convolve(audio: np.ndarray, h: np.ndarray) -> np.ndarray:
    """Convolución por bloques (overlap-add), sin retraso."""
    block = 1 << 18
    n = block + len(h) - 1
    nfft = 1 << (n - 1).bit_length()
    H = np.fft.rfft(h, nfft)
    out = np.zeros(len(audio) + len(h) - 1, dtype=np.float32)
    for s in range(0, len(audio), block):
        seg = audio[s:s + block]
        y = np.fft.irfft(np.fft.rfft(seg, nfft) * H, nfft)[: len(seg) + len(h) - 1]
        out[s:s + len(y)] += y
    d = len(h) // 2
    return out[d:d + len(audio)]


def exciter(audio: np.ndarray, amount: float = 1.0) -> np.ndarray:
    """Genera armónicos agudos a partir de la zona 2.5-7 kHz (brillo/"aire").

    Adobe regenera la parte alta del espectro; esto es una aproximación ligera:
    rectificar la señal de presencia crea su octava superior, que luego se filtra
    para dejar solo lo que está por encima de 7 kHz.
    """
    if amount <= 0:
        return audio
    band = _convolve(audio, _fir(np.where((CENTERS > 2500) & (CENTERS < 7000), 0, -60.0)))
    harm = np.abs(band)
    harm -= _convolve(harm, _fir(np.where(CENTERS < 300, 0, -60.0)))  # quita la componente lenta
    harm = _convolve(harm, _fir(np.where(CENTERS > 7000, 0, -60.0)))
    return audio + amount * harm


def match(audio: np.ndarray, profile: np.ndarray, max_boost: float = 15.0,
          max_cut: float = 15.0, amount: float = 1.0, smooth: bool = True) -> np.ndarray:
    current = _bands(_voiced_ltas(audio))
    gain = np.clip(profile - current, -max_cut, max_boost) * amount
    # suaviza la curva (evita picos estrechos)
    if smooth:
        k = np.array([1, 2, 3, 2, 1], dtype=float)
        gain = np.convolve(np.pad(gain, 2, mode="edge"), k / k.sum(), mode="valid")
    return _convolve(audio, _fir(gain))
