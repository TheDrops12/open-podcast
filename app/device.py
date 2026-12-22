"""Elige dónde corre la IA: NVIDIA (CUDA), Apple M (MPS), AMD/Intel (DirectML) o procesador.

Orden automático: CUDA → MPS → DirectML → CPU. Se puede forzar con la variable de
entorno OPENPODCAST_DEVICE=cuda|mps|directml|cpu (útil para comparar o si un driver falla).
"""
from __future__ import annotations

import os
import platform
import subprocess

# En Mac, las operaciones que la GPU de Apple aún no tiene pasan solas al procesador
# en vez de dar error. Debe estar puesto antes de importar torch.
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
from dataclasses import dataclass


@dataclass
class DeviceInfo:
    backend: str          # "cuda", "mps", "directml" o "cpu"
    name: str             # nombre legible de la tarjeta
    device: object        # torch.device (o el de DirectML)

    @property
    def label(self) -> str:
        kind = {"cuda": "NVIDIA CUDA", "mps": "Metal", "directml": "DirectML", "cpu": "CPU"}[self.backend]
        return f"{self.name} · {kind}" if self.backend != "cpu" else "Procesador (CPU)"


_cached: DeviceInfo | None = None


def _cuda() -> DeviceInfo | None:
    import torch
    if torch.cuda.is_available():
        return DeviceInfo("cuda", torch.cuda.get_device_name(0), torch.device("cuda:0"))
    return None


def _apple_chip() -> str:
    try:
        out = subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True)
        return out.stdout.strip() or "Apple Silicon"
    except Exception:
        return "Apple Silicon"


def _mps() -> DeviceInfo | None:
    import torch
    if platform.system() == "Darwin" and torch.backends.mps.is_available():
        return DeviceInfo("mps", _apple_chip(), torch.device("mps"))
    return None


def _directml() -> DeviceInfo | None:
    try:
        import torch_directml as dml
    except Exception:
        return None
    if not dml.is_available() or dml.device_count() == 0:
        return None
    # con varias tarjetas (p. ej. gráfica integrada + dedicada) se elige la que no es integrada
    names = [dml.device_name(i).replace("\x00", "") for i in range(dml.device_count())]
    idx = next((i for i, n in enumerate(names)
                if not any(k in n.lower() for k in ("microsoft basic", "uhd", "iris", "vega 8", "radeon(tm) graphics"))), 0)
    return DeviceInfo("directml", names[idx].replace("\x00", "").strip(), dml.device(idx))


def detect() -> DeviceInfo:
    global _cached
    if _cached:
        return _cached
    import torch
    want = os.environ.get("OPENPODCAST_DEVICE", "").lower()
    order = {"cuda": [_cuda], "mps": [_mps], "directml": [_directml], "cpu": []}.get(want, [_cuda, _mps, _directml])
    for probe in order:
        try:
            info = probe()
        except Exception:
            info = None
        if info:
            _cached = info
            return info
    _cached = DeviceInfo("cpu", "CPU", torch.device("cpu"))
    return _cached
