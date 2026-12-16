# Rebuild: python3 scripts/make-icons.py public/fbmt-login-logo.jpg public/icons   (needs Pillow + numpy)
"""Build the app icons from the bank's "F" mark in public/fbmt-login-logo.jpg.

The source logo is small, so the mark is traced as a mask, enlarged smoothly
and re-thresholded, then filled with one flat colour: crisp edges at any size.
"""
import sys
from PIL import Image, ImageFilter
import numpy as np

src, out = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert('RGB')).astype(int)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
dark = (r < 170) & (r - b > 12) & (g < 130)
m = Image.fromarray((dark * 255).astype('uint8'))
# Drop the thin state outline, keep the thick strokes of the mark.
thick = np.asarray(m.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))) > 127
thick[:, 230:] = False
ys, xs = np.where(thick)
x0, x1, y0, y1 = xs.min() - 3, xs.max() + 4, ys.min() - 3, ys.max() + 4
# Use the full (unopened) maroon mask inside the mark's box so edges keep their shape.
mask = dark[y0:y1, x0:x1].copy()
# Remove any outline pixels that sneak into the box: keep only pixels near thick strokes.
near = np.asarray(Image.fromarray((thick[y0:y1, x0:x1] * 255).astype('uint8')).filter(ImageFilter.MaxFilter(5))) > 127
mask &= near
mark = Image.fromarray((mask * 255).astype('uint8'))

COLOR = (107, 14, 30)       # app theme colour #6B0E1E
BG = (255, 255, 255)

def render(size, content_frac):
    """Mark centred on a white square, its longer side = content_frac of size."""
    big = size * 4
    w, h = mark.size
    scale = big * content_frac / max(w, h)
    mw, mh = max(1, round(w * scale)), max(1, round(h * scale))
    m = mark.resize((mw, mh), Image.LANCZOS).filter(ImageFilter.GaussianBlur(scale * 0.9))
    # re-threshold to a clean edge, keeping a little anti-aliasing
    m = m.point(lambda v: 0 if v < 112 else 255 if v > 144 else int((v - 112) * 255 / 32))
    canvas = Image.new('L', (big, big), 0)
    canvas.paste(m, ((big - mw) // 2, (big - mh) // 2))
    canvas = canvas.resize((size, size), Image.LANCZOS)
    img = Image.new('RGB', (size, size), BG)
    img.paste(Image.new('RGB', (size, size), COLOR), (0, 0), canvas)
    return img

# "any" icons: mark fills ~70%. Maskable: inside the 80% safe circle, so ~56%.
for s in (152, 192, 512):
    render(s, 0.70).save(f'{out}/icon-{s}x{s}.png', optimize=True)
render(512, 0.56).save(f'{out}/maskable-512x512.png', optimize=True)
render(192, 0.56).save(f'{out}/maskable-192x192.png', optimize=True)
render(180, 0.66).save(f'{out}/apple-touch-icon.png', optimize=True)
fav = render(256, 0.84)
fav.save(f'{out}/../favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
print('mark box', x0, x1, y0, y1)
