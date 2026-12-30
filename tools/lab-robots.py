"""Reads the makers' and researchers' robot descriptions for the lab, and writes what tools/lab-robots.js packs.

Usage: python tools/lab-robots.py <folder with menagerie, ur and yumi> <work folder>
Writes src/lab-robots.json (links, joints and limits, unchanged from the sources) and the shapes, as plain triangles by colour, into the work folder.
The sources and their versions are in SOURCES.md.
"""
import json, math, pathlib, re, sys
import xml.etree.ElementTree as ET
import numpy as np

root, work = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
work.mkdir(parents=True, exist_ok=True)

def turn(rpy):
    """Quaternion x, y, z, w from fixed-axis roll, pitch, yaw."""
    (a, b, c), (d, e, f) = [np.cos(np.array(rpy) / 2), np.sin(np.array(rpy) / 2)]
    return [d * b * c - a * e * f, a * e * c + d * b * f, a * b * f - d * e * c, a * b * c + d * e * f]
def matrix(xyz, q):
    x, y, z, w = np.array(q, float) / np.linalg.norm(q)
    m = np.eye(4)
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, 3] = xyz
    return m
nums = lambda text: [float(v) for v in text.split()]
move = lambda m, p: p @ m[:3, :3].T + m[:3, 3]

# ---------------------------------------------------------------- shapes: lists of (colour or None, triangles x 3 x 3)
def read_stl(file):
    data = file.read_bytes()
    count = int.from_bytes(data[80:84], 'little')
    assert len(data) == 84 + 50 * count, file
    kind = np.dtype([('n', '<f4', 3), ('p', '<f4', (3, 3)), ('a', '<u2')])
    return [(None, np.frombuffer(data, kind, count, 84)['p'].astype(float))]
def read_obj(file):
    points, faces = [], []
    for line in file.read_text().splitlines():
        if line.startswith('v '): points.append(nums(line[2:])[:3])
        elif line.startswith('f '):
            f = [int(v.split('/')[0]) - 1 for v in line[2:].split()]
            faces += [(f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1)]
    return [(None, np.array(points)[np.array(faces)])]
def read_dae(file):
    tree = ET.fromstring(re.sub(r' xmlns="[^"]+"', '', file.read_text(encoding='utf-8'), count=1))
    assert tree.find('asset/up_axis').text == 'Z_UP' and float(tree.find('asset/unit').get('meter')) == 1, file
    colour = {}
    for m in tree.iter('material'):
        effect = tree.find(f".//effect[@id='{m.find('instance_effect').get('url')[1:]}']")
        colour[m.get('id')] = nums(effect.find('.//diffuse/color').text)[:3]
    out = []
    def walk(node, at):
        for t in node.findall('matrix'): at = at @ np.array(nums(t.text)).reshape(4, 4)
        assert not any(node.findall(k) for k in ('translate', 'rotate', 'scale')), file
        for use in node.findall('instance_geometry'):
            names = {i.get('symbol'): i.get('target')[1:] for i in use.iter('instance_material')}
            mesh = tree.find(f".//geometry[@id='{use.get('url')[1:]}']/mesh")
            for faces in mesh.findall('polylist') + mesh.findall('triangles'):
                inputs = faces.findall('input')
                wide = 1 + max(int(i.get('offset')) for i in inputs)
                first = next(i for i in inputs if i.get('semantic') == 'VERTEX')
                source = mesh.find(f"vertices[@id='{first.get('source')[1:]}']/input[@semantic='POSITION']").get('source')[1:]
                points = np.array(nums(mesh.find(f"source[@id='{source}']/float_array").text)).reshape(-1, 3)
                if faces.tag == 'polylist': assert set(faces.find('vcount').text.split()) == {'3'}, file
                index = np.array(faces.find('p').text.split(), int).reshape(-1, wide)[:, int(first.get('offset'))]
                out.append((colour[names[faces.get('material')]], move(at, points[index]).reshape(-1, 3, 3)))
        for child in node.findall('node'): walk(child, at)
    for scene in tree.iter('visual_scene'):
        for node in scene.findall('node'): walk(node, np.eye(4))
    return out
