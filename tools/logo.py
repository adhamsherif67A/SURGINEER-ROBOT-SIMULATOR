"""Draws both logos.
PreciNeer, the project: a realistic robot arm that stands as the letter P and holds a point of light. The picture is tools/precineer-logo.webp, from tools/logo-studio.html.
Here it gets its name, in Instrument Sans, and a simple drawing for places too small for the picture.
SurgiNeer, its surgery part: an arm bent into the letter S, reaching for the point. Everything is built from bars, rings and discs. The realistic picture is made by tools/logo-3d.html.

Usage: python tools/logo.py public/brand   Needs pillow, fonttools and brotli.
"""
import base64, io, json, math, pathlib, sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

INK = {'dark': '#f1f6f8', 'light': '#14232b'}   # the name says which background the file is for
TEAL = {'dark': '#5fd6e0', 'light': '#0b7d8a'}
TILE = '#0f191e'

n = lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')
def on(cx, cy, r, a): return f'{n(cx + r * math.cos(math.radians(a)))} {n(cy + r * math.sin(math.radians(a)))}'

# Every shape runs clockwise, so overlapping shapes in one path join up. Holes run the other way, twice, to cut through two layers.
def ring(cx, cy, r, w, a, b):
    out, inn, big = r + w / 2, r - w / 2, int(b - a > 180)
    return (f'M{on(cx, cy, out, a)}A{n(out)} {n(out)} 0 {big} 1 {on(cx, cy, out, b)}'
            f'L{on(cx, cy, inn, b)}A{n(inn)} {n(inn)} 0 {big} 0 {on(cx, cy, inn, a)}Z')
def disc(x, y, r): return f'M{n(x - r)} {n(y)}A{n(r)} {n(r)} 0 1 1 {n(x + r)} {n(y)}A{n(r)} {n(r)} 0 1 1 {n(x - r)} {n(y)}Z'
def hole(x, y, r): return f'M{n(x - r)} {n(y)}' + f'A{n(r)} {n(r)} 0 1 0 {n(x + r)} {n(y)}A{n(r)} {n(r)} 0 1 0 {n(x - r)} {n(y)}' * 2 + 'Z'
def box(x1, y1, x2, y2): return f'M{n(x1)} {n(y1)}H{n(x2)}V{n(y2)}H{n(x1)}Z'

def finger(x, y, size, side, turn=1):
    """One finger of the gripper, pointing right, or left when turn is -1. side is 1 for the upper finger, -1 for the lower one."""
    p = [f'{n(x + turn * size * a)} {n(y + turn * size * side * b)}' for a, b in
         [(0, -17), (12, -33), (38, -33), (58, -9), (42, -14), (27, -14), (21, 0), (-1, 0)]]
    if side > 0: return f'M{p[0]}C{p[1]} {p[2]} {p[3]}C{p[4]} {p[5]} {p[6]}L{p[7]}Z'
    return f'M{p[0]}L{p[7]}L{p[6]}C{p[5]} {p[4]} {p[3]}C{p[2]} {p[1]} {p[0]}Z'

def arm_s(w, joint, grip, y=42, r=43):
    """The S. w: thickness, joint: radius of the joints, grip: size of the gripper."""
    h = w / 2
    links = [box(104, y - h, 152, y + h), ring(104, y + r, r, w, 90, 270), box(104, y + 2 * r - h, 152, y + 2 * r + h),
             ring(152, y + 3 * r, r, w, -90, 90), box(44, y + 4 * r - h, 152, y + 4 * r + h)]
    joints = [(104 - r, y + r), (152 + r, y + 3 * r)]
    return links, joints, [disc(*j, joint) for j in joints], [finger(151, y, grip, s) for s in (1, -1)]

