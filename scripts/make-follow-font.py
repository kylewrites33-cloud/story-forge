# Makes the vault's System/Look/Fonts/GullFollow.ttf: the follow-me icons under About the Author (Gull, 2026-12-19;
# Kyle, 2026-12-19: "build them all"). Each icon is a letter of the font, so it takes the reader's ink colour in a
# Kindle's dark mode, as the ornaments do. The brand shapes are Simple Icons (CC0, https://simpleicons.org); Amazon,
# LinkedIn and Ream are not in Simple Icons, so they, the website and the email icons are a ring round a letter of
# Oswald (SIL Open Font License), which makes the whole font OFL.
# Usage (needs fontTools, pip install fonttools, and the simple-icons package unpacked):
#   python3 scripts/make-follow-font.py <simple-icons/icons folder> <Oswald.ttf> <out.ttf>
import math, re, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont

icons, oswald_path, out = sys.argv[1:4]
# The services, in the order of the code points U+E001 onward. Keep this list in step with Kindle.FOLLOW in sf.js.
SERVICES = [
    ('amazon', None, 'a'), ('bluesky', 'bluesky', None), ('bookbub', 'bookbub', None), ('facebook', 'facebook', None),
    ('goodreads', 'goodreads', None), ('instagram', 'instagram', None), ('linkedin', None, 'in'), ('mastodon', 'mastodon', None),
    ('patreon', 'patreon', None), ('pinterest', 'pinterest', None), ('ream', None, 'R'), ('snapchat', 'snapchat', None),
    ('substack', 'substack', None), ('threads', 'threads', None), ('tiktok', 'tiktok', None), ('x', 'x', None),
    ('youtube', 'youtube', None), ('website', None, 'w'), ('email', None, '@')
]
UPM, SIZE, LOW = 1000, 800, -100  # the icon is 800 units square, sitting 100 units under the baseline

oswald = TTFont(oswald_path)
oglyphs = oswald.getGlyphSet()
ocmap = oswald.getBestCmap()
oupm = oswald['head'].unitsPerEm

def svg_glyph(name):
    d = re.search(r' d="([^"]+)"', open(icons + '/' + name + '.svg').read()).group(1)
    pen = TTGlyphPen(None)
    s = SIZE / 24.0
    # SVG's y runs down; the font's runs up.
    parse_path(d, Cu2QuPen(TransformPen(pen, (s, 0, 0, -s, (UPM - SIZE) / 2, SIZE + LOW)), 1.0, reverse_direction=True))
    return pen.glyph()

def circle(pen, cx, cy, r, reverse=False):
    k = 0.5522847498 * r
    p = ReverseContourPen(pen) if reverse else pen
    p.moveTo((cx + r, cy))
    p.curveTo((cx + r, cy + k), (cx + k, cy + r), (cx, cy + r))
    p.curveTo((cx - k, cy + r), (cx - r, cy + k), (cx - r, cy))
    p.curveTo((cx - r, cy - k), (cx - k, cy - r), (cx, cy - r))
    p.curveTo((cx + k, cy - r), (cx + r, cy - k), (cx + r, cy))
    p.closePath()

def ring_glyph(letters):
    pen = TTGlyphPen(None)
    q = Cu2QuPen(pen, 1.0, reverse_direction=True)
    cx, cy, r = UPM / 2, LOW + SIZE / 2, SIZE / 2
    circle(q, cx, cy, r)
    circle(q, cx, cy, r * 0.84, reverse=True)
    # The letters, centred in the ring.
    names = [oswald.getBestCmap()[ord(c)] for c in letters]
    width = sum(oglyphs[n].width for n in names)
    from fontTools.pens.boundsPen import BoundsPen
    bp = BoundsPen(oglyphs)
    x = 0
    for n in names:
        oglyphs[n].draw(TransformPen(bp, (1, 0, 0, 1, x, 0)))
        x += oglyphs[n].width
    x0, y0, x1, y1 = bp.bounds
    h = r * 0.95 / max(y1 - y0, (x1 - x0) * 0.8)
    s = h
    dx = cx - (x0 + x1) / 2 * s
    dy = cy - (y0 + y1) / 2 * s
    x = 0
    for n in names:
        oglyphs[n].draw(TransformPen(TransformPen(pen, (s, 0, 0, s, dx, dy)), (1, 0, 0, 1, x, 0)))
        x += oglyphs[n].width
    return pen.glyph()

order = ['.notdef', 'space']
glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
cmap = {0x20: 'space'}
for i, (key, icon, letters) in enumerate(SERVICES):
    g = svg_glyph(icon) if icon else ring_glyph(letters)
    name = 'follow_' + key
    order.append(name)
    glyphs[name] = g
    cmap[0xE001 + i] = name

fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
metrics = {n: (UPM if n.startswith('follow_') else (UPM // 3 if n == 'space' else 0), 0) for n in order}
for n in order:
    g = glyphs[n]
    if hasattr(g, 'recalcBounds'):
        g.recalcBounds(fb.font['glyf'])
    metrics[n] = (metrics[n][0], getattr(g, 'xMin', 0) or 0)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable({'familyName': 'Gull Follow', 'styleName': 'Regular', 'copyright': 'Brand shapes: Simple Icons (CC0). Letters: Oswald, Copyright 2016 The Oswald Project Authors (SIL Open Font License 1.1).', 'licenseDescription': 'SIL Open Font License 1.1', 'licenseInfoURL': 'https://openfontlicense.org'})
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200, fsType=0)
fb.setupPost()
fb.save(out)
print('Wrote', out, len(SERVICES), 'icons')