READ = {'.stl': read_stl, '.obj': read_obj, '.dae': read_dae}

robots = {}
def robot(name): robots[name] = {'links': [], 'shapes': {}}
def link(name, part, parent, xyz, q, joint=None):
    q = np.array(q, float) / np.linalg.norm(q)
    robots[name]['links'].append({'name': part, 'parent': parent, 'xyz': [float(v) for v in xyz], 'quat': [round(float(v), 9) for v in q], **({'joint': joint} if joint else {})})
def shape(name, part, file, at, colour=None):
    for own, triangles in READ[file.suffix](file):
        key = tuple(round(c, 4) for c in (colour or own))
        robots[name]['shapes'].setdefault(part, {}).setdefault(key, []).append(move(at, triangles.reshape(-1, 3)))

# ---------------------------------------------------------------- MuJoCo files: Panda, and the Robotiq gripper
def read_mjcf(name, file, under=None, rename={}):
    tree = ET.parse(file).getroot()
    colours = {m.get('name'): nums(m.get('rgba'))[:3] for m in tree.iter('material') if m.get('rgba')}
    files = {m.get('name') or pathlib.Path(m.get('file')).stem: m.get('file') for m in tree.iter('mesh') if m.get('file')}
    wxyz = lambda e: (lambda w, x, y, z: [x, y, z, w])(*nums(e.get('quat', '1 0 0 0')))
    ranges = {c.get('class'): c.find('joint') for c in tree.iter('default') if c.find('joint') is not None}
    def body(e, parent, klass):
        klass = e.get('childclass', klass)
        j = e.find('joint')
        joint = None
        if j is not None:
            base, own = ranges.get(klass), ranges.get(j.get('class'))
            get = lambda k: next((x.get(k) for x in (j, own, base) if x is not None and x.get(k)), None)
            low, high = nums(get('range'))
            joint = {'name': j.get('name'), 'type': 'prismatic' if get('type') == 'slide' else 'revolute', 'axis': nums(get('axis')), 'lower': low, 'upper': high}
        part = rename.get(e.get('name'), e.get('name'))
        link(name, part, parent, nums(e.get('pos', '0 0 0')), wxyz(e), joint)
        for g in e.findall('geom'):
            if g.get('class') == 'visual':
                shape(name, part, file.parent / 'assets' / files[g.get('mesh')], matrix(nums(g.get('pos', '0 0 0')), wxyz(g)), colours[g.get('material', 'black')])
        for child in e.findall('body'): body(child, part, klass)
    for e in tree.find('worldbody').findall('body'): body(e, under, None)

robot('panda')
read_mjcf('panda', root / 'menagerie/franka_emika_panda/panda.xml')
for part in robots['panda']['links']:  # the MuJoCo file has no speed limits. These are from franka_ros, robots/panda/joint_limits.yaml
    if re.fullmatch(r'joint\d', part.get('joint', {}).get('name', '')): part['joint']['velocity'] = 2.175 if int(part['joint']['name'][5]) < 5 else 2.61

# ---------------------------------------------------------------- UR3e, from its maker's settings files
def read_yaml(file):
    """Enough for these files: nested names and plain values, with angles in degrees where marked."""
    out, path = {}, [(-1, None)]
    path[0] = (-1, out)
    for line in file.read_text().splitlines():
        m = re.match(r'( *)([\w]+):\s*([^#]*)', line)
        if not m: continue
        deep, key, value = len(m[1]), m[2], m[3].strip()
        while path[-1][0] >= deep: path.pop()
        if value:
            degrees = value.startswith('!degrees')
            try: value = float(value.replace('!degrees', '')) * (math.pi / 180 if degrees else 1)
            except ValueError: pass
            path[-1][1][key] = value
        else:
            path[-1][1][key] = {}
            path.append((deep, path[-1][1][key]))
    return out