def word(x):
    """SurgiNeer in our own letters. Returns the two halves and the right edge."""
    w, base, h, cap = 19, 182, 96, 48
    r, mid = (h - w) / 2, base - h / 2
    first, second = [], []
    def stem(at, top, bottom=base): return box(at, top, at + w, bottom)
    def small_r(to):
        nonlocal x
        to += [stem(x, base - h), ring(x + r + w / 2, mid, r, w, 180, 292)]
        x += r + w / 2 + 24
    def small_e(to):
        nonlocal x
        to += [ring(x + r + w / 2, mid, r, w, 42, 360), box(x + w / 2, mid - 8.5, x + 2 * r + w, mid + 8.5)]
        x += 2 * r + w + 13
    s = (base - cap - w) / 4
    first += [ring(x + s + w / 2, cap + w / 2 + s, s, w, 90, 325), ring(x + s + w / 2, cap + w / 2 + 3 * s, s, w, -90, 145)]
    x += 2 * s + w + 15
    first += [stem(x, base - h, mid + 4), ring(x + r + w / 2, mid, r, w, 0, 180), stem(x + 2 * r, base - h)]
    x += 2 * r + w + 19
    small_r(first)
    first += [ring(x + r + w / 2, mid, r, w, 0, 359.9), stem(x + 2 * r, base - h, base + 4), ring(x + r + w / 2, base + 4, r, w, 0, 140)]
    x += 2 * r + w + 21
    first += [stem(x, base - h), disc(x + w / 2, base - h - 25, 12)]
    x += w + 30
    foot = w / math.sin(math.radians(60))  # the slanted stroke stands at 60 degrees
    wide = foot + (base - cap) / math.tan(math.radians(60))
    second += [stem(x, cap), stem(x + wide - w, cap),
               f'M{n(x)} {cap}H{n(x + foot)}L{n(x + wide)} {base}H{n(x + wide - foot)}Z']
    x += wide + 18
    for _ in 'ee': small_e(second)
    x += 4
    small_r(second)
    return ''.join(first), ''.join(second), x - 6

def svg(name, view, *paths, tile=''):
    x, y, w, h = view
    shapes = ''.join(f'<path fill="{colour}" d="{d}"/>' for colour, d in paths)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{n(x)} {n(y)} {n(w)} {n(h)}" width="{n(w)}" height="{n(h)}" role="img">'
            f'<title>{name}</title>{tile}{shapes}</svg>')

# light: place and size of the point, then the same for the icon. Browser tabs show about 16 points: thicker arm, larger gripper and light, no holes.
LOGOS = {
    'SurgiNeer': dict(arm=arm_s, grip=1.08, light=(224, 42, 9), thick=(46, 31, 1.4), far=(254, 42, 19), view=(-28, -42, 336, 336)),
}
parts = {}
for name, look in LOGOS.items():
    out = pathlib.Path(sys.argv[1]) / name.lower()
    out.mkdir(parents=True, exist_ok=True)
    links, centres, joints, grip = look['arm'](34, 27, look['grip'])
    body = ''.join(links + joints + grip + [hole(*c, 10) for c in centres])
    light = disc(*look['light'])
    start, neer, right = word(290)
    a, b, edge = word(0)
    files = {}
    for bg in INK:
        files[f'lockup-{bg}'] = svg(name, (30, 0, right - 24, 240), (INK[bg], body + start), (TEAL[bg], light + neer))
        files[f'symbol-{bg}'] = svg(name, (14, -2, 240, 240), (INK[bg], body), (TEAL[bg], light))
    files['wordmark-dark'] = svg(name, (0, 40, edge + 2, 194), (INK['dark'], a), (TEAL['dark'], b))
    for shade, colour in [('black', '#000'), ('white', '#fff')]: files[f'lockup-{shade}'] = svg(name, (30, 0, right - 24, 240), (colour, body + start + light + neer))
    thick, _, knobs, claw = look['arm'](*look['thick'])
    x, y, w, h = look['view']
    files['icon'] = svg(name, look['view'], (INK['dark'], ''.join(thick + knobs + (claw if look['thick'][2] else []))), (TEAL['dark'], disc(*look['far'])),
                        tile=f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="74" fill="{TILE}"/>')
    for file, text in files.items(): (out / f'{file}.svg').write_text(text, encoding='utf-8')
    parts[name.lower()] = {'links': links, 'grip': grip, 'joints': centres, 'light': look['light']}
pathlib.Path(__file__).with_name('logo-parts.json').write_text(json.dumps(parts))

# ---------------------------------------------------------------- PreciNeer
here = pathlib.Path(__file__).parent
out = pathlib.Path(sys.argv[1]) / 'precineer'
picture = Image.open(here / 'precineer-logo.webp').convert('RGBA')
picture = picture.crop(picture.getchannel('A').point(lambda v: 255 * (v > 150)).getbbox())  # without the soft shine

def webp(height, quality=90):
    small = picture.convert('RGBa').resize((round(picture.width * height / picture.height), height), Image.LANCZOS).convert('RGBA')
    data = io.BytesIO()
    small.save(data, 'webp', quality=quality, method=6)
    return data.getvalue()

def letters(text, x, base, size, tight=-0.035):
    """text as one outline, and where it ends."""
    font = instantiateVariableFont(TTFont(here.parent / 'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2'), {'wght': 600})
    glyphs, names, scale = font.getGlyphSet(), font.getBestCmap(), size / font['head'].unitsPerEm
    pen = SVGPathPen(glyphs, ntos=n)
    for c in text:
        glyph = glyphs[names[ord(c)]]
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, base)))
        x += glyph.width * scale + tight * size
    return pen.getCommands(), x - tight * size

