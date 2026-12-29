// Things on the docked cart that the published model does not have: arm numbers and hanging cables. Our own design, guided by public photos.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3,
} from 'three';

const [STEPS, SIDES] = [72, 7];
const UP = new Vector3(0, 1, 0);

/** A cable through points that are fixed to moving links. A number between two points lets the cable hang down there by that many metres. */
export class Cable {
  constructor(points, radius, color) {
    this.points = points;
    this.radius = radius;
    this.last = null;
    const geometry = new BufferGeometry();
    for (const name of ['position', 'normal']) geometry.setAttribute(name, new BufferAttribute(new Float32Array(3 * (STEPS + 1) * SIDES), 3));
    const index = [];
    for (let i = 0; i < STEPS; i++) {
      for (let j = 0; j < SIDES; j++) {
        const [a, b] = [i * SIDES + j, i * SIDES + ((j + 1) % SIDES)];
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    }
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.55 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Follows the links. Does nothing while they stand still. The mesh must hang on an object without its own movement. */
  update() {
    const at = this.points.map((p) => (typeof p === 'number' ? p : p.link.localToWorld(new Vector3(...p.at))));
    at.forEach((p, i) => { if (typeof p === 'number') at[i] = at[i - 1].clone().lerp(at[i + 1], 0.5).addScaledVector(UP, -p); });
    if (this.last?.every((p, i) => p.distanceToSquared(at[i]) < 1e-8)) return;
    this.last = at;
    const curve = new CatmullRomCurve3(at, false, 'centripetal');
    const { position, normal } = this.mesh.geometry.attributes;
    const [way, side, out] = [new Vector3(), new Vector3(1, 0, 0), new Vector3()];
    for (let i = 0; i <= STEPS; i++) {
      const p = curve.getPoint(i / STEPS);
      curve.getTangent(i / STEPS, way);
      side.addScaledVector(way, -side.dot(way)).normalize(); // carried along, so the tube does not twist
      const other = way.clone().cross(side);
      for (let j = 0; j < SIDES; j++) {
        const angle = (2 * Math.PI * j) / SIDES;
        out.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
        normal.setXYZ(i * SIDES + j, out.x, out.y, out.z);
        position.setXYZ(i * SIDES + j, p.x + out.x * this.radius, p.y + out.y * this.radius, p.z + out.z * this.radius);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

/** The number of an arm in a ring, printed on the round post at the end of its setup arm. */
function badge(number) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = canvas.getContext('2d');
  g.strokeStyle = g.fillStyle = '#2e3236';
  g.lineWidth = 10;
  g.arc(64, 64, 55, 0, 7);
  g.stroke();
  g.font = '700 82px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(number, 64, 69);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const [r, size] = [0.0556, 0.056];
  const mesh = new Mesh(
    new CylinderGeometry(r, r, size, 16, 1, true, -size / r / 2, size / r).rotateX(Math.PI / 2).rotateZ(Math.PI),
    new MeshStandardMaterial({ map, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

/** The cables of a docked cart: two from the endoscope to the column, one for each instrument. */
export function cartCables(cart) {
  const { links } = cart.setup;
  const { ECM, PSM1, PSM2 } = cart.arms;
  return [
    // The camera and light cables, from the back of the endoscope along the camera arm to the column.
    ...[0.012, -0.012].map((x, i) => new Cable([
      { link: ECM.links.ECM_endoscope_link, at: [x, 0, -0.105] }, { link: ECM.links.ECM_endoscope_link, at: [x, 0, -0.19] }, -0.1,
      { link: links.SUJ_ECM_L2, at: [0.36, x, 0.142] }, { link: links.SUJ_ECM_L2, at: [0.2, x, 0.143] }, { link: links.SUJ_ECM_L2, at: [0, x, 0.142] },
      { link: links.SUJ_ECM_L2, at: [-0.085, x, 0.09] }, { link: links.SUJ_ECM_L1, at: [0.24, 0.072, 0.07 + 2 * x] }, { link: links.SUJ_ECM_L1, at: [0.05, 0.078, 0.07 + 2 * x] },
    ], i ? 0.0042 : 0.006, i ? '#9a9c95' : '#23272a')),
    // The electric cables of the two instruments.
    ...[[PSM1, 'PSM1'], [PSM2, 'PSM2']].map(([arm, name]) => new Cable([
      { link: arm.links.PSM1_housing_link, at: [0, 0.012, -0.04] }, { link: arm.links.PSM1_housing_link, at: [0, 0.012, -0.09] },
      { link: arm.links.PSM1_pitch_3_link, at: [0.03, -0.2, -0.05] },
      // Clipped to the free side of the arm, so it bends with the joints.
      { link: arm.links.PSM1_pitch_2_link, at: [0.3, -0.035, -0.037] }, { link: arm.links.PSM1_pitch_2_link, at: [0.19, -0.113, -0.036] },
      { link: arm.links.PSM1_pitch_2_link, at: [0.07, -0.1, -0.04] },
      { link: arm.links.PSM1_pitch_link, at: [0.12, -0.05, -0.07] }, { link: arm.links.PSM1_pitch_link, at: [0.03, -0.02, -0.07] },
      { link: arm.links.PSM1_base_link, at: [0, -0.05, -0.062] }, { link: arm.links.PSM1_base_link, at: [0, -0.17, -0.056] },
      { link: links[`SUJ_${name}_L2`], at: [0.42, 0.062, 0.01] }, { link: links[`SUJ_${name}_L2`], at: [0.2, 0.056, 0.02] },
      { link: links[`SUJ_${name}_L1`], at: [0.35, 0.062, 0.07] },
    ], 0.0028, '#1f4f86')),
  ];
}

/** Adds the numbers and cables to a docked cart. Returns a function that lets the cables follow the arms. */
export function dressCart(cart, scene) {
  const { links } = cart.setup;
  for (const [name, number] of [['PSM1', 1], ['PSM2', 2], ['PSM3', 3]]) {
    for (const turn of [0, Math.PI / 2, -Math.PI / 2]) {
      const mesh = badge(number);
      mesh.position.set(0.458, 0, 0.034);
      mesh.rotation.z = turn;
      links[name === 'PSM3' ? 'SUJ_PSM3_L3' : `SUJ_${name}_L2`].add(mesh);
    }
  }
  const cables = cartCables(cart);
  cart.root.updateWorldMatrix(true, true);
  for (const cable of cables) { cable.update(); scene.add(cable.mesh); }
  return () => { for (const cable of cables) cable.update(); };
}