ur = root / 'ur/config/ur3e'
places, limits, looks = read_yaml(ur / 'default_kinematics.yaml')['kinematics'], read_yaml(ur / 'joint_limits.yaml')['joint_limits'], read_yaml(ur / 'visual_parameters.yaml')['mesh_files']
robot('ur3e')
pose = lambda o: ([o['x'], o['y'], o['z']], turn([o['roll'], o['pitch'], o['yaw']]))
link('ur3e', 'base', None, [0, 0, 0], turn([0, 0, math.pi]))
before = 'base'
for part, joint in [('shoulder', 'shoulder_pan'), ('upper_arm', 'shoulder_lift'), ('forearm', 'elbow'), ('wrist_1', 'wrist_1'), ('wrist_2', 'wrist_2'), ('wrist_3', 'wrist_3')]:
    own = limits[joint + '_joint']
    link('ur3e', part, before, *pose(places[part]), {'name': joint, 'type': 'revolute', 'axis': [0, 0, 1], 'lower': own.get('min_position'), 'upper': own.get('max_position'), 'velocity': own['max_velocity']})
    before = part
for part in ['base', 'shoulder', 'upper_arm', 'forearm', 'wrist_1', 'wrist_2', 'wrist_3']:
    look = looks[part]
    shape('ur3e', part, root / 'ur' / look['visual']['mesh']['path'], matrix(*pose(look.get('mesh_offset') or look['mesh_files']['mesh_offset'])))
read_mjcf('ur3e', root / 'menagerie/robotiq_2f85_v4/2f85.xml', under='wrist_3', rename={'base': 'gripper'})

# ---------------------------------------------------------------- YuMi, a URDF
robot('yumi')
tree = ET.parse(root / 'yumi/yumi_description/urdf/yumi.urdf').getroot()
colours = {m.get('name'): nums(m[0].get('rgba'))[:3] for m in tree.findall('material') if len(m)}
colours['Blue'] = [0.16, 0.17, 0.18]  # bright blue in the source. This grey is ours, by eye
colours['Grey'] = [0.66, 0.67, 0.67]  # darker in the source. Ours too
joints = {j.find('child').get('link'): j for j in tree.findall('joint')}
for e in tree.findall('link'):
    part, j = e.get('name'), joints.get(e.get('name'))
    if part == 'world': continue
    if j is None: continue
    o, parent = j.find('origin'), j.find('parent').get('link')
    joint = None
    if j.get('type') != 'fixed':
        own = j.find('limit')
        joint = {'name': j.get('name'), 'type': j.get('type'), 'axis': nums(j.find('axis').get('xyz')), 'lower': float(own.get('lower')), 'upper': float(own.get('upper')), 'velocity': float(own.get('velocity'))}
        if j.find('mimic') is not None: joint['mimic'] = j.find('mimic').get('joint')
    link('yumi', part, None if parent == 'world' else parent, nums(o.get('xyz')), turn(nums(o.get('rpy'))), joint)
    for v in e.findall('visual'):
        at = v.find('origin')
        shape('yumi', part, root / 'yumi' / v.find('geometry')[0].get('filename').replace('package://', ''), matrix(nums(at.get('xyz')), turn(nums(at.get('rpy')))), colours[v.find('material').get('name')])

# ---------------------------------------------------------------- write
listing = {}
for name, r in robots.items():
    known = {l['name'] for l in r['links']}
    assert all(l['parent'] is None or l['parent'] in known for l in r['links']) and len(known) == len(r['links']), name
    listing[name] = []
    for part, by_colour in r['shapes'].items():
        for i, (colour, chunks) in enumerate(by_colour.items()):
            file = f'{name}-{part}-{i}.bin'
            np.concatenate(chunks).astype('<f4').tofile(work / file)
            listing[name].append({'link': part, 'colour': colour, 'file': file})
(work / 'shapes.json').write_text(json.dumps(listing))
pathlib.Path('src/lab-robots.json').write_text(json.dumps({n: r['links'] for n, r in robots.items()}, indent=1) + '\n')
for n, r in robots.items(): print(n, len(r['links']), 'links,', sum('joint' in l for l in r['links']), 'joints,', len(listing[n]), 'shapes')
