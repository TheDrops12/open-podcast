"""Genera open-podcast.ico a partir del logo (círculo naranja con barras de onda)."""
from pathlib import Path

from PIL import Image, ImageDraw

S = 1024  # se dibuja grande y se reduce para que los bordes queden suaves
BARS = [(10, 15, 14), (15.5, 10, 24), (21, 13, 18), (26.5, 8, 28), (32, 16, 12)]  # x, y, alto (viewBox 44)


def draw(size: int) -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = S / 44
    d.ellipse((0, 0, S - 1, S - 1), fill=(255, 91, 31, 255))
    w = 3.6 if size <= 32 else 3  # barras más gruesas en tamaños chicos
    for x, y, h in BARS:
        x0 = (x + 1.5 - w / 2) * k
        d.rounded_rectangle((x0, y * k, x0 + w * k, (y + h) * k), radius=w * k / 2, fill=(255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


out = Path(__file__).with_name("open-podcast.ico")
sizes = [16, 24, 32, 48, 64, 128, 256]
imgs = [draw(s) for s in sizes]
imgs[-1].save(out, sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
imgs[-1].save(out.with_suffix(".png"))
print("icono:", out)

# Icono de Mac (.icns): Pillow lo arma a partir de la imagen de 1024 px
big = draw(1024)
big.save(out.with_suffix(".icns"), format="ICNS")
print("icono Mac:", out.with_suffix(".icns"))
