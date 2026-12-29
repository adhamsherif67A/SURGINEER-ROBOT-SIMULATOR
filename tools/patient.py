"""Builds the patient, a man of about 50 lying on his back, from MakeHuman's CC0 files. Writes tools/patient.glb.

Usage: python tools/patient.py <folder>   Needs numpy and pillow. The folder holds:
  repo/    from github.com/makehumancommunity/makehuman, makehuman/data: base.obj, default.mhskel, default_weights.mhw,
           caucasian-male-young.target, caucasian-male-old.target, and universal-male-<age>-averagemuscle-maxweight.target
           saved as male-<age>-maxweight.target
  assets/  the skins, eyebrows and eyelashes folders of makehuman_system_assets_cc0.zip
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

FOLDER = Path(sys.argv[1])
NAVEL = np.array([-0.18, 0.93, 0.72])  # the camera port in src/theatre-layout.js
OLD = (50 - 25) / (90 - 25)  # MakeHuman blends its 25 year and 90 year shapes
WEIGHT = 0.25  # from average (0) to its heaviest shape (1)
GAS = 0.04  # how far the gas lifts the abdomen, metres. Our choice


def read_obj(path):
    points, uvs, faces, group = [], [], {}, None
    for line in open(path, encoding="utf-8"):
        part = line.split()
        if not part:
            continue
        if part[0] == "v":
            points.append([float(x) for x in part[1:4]])
        elif part[0] == "vt":
            uvs.append([float(x) for x in part[1:3]])
        elif part[0] == "g":
            group = part[1]
        elif part[0] == "f":
            faces.setdefault(group, []).append([tuple(int(i) - 1 for i in c.split("/")[:2]) for c in part[1:]])
    return np.array(points), np.array(uvs), faces


def add_target(points, name, amount):
    for line in open(FOLDER / "repo" / f"{name}.target", encoding="utf-8"):
        if line.strip() and not line.startswith("#"):
            i, *delta = line.split()
            points[int(i)] += amount * np.array([float(d) for d in delta])


def turn(axis, angle):
    """Rotation matrix about an axis."""
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def turn_between(a, b, share=1.0):
    a, b = a / np.linalg.norm(a), np.asarray(b, float) / np.linalg.norm(b)
    return turn(np.cross(a, b), share * np.arccos(np.clip(a @ b, -1, 1)))


def pose(points, rotations):
    """Moves the points with the skeleton. rotations: bone name to a function of the bone's place, giving a matrix."""
    skeleton = json.load(open(FOLDER / "repo/default.mhskel"))
    weights = json.load(open(FOLDER / "repo/default_weights.mhw"))["weights"]
    joint = {name: points[ids].mean(axis=0) for name, ids in skeleton["joints"].items()}
    place = {}

    def world(bone):
        if bone is None:
            return np.eye(3), np.zeros(3)
        if bone not in place:
            r, t = world(skeleton["bones"][bone]["parent"])
            if bone in rotations:
                head = joint[skeleton["bones"][bone]["head"]]
                own = rotations[bone]
                r, t = r @ own, r @ (head - own @ head) + t
            place[bone] = (r, t)
        return place[bone]

    moved, total = np.zeros_like(points), np.zeros(len(points))
    for bone, pairs in weights.items():
        r, t = world(bone)
        ids = np.array([int(i) for i, _ in pairs])
        w = np.array([w for _, w in pairs])
        moved[ids] += w[:, None] * (points[ids] @ r.T + t)
        total[ids] += w
    free = total < 1e-6
    moved[free], total[free] = points[free], 1
    return moved / total[:, None]


def fit(points, kind, name):
    """Fits a MakeHuman accessory, such as eyebrows, onto the body."""
    folder = FOLDER / "assets" / kind / name
    _, uvs, faces = read_obj(folder / f"{name}.obj")
    scale, fitted, reading = np.ones(3), [], False
    for line in open(folder / f"{name}.mhclo", encoding="utf-8"):
        part = line.split()
        if part and part[0] in ("x_scale", "y_scale", "z_scale"):
            axis = "xyz".index(part[0][0])
            scale[axis] = abs(points[int(part[1])][axis] - points[int(part[2])][axis]) / float(part[3])
        elif part[:2] == ["verts", "0"]:
            reading = True
        elif reading and part and part[0].isdigit():
            if len(part) == 1:
                fitted.append(points[int(part[0])])
            else:
                ids, w, offset = [int(i) for i in part[:3]], np.array([float(x) for x in part[3:6]]), np.array([float(x) for x in part[6:9]])
                fitted.append(w @ points[ids] + offset * scale)
        elif reading and part:
            reading = False
    return np.array(fitted), uvs, [f for group in faces.values() for f in group]


def triangles(points, uvs, faces):
    """Splits faces into triangles and gives each point and texture position pair its own vertex, with smooth normals."""
    tri = np.array([[f[0], f[i], f[i + 1]] for f in faces for i in range(1, len(f) - 1)])
    corner = points[tri[:, :, 0]]
    face_normal = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    normal = np.zeros_like(points)
    for k in range(3):
        np.add.at(normal, tri[:, k, 0], face_normal)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-12
    pairs, index = np.unique(tri.reshape(-1, 2), axis=0, return_inverse=True)
    uv = uvs[pairs[:, 1]].copy()
    uv[:, 1] = 1 - uv[:, 1]
    return points[pairs[:, 0]], normal[pairs[:, 0]], uv, index.reshape(-1)


