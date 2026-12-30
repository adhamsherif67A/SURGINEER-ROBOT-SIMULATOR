// The names around a robot in the studio. Choosing one lights its part and darkens the others. The page needs #stage with the svg #leaders in it.
import { Raycaster, Vector3 } from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { addGrain } from './load-robot.js';

const $ = (id) => document.getElementById(id);
export const LAMP = '#a5e3ea';

export class Labels {
  chosen = null; // the part
  since = 0; // when it was chosen
  materials = {}; // part id -> shared material -> this part's copy
  #area = '';

  /**
   * parts: [{ id, name, links, close }]. links: names of the objects it is made of, with what hangs on them. close: seen from near, so the other names go away. side: where its name stands, if that is not left to the picture.
   * root: the robot, in its pose. points: places in the room for parts without a shape. change(part): runs at every choice, part or null.
   */
  constructor({ parts, root, studio, points = {}, change }) {
    this.change = change;
    this.camera = studio.camera;
    const partOf = (o) => parts.find((p) => p.links.includes(o.name)) ?? (o.parent && partOf(o.parent));
    const meshes = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const { id } = partOf(o);
      const own = this.materials[id] ??= new Map();
      if (!own.has(o.material)) {
        const material = o.material.clone();
        addGrain(material); // a copy loses it
        material.userData = { color: material.color.clone(), emissive: material.emissive.clone(), glow: material.emissiveIntensity };
        own.set(o.material, material);
      }
      o.material = own.get(o.material);
      o.geometry.boundsTree ??= new MeshBVH(o.geometry, { indirect: true }); // the search for the spots is 100 times faster with it
      o.raycast = acceleratedRaycast;
      meshes.push(o);
    });
    const eye = studio.middle.clone().addScaledVector(studio.from, 3);
    this.list = parts.map((part) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: part.name });
      button.onpointerenter = (e) => { if (e.pointerType === 'mouse') this.choose(part); };
      button.onfocus = () => this.choose(part);
      button.onclick = () => { this.choose(part); $('tab-robot').scrollIntoView({ block: 'nearest' }); };
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      $('leaders').append(line);
      $('stage').append(button);
      return { part, button, line, anchor: points[part.id] ? { object: studio.scene, at: points[part.id] } : this.#anchor(part, meshes, eye) };
    });
  }

  /** The spot a label points at: a visible point near the middle of what can be seen of the part. */
  #anchor(part, meshes, eye) {
    const copies = [...this.materials[part.id].values()];
    const own = meshes.filter((m) => copies.includes(m.material));
    const ray = new Raycaster();
    const [seen, all] = [[], []];
    for (const mesh of own) {
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i += Math.ceil(position.count / 40)) {
        const at = mesh.localToWorld(new Vector3().fromBufferAttribute(position, i));
        all.push({ mesh, at });
        ray.set(eye, at.clone().sub(eye).normalize());
        const hit = ray.intersectObjects(meshes, false)[0];
        if (hit && own.includes(hit.object)) seen.push({ mesh: hit.object, at: hit.point });
      }
    }
    const spots = seen.length ? seen : all; // a part that is hidden from here still gets its line
    const middle = spots.reduce((sum, p) => sum.addScaledVector(p.at, 1 / spots.length), new Vector3());
    const best = spots.reduce((a, b) => (b.at.distanceTo(middle) < a.at.distanceTo(middle) ? b : a));
    return { object: best.mesh, at: best.mesh.worldToLocal(best.at.clone()) };
  }

  choose(part) {
    this.chosen = part;
    this.since = performance.now();
    for (const l of this.list) l.button.setAttribute('aria-pressed', l.part === part);
    for (const [id, materials] of Object.entries(this.materials)) {
      const active = id === part?.id;
      for (const material of materials.values()) {
        const { color, emissive, glow } = material.userData;
        if (active) material.emissive.set(LAMP).multiplyScalar(0.28);
        else material.emissive.copy(emissive);
        material.emissiveIntensity = active ? 1 : part ? 0.2 * glow : glow;
        material.color.copy(color).multiplyScalar(part && !active ? 0.22 : 1);
      }
    }
    this.change(part);
  }

  /** Puts the names beside the robot and draws their lines. area: the free part of the window. */
  place(area) {
    for (const l of this.list) {
      const p = l.anchor.object.localToWorld(l.anchor.at.clone()).project(this.camera);
      l.x = ((p.x + 1) / 2) * innerWidth;
      l.y = ((1 - p.y) / 2) * innerHeight;
    }
    // Sides and order are settled once per window size, so names stay put while the arm moves.
    const key = `${area.x},${area.w},${area.h}`;
    if (key !== this.#area) {
      this.#area = key;
      const order = [...this.list].sort((a, b) => a.x - b.x);
      order.forEach((l, i) => { l.side = l.part.side ?? (i < order.length / 2 ? 'left' : 'right'); });
      for (const side of ['left', 'right']) {
        const list = order.filter((l) => l.side === side);
        list.sort((a, b) => a.y - b.y).forEach((l, i) => {
          l.row = area.y + area.h * (0.1 + (0.8 * (i + 0.5)) / list.length);
          l.button.style.top = `${l.row}px`;
          l.button.style.left = side === 'left' ? `${area.x + 12}px` : 'auto';
          l.button.style.right = side === 'right' ? '12px' : 'auto';
        });
      }
      for (const l of this.list) l.width = l.button.offsetWidth;
    }
    for (const l of this.list) {
      const [from, to] = l.side === 'left' ? [area.x + 12 + l.width + 6, 22] : [innerWidth - 12 - l.width - 6, -22];
      l.line.setAttribute('points', `${from},${l.row} ${from + to},${l.row} ${l.x.toFixed(1)},${l.y.toFixed(1)}`);
      l.line.classList.toggle('on', l.part === this.chosen);
      l.line.style.visibility = this.chosen?.close && l.part !== this.chosen ? 'hidden' : 'visible'; // their parts are out of the picture
    }
  }
}