def simple(ink, light):
    """The same arm without its details, for small places and one colour. ink and light: colours."""
    joints = ''.join(hole(x, y, 9) for x, y in [(0, 0), (74, 30)])
    arm = (box(-12, 14, 12, 96) + box(14, -11, 44, 11) + ring(44, 30, 30, 22, -90, 90) + box(-30, 92, 30, 108) + disc(0, 0, 20) + disc(74, 30, 20) + joints
           + 'M46 42V78H24V71H38V49H24V42Z')
    return f'<path fill="{ink}" d="{arm}"/><path fill="{light}" d="{disc(27, 60, 7.5)}"/>'

wide = 100 * picture.width / picture.height
name, right = letters('PreciNeer', wide + 17, 72, 66)
alone, edge = letters('PreciNeer', 0, 58, 66)
shell = lambda w, h, body: (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n(w)} {n(h)}" width="{n(w)}" height="{n(h)}" role="img"><title>PreciNeer</title>{body}</svg>')
image = f'<image width="{n(wide)}" height="100" href="data:image/webp;base64,{base64.b64encode(webp(160, 95)).decode()}"/>'
files = {'wordmark-dark': shell(edge, 74, f'<path fill="#f3f5fa" d="{alone}"/>')}
for bg, colour in [('dark', '#f3f5fa'), ('light', '#14182a')]:
    files[f'lockup-{bg}'] = shell(right, 100, image + f'<path fill="{colour}" d="{name}"/>')
    files[f'symbol-{bg}'] = shell(140, 140, f'<g transform="translate(37 26)">{simple(colour, TEAL[bg])}</g>')
for shade, colour in [('black', '#000'), ('white', '#fff')]:
    files[f'lockup-{shade}'] = shell(right, 100, f'<g transform="translate(21 14) scale(.76)">{simple(colour, colour)}</g><path fill="{colour}" d="{name}"/>')
files['icon'] = shell(160, 160, f'<rect width="160" height="160" rx="36" fill="#171b2b"/><g transform="translate(43 33) scale(1.04)">{simple("#f3f5fa", "#3fe0e2")}</g>')
for file, text in files.items(): (out / f'{file}.svg').write_text(text, encoding='utf-8')
(out / 'logo-3d.webp').write_bytes(webp(180, 95))
tile = Image.new('RGBA', (180, 180), '#171b2b')
arm = Image.open(io.BytesIO(webp(148))).convert('RGBA')
tile.alpha_composite(arm, ((180 - arm.width) // 2, 16))
tile.convert('RGB').save(out / 'icon-180.png')