def write_glb(path, parts):
    data, views, accessors, doc = bytearray(), [], [], {"meshes": [], "nodes": [], "materials": [], "textures": [], "images": []}

    def view(raw):
        data.extend(b"\0" * (-len(data) % 4))
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(raw)})
        data.extend(raw)
        return len(views) - 1

    def accessor(array, kind, component):
        extra = {"min": array.min(0).tolist(), "max": array.max(0).tolist()} if kind == "VEC3" else {}
        accessors.append({"bufferView": view(array.tobytes()), "componentType": component, "count": len(array), "type": kind, **extra})
        return len(accessors) - 1

    for i, (name, (p, n, uv, index), image, mime) in enumerate(parts):
        attributes = {"POSITION": accessor(p.astype("<f4"), "VEC3", 5126), "NORMAL": accessor(n.astype("<f4"), "VEC3", 5126), "TEXCOORD_0": accessor(uv.astype("<f4"), "VEC2", 5126)}
        doc["meshes"].append({"name": name, "primitives": [{"attributes": attributes, "indices": accessor(index.astype("<u4"), "SCALAR", 5125), "material": i}]})
        doc["nodes"].append({"name": name, "mesh": i})
        doc["images"].append({"bufferView": view(image), "mimeType": mime})
        doc["textures"].append({"source": i})
        doc["materials"].append({"name": name, "pbrMetallicRoughness": {"baseColorTexture": {"index": i}, "metallicFactor": 0, "roughnessFactor": 0.55}, **({"alphaMode": "BLEND", "doubleSided": True} if mime == "image/png" else {})})
    doc |= {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(len(parts)))}], "bufferViews": views, "accessors": accessors, "buffers": [{"byteLength": len(data)}]}
    text = json.dumps(doc).encode()
    text += b" " * (-len(text) % 4)
    data.extend(b"\0" * (-len(data) % 4))
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(data)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(data), b"BIN\0") + data)


def picture(path, size, kind):
    out = io.BytesIO()
    image = Image.open(path).resize((size, size), Image.LANCZOS)
    image.convert("RGB").save(out, "JPEG", quality=88) if kind == "JPEG" else image.save(out, "PNG", optimize=True)
    return out.getvalue()


body, uvs, faces = read_obj(FOLDER / "repo/base.obj")
for age, share in (("young", 1 - OLD), ("old", OLD)):
    add_target(body, f"caucasian-male-{age}", share)
    add_target(body, f"male-{age}-maxweight", share * WEIGHT)

joints = json.load(open(FOLDER / "repo/default.mhskel"))
spot = lambda bone, end="head": body[joints["joints"][joints["bones"][bone][end]]].mean(axis=0)
rotations = {}
# His left arm lies out on an arm board. His right arm lies along his side. In these axes his left is +x, up is +y, front is +z.
for side, goal in (("L", [1, 0, 0.0]), ("R", [-0.13, -1, 0.1])):
    arm = spot(f"wrist.{side}") - spot(f"upperarm01.{side}")
    first = turn_between(arm, goal, 0.3)
    rotations[f"shoulder01.{side}"] = first
    rotations[f"upperarm01.{side}"] = first.T @ turn_between(arm, goal)
    for bone, angle in (("lowerarm01", 30), ("lowerarm02", 35), ("wrist", 20)) if side == "L" else ():
        rotations[f"{bone}.{side}"] = turn(arm, np.radians(-angle))  # palm up
LIDS = 28  # degrees that close the eyes
for side in "LR":
    rotations[f"foot.{side}"] = turn([1, 0, 0], np.radians(32))  # relaxed feet
    rotations[f"orbicularis03.{side}"] = turn([1, 0, 0], np.radians(LIDS))
    rotations[f"orbicularis04.{side}"] = turn([1, 0, 0], np.radians(-LIDS * 0.12))
body = pose(body, rotations)

skin_faces = faces["body"]
navel_uv = np.array([0.3795, 1 - 0.4315])
used = {c for f in skin_faces for c in f}
navel = min(used, key=lambda c: np.sum((uvs[c[1]] - navel_uv) ** 2))[0]

to_world = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]]) * 0.1  # lying on his back, head to the south, decimetres to metres


def lay(points):
    """To room coordinates, with the abdomen raised by gas and the navel at the camera port."""
    def place(p):
        q = p @ to_world.T - body[navel] @ to_world.T
        x, y, z = q.T
        front = np.clip((y + 0.13) / 0.1, 0, 1)
        q[:, 1] += GAS * front * np.exp(-((x / 0.17) ** 4) - ((z - 0.05) / 0.17) ** 4)
        return q
    return place(points) + NAVEL - place(body[[navel]])[0]


world = lay(body)
names = {c[0] for f in skin_faces for c in f}
ids = np.array(sorted(names))
torso = ids[(np.abs(world[ids, 0] - NAVEL[0]) < 0.12) & (np.abs(world[ids, 2] - 1.0) < 0.2)]
print("height", round(np.ptp(world[ids, 2]), 3), "back at", round(world[torso, 1].min(), 3), "crown at", round(world[ids, 2].max(), 3), "feet at", round(world[ids, 2].min(), 3))

brow = fit(body, "eyebrows", "eyebrow008")
lash = fit(body, "eyelashes", "eyelashes01")
assets = FOLDER / "assets"
write_glb(Path(__file__).with_name("patient.glb"), [
    ("patientSkin", triangles(world, uvs, skin_faces), picture(assets / "skins/middleage_caucasian_male/middleage_lightskinned_male_diffuse.png", 2048, "JPEG"), "image/jpeg"),
    ("patientBrows", triangles(lay(brow[0]), brow[1], brow[2]), picture(assets / "eyebrows/eyebrow008/eyebrow008.png", 256, "PNG"), "image/png"),
    ("patientLashes", triangles(lay(lash[0]), lash[1], lash[2]), picture(assets / "eyelashes/eyelashes01/eyelashes01.png", 256, "PNG"), "image/png"),
])
