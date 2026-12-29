"""Draws the SurgiNeer logo: a robot arm bent into the letter S, reaching for a point of light.

Usage: python tools/logo.py public/brand
Everything is built from bars, rings and discs, so no font is used. The realistic picture, logo-3d.webp, is made by tools/logo-3d.html.
"""
import json, math, pathlib, sys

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

def finger(x, y, size, side):
    """One finger of the gripper, pointing right. side is 1 for the upper finger, -1 for the lower one."""
    p = [f'{n(x + size * a)} {n(y + size * side * b)}' for a, b in
         [(0, -17), (12, -33), (38, -33), (58, -9), (42, -14), (27, -14), (21, 0), (-1, 0)]]
    if side > 0: return f'M{p[0]}C{p[1]} {p[2]} {p[3]}C{p[4]} {p[5]} {p[6]}L{p[7]}Z'
    return f'M{p[0]}L{p[7]}L{p[6]}C{p[5]} {p[4]} {p[3]}C{p[2]} {p[1]} {p[0]}Z'

def arm(w, joint, grip, y=42, r=43):
    """The S. w: thickness, joint: radius of the joints, grip: size of the gripper."""
    h = w / 2
    links = [box(104, y - h, 152, y + h), ring(104, y + r, r, w, 90, 270), box(104, y + 2 * r - h, 152, y + 2 * r + h),
             ring(152, y + 3 * r, r, w, -90, 90), box(44, y + 4 * r - h, 152, y + 4 * r + h)]
    joints = [(104 - r, y + r), (152 + r, y + 3 * r)]
    return links, joints, [disc(*j, joint) for j in joints], [finger(151, y, grip, s) for s in (1, -1)]

def word(x):
    """The name in our own letters. Returns 'Surgi', 'Neer' and the right edge."""
    w, base, h, cap = 19, 182, 96, 48
    r, mid = (h - w) / 2, base - h / 2
    first, second = [], []
    def stem(at, top, bottom=base): return box(at, top, at + w, bottom)
    def small_r(to):
        nonlocal x
        to += [stem(x, base - h), ring(x + r + w / 2, mid, r, w, 180, 292)]
        x += r + w / 2 + 24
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
    for _ in 'ee':
        second += [ring(x + r + w / 2, mid, r, w, 42, 360), box(x + w / 2, mid - 8.5, x + 2 * r + w, mid + 8.5)]
        x += 2 * r + w + 13
    x += 4
    small_r(second)
    return ''.join(first), ''.join(second), x - 6

def svg(view, *paths, tile=''):
    x, y, w, h = view
    shapes = ''.join(f'<path fill="{colour}" d="{d}"/>' for colour, d in paths)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{n(x)} {n(y)} {n(w)} {n(h)}" width="{n(w)}" height="{n(h)}" role="img">'
            f'<title>SurgiNeer</title>{tile}{shapes}</svg>')

out = pathlib.Path(sys.argv[1])
links, centres, joints, grip = arm(34, 27, 1.08)
body = ''.join(links + joints + grip + [hole(*c, 10) for c in centres])
light = disc(224, 42, 9)
surgi, neer, right = word(290)
_, _, edge = word(0)
files = {}
for bg in INK:
    files[f'lockup-{bg}'] = svg((30, 0, right - 24, 240), (INK[bg], body + surgi), (TEAL[bg], light + neer))
    files[f'symbol-{bg}'] = svg((14, -2, 240, 240), (INK[bg], body), (TEAL[bg], light))
a, b, _ = word(0)
files['wordmark-dark'] = svg((0, 40, edge + 2, 194), (INK['dark'], a), (TEAL['dark'], b))
for name, colour in [('black', '#000'), ('white', '#fff')]: files[f'lockup-{name}'] = svg((30, 0, right - 24, 240), (colour, body + surgi + light + neer))
# Browser tabs show about 16 points: thicker arm, larger gripper and light, no holes.
thick, _, knobs, claw = arm(46, 31, 1.4)
files['icon'] = svg((-28, -42, 336, 336), (INK['dark'], ''.join(thick + knobs + claw)), (TEAL['dark'], disc(254, 42, 19)),
                    tile=f'<rect x="-28" y="-42" width="336" height="336" rx="74" fill="{TILE}"/>')
for name, text in files.items(): (out / f'{name}.svg').write_text(text, encoding='utf-8')
pathlib.Path(__file__).with_name('logo-parts.json').write_text(json.dumps({'links': links, 'grip': grip, 'joints': centres}))
