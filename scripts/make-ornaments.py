"""Draw Gull's scene-break ornaments as pictures (2026-12-19), as Vellum 4.1.7 puts its own into Kindle files after
Amazon changed its conversion: black ink with a soft white edge (60% white, as Vellum's break-section PNG), so the
ornament shows on a white page and on a Kindle's dark page alike. Letters come from GullOrnaments.ttf.
Usage: python3 scripts/make-ornaments.py ../author-business   (writes System/Look/Ornaments/<name>.png)"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

vault = sys.argv[1] if len(sys.argv) > 1 else '../author-business'
font = ImageFont.truetype(os.path.join(vault, 'System/Look/Fonts/GullOrnaments.ttf'), 120)
out = os.path.join(vault, 'System/Look/Ornaments')
os.makedirs(out, exist_ok=True)
SHAPES = {'fleuron': '\u2766', 'leaf': '\u2767', 'diamonds': '\u25c6 \u25c6 \u25c6', 'star': '\u2726', 'flower': '\u2741', 'lozenge': '\u2756'}
EDGE = 6
for name, text in SHAPES.items():
    box = ImageDraw.Draw(Image.new('RGBA', (10, 10))).textbbox((0, 0), text, font=font, stroke_width=EDGE)
    w, h = box[2] - box[0] + 8, box[3] - box[1] + 8
    im = Image.new('RGBA', (w, h), (255, 255, 255, 0))
    d = ImageDraw.Draw(im)
    at = (4 - box[0], 4 - box[1])
    d.text(at, text, font=font, fill=(255, 255, 255, 153), stroke_width=EDGE, stroke_fill=(255, 255, 255, 153))
    d.text(at, text, font=font, fill=(0, 0, 0, 255))
    im.save(os.path.join(out, name + '.png'), optimize=True)
    print(name, im.size)
