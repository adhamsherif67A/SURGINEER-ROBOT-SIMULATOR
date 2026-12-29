"""Expands the dVRK Si robot description into src/robot-joints.json.

Needs: pip install xacro pyyaml
Usage: python tools/robot-joints.py <path to a clone of jhu-dvrk/dvrk_model>
"""
import json, math, pathlib, shutil, sys, tempfile
import xml.etree.ElementTree as ET
import xacro

REPO = pathlib.Path(sys.argv[1]).resolve()
OUT = pathlib.Path(__file__).resolve().parent.parent / "src" / "robot-joints.json"
# Named after the source files: Si_straight_black, _green and so on. The exact shades are our choice.
ENDOSCOPE = {"body": [0.75, 0.76, 0.78, 1], "black": [0.05, 0.05, 0.06, 1], "metal": [0.7, 0.71, 0.73, 1],
             "green": [0.1, 0.45, 0.25, 1], "lens": [0.08, 0.12, 0.2, 1]}
INSTRUMENTS = {"hook": "420183", "maryland": "420172"}


def numbers(text):
    return [float(v) for v in text.split()]


def expand(folder, path, **args):
    root = ET.fromstring(xacro.process_file(str(folder / path), mappings=args).toxml())
    links = {}
    for link in root.findall("link"):
        visuals = []
        for visual in link.findall("visual"):
            mesh = visual.find("geometry/mesh")
            shape = visual.find("geometry")[0]
            origin, color = visual.find("origin"), visual.find("material/color")
            item = {"xyz": numbers(origin.get("xyz", "0 0 0")) if origin is not None else [0, 0, 0],
                    "rpy": numbers(origin.get("rpy", "0 0 0")) if origin is not None else [0, 0, 0]}
            if mesh is not None:
                item["mesh"] = mesh.get("filename").split("dvrk_model/meshes/")[1]
                if item["mesh"].endswith(".dae"):  # the same endoscope parts exist as STL, without their colours
                    item["mesh"] = item["mesh"][:-3] + "stl"
                    item["color"] = ENDOSCOPE[item["mesh"].split("_")[-1][:-4]]
                item["scale"] = numbers(mesh.get("scale", "1 1 1"))
            else:
                item[shape.tag] = {k: float(v) if k != "size" else numbers(v) for k, v in shape.attrib.items()}
            if color is not None:
                item["color"] = numbers(color.get("rgba"))
            visuals.append(item)
        links[link.get("name")] = visuals
    joints = []
    for joint in root.findall("joint"):
        origin, axis, limit, mimic = (joint.find(t) for t in ("origin", "axis", "limit", "mimic"))
        item = {"name": joint.get("name"), "type": joint.get("type"),
                "parent": joint.find("parent").get("link"), "child": joint.find("child").get("link"),
                "xyz": numbers(origin.get("xyz", "0 0 0")) if origin is not None else [0, 0, 0],
                "rpy": numbers(origin.get("rpy", "0 0 0")) if origin is not None else [0, 0, 0],
                "visuals": links[joint.find("child").get("link")]}
        if joint.get("type") != "fixed":
            item["axis"] = numbers(axis.get("xyz"))
            item["limit"] = [float(limit.get("lower")), float(limit.get("upper"))]
        if mimic is not None:
            item["mimic"] = {"joint": mimic.get("joint"), "multiplier": float(mimic.get("multiplier", 1)), "offset": float(mimic.get("offset", 0))}
        joints.append(item)
    return joints


with tempfile.TemporaryDirectory() as tmp:
    folder = pathlib.Path(tmp) / "urdf"
    shutil.copytree(REPO / "urdf", folder)
    for file in folder.rglob("*.xacro"):  # xacro cannot find ROS packages without ROS
        file.write_text(file.read_text(encoding="utf-8").replace("$(find dvrk_model)/urdf", folder.as_posix()), encoding="utf-8")
    data = {name: expand(folder, "Si/PSM1.urdf.xacro", instrument=code) for name, code in INSTRUMENTS.items()}
    data["ecm"] = expand(folder, "Si/ECM.urdf.xacro")
    data["setup"] = expand(folder, "Si/SUJ.urdf.xacro")
OUT.write_text(json.dumps(data, indent=1), encoding="utf-8")
