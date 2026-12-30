import {
  BackSide, Color, Group, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PerspectiveCamera, SphereGeometry, SpotLight, Vector3, WebGLRenderTarget, BufferAttribute, SRGBColorSpace,
} from 'three';
import { Picture } from './picture.js';
import { PORTS, SCOPE_ANGLE } from './theatre-layout.js';
import { fineRelief, wet } from './tissue-look.js';
import { warm } from './warm.js';

export const INSIDE = 1; // drawing layer for what the endoscope sees. The room is on layer 0.
const SPACE = [0.2, 0.125, 0.21]; // half the size of the space inside, metres. Ours
const MIDDLE = PORTS.ECM.clone().add(new Vector3(0.03, -0.105, 0.11));

/** A flat pool of fluid with an uneven edge, lying on the x-z plane. */
export function makePool(radius, color, uneven = 1) {
  const shape = new SphereGeometry(radius, 64, 24);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i));
    const rim = Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / radius) ** 3; // a smooth middle, without ridges
    const size = 1 + rim * uneven * (0.22 * Math.sin(3 * angle + 1) + 0.14 * Math.sin(5 * angle) + 0.07 * Math.sin(11 * angle + 2));
    p.setXYZ(i, p.getX(i) * size, p.getY(i) * 0.12, p.getZ(i) * size);
  }
  shape.computeVertexNormals();
  return new Mesh(shape, new MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.05 }));
}

/** The endoscope's picture: the organs and the instruments under the abdominal wall. */
export class FieldView {
  constructor(cart, screens, anatomy) {
    this.anatomy = anatomy;
    this.scope = cart.arms.ECM;
    this.screens = screens;
    this.root = new Group();
    this.camera = new PerspectiveCamera(60, 1, 0.003, 1); // shortcut: 60 degrees is our choice, find the Si endoscope's real angle in step 4
    this.camera.layers.set(INSIDE);

    const lamp = new SpotLight('#fff6ea', 0.075, 0.6, 1.1, 0.6); // the endoscope carries its own light
    lamp.position.set(0.004, 0.003, 0); // beside the lens, so instruments throw a narrow shadow. The distance is ours
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.camera.near = 0.02;
    lamp.shadow.camera.far = 0.5;
    lamp.shadow.normalBias = 0.0012;
    lamp.shadow.radius = 5;
    this.lamp = lamp;
    lamp.layers.set(INSIDE);
    this.camera.add(lamp, lamp.target);
    lamp.target.position.set(0, 0, -1);

    // shortcut: the space around the organs is a plain shape in our own colours, wall above and fat below. No bowel loops.
    const shape = new SphereGeometry(1, 128, 96);
    const p = shape.attributes.position;
    const colors = new Float32Array(3 * p.count);
    const tone = new Color();
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const bump = Math.sin(7 * x + 3 * Math.sin(5 * z)) * Math.sin(6 * z + 2 * Math.sin(6 * y));
      const fat = MathUtils.smoothstep(-y, 0.25, 0.6);
      const lobes = fat * (Math.sin(23 * x + 4 * Math.sin(9 * z)) * Math.sin(21 * z + 3 * Math.sin(11 * x)) + 0.4 * Math.sin(47 * x + 2) * Math.sin(43 * z));
      p.setXYZ(i, x * (1 + 0.03 * bump), y * (1 + 0.03 * bump - 0.05 * lobes), z * (1 + 0.03 * bump));
      tone.setRGB(0.5 + 0.05 * bump, 0.17 + 0.04 * bump, 0.13 + 0.03 * bump).lerp(new Color().setRGB(0.62 + 0.08 * lobes, 0.36 + 0.07 * lobes, 0.11 + 0.03 * lobes), fat).toArray(colors, 3 * i);
    }
    shape.setAttribute('color', new BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    shape.setAttribute('rest', new BufferAttribute(p.array.map((v, i) => v * SPACE[i % 3]), 3));
    shape.setAttribute('open', new BufferAttribute(new Float32Array(p.count).fill(1), 1));
    const cavity = new Mesh(shape, wet('#ffffff', '#5a1a12', { tint: 0.25, spots: 120, grain: 0.0001, veins: 0.45, vertexColors: true, side: BackSide }));
    cavity.layers.set(INSIDE);
    cavity.receiveShadow = true;
    cavity.renderOrder = 1; // drawn last, so what the organs hide costs nothing
    cavity.scale.set(...SPACE);
    cavity.position.copy(MIDDLE);
    this.root.add(cavity, this.camera, anatomy.root);

    for (const name of ['PSM1', 'PSM2']) cart.arms[name].links[`PSM1_roll_link`].traverse((o) => o.layers.enable(INSIDE));

    this.target = new WebGLRenderTarget(512, 304, { samples: 2 });
    this.target.texture.colorSpace = SRGBColorSpace;
    this.small = this.camera.clone(false);
    this.small.aspect = 512 / 304;
    this.small.updateProjectionMatrix();
    this.root.add(this.small);
    for (const { mesh } of screens) {
      mesh.material.map = this.target.texture;
      mesh.material.needsUpdate = true;
    }
    this.follow();
  }

  /** Gets the room ready for its first picture. */
  prepareFirst(renderer, scene, camera) {
    this.picture ??= new Picture();
    return warm(renderer, scene, camera, this.fine ? this.picture.whole : null);
  }

  /** Gets every way of drawing ready while the learner reads, so nothing freezes later. scenes: others that paint() will draw. */
  async prepare(renderer, scene, camera, others) {
    const { whole } = this.picture;
    // Fluids and beads come later, so they are not in the scene yet.
    const later = new Group();
    const pools = [makePool(0.001, '#4a0303'), makePool(0.001, '#4d4a06')];
    Object.assign(pools[1].material, { transparent: true, opacity: 0.82 });
    later.add(...pools, new Mesh(pools[0].geometry, new MeshBasicMaterial()));
    later.traverse((o) => { o.layers.set(INSIDE); o.visible = false; o.receiveShadow = false; });
    this.root.add(later);
    const inside = (fine, target) => {
      const now = this.lamp.castShadow;
      this.lamp.castShadow = fine;
      const ready = warm(renderer, scene, this.camera, target);
      this.lamp.castShadow = now;
      return ready;
    };
    for (const [other, eye] of others) await warm(renderer, other, eye, whole);
    for (const fine of [this.fine, !this.fine]) {
      for (const target of fine ? [whole, this.target, null] : [this.target, null]) await inside(fine, target);
      await warm(renderer, scene, camera, fine ? whole : null);
      for (const [other, eye] of fine ? [] : others) await warm(renderer, other, eye);
    }
    this.root.remove(later);
  }

  /** Puts the camera at the lens, looking 30 degrees down from the endoscope. Rolling the endoscope turns that direction. */
  follow() {
    const lens = this.scope.tipPosition();
    const along = new Vector3().setFromMatrixColumn(this.scope.links.ECM_adaptor_link.matrixWorld, 2).normalize();
    const side = along.clone().cross(new Vector3(0, 1, 0)).normalize().applyAxisAngle(along, this.scope.get('roll'));
    const view = along.applyAxisAngle(side, -SCOPE_ANGLE);
    // shortcut: the picture stays level when the endoscope rolls. The real one turns with it.
    for (const c of [this.camera, this.small]) {
      c.position.copy(lens);
      c.lookAt(lens.clone().add(view));
      c.updateMatrixWorld();
    }
  }

  /** Puts the camera anywhere, for the endoscope held by hand. */
  look(from, to) {
    for (const c of [this.camera, this.small]) {
      c.position.copy(from);
      c.lookAt(to);
      c.updateMatrixWorld();
    }
  }

  /** Blood on the floor of the space, below a place [x, z] measured from the navel. */
  bleed([x, z]) {
    const pool = makePool(0.034, '#4a0303');
    const [px, pz] = [0.4 * (x - 0.03), 0.4 * (z - 0.09)];
    pool.position.copy(MIDDLE).add(new Vector3(px, 0.012 - SPACE[1] * Math.sqrt(1 - (px / SPACE[0]) ** 2 - (pz / SPACE[2]) ** 2), pz));
    pool.layers.set(INSIDE);
    this.root.add(pool);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  render(renderer, scene, camera = this.camera) {
    const outside = scene.environmentIntensity;
    scene.environmentIntensity = 0.08; // hardly any room light gets inside
    renderer.render(scene, camera);
    scene.environmentIntensity = outside;
  }

  /** Shadows and the finish of every picture, or the plain picture for a slow computer. */
  setFine(fine) {
    this.fine = fine;
    this.lamp.castShadow = fine;
    fineRelief.value = fine;
  }
  fine = true;

  /** The full-size picture at the console. */
  draw(renderer, scene) {
    this.#finish(renderer, this.camera, () => this.render(renderer, scene), 'endoscope');
  }

  /** Any other picture that fills the window. look: 'room' or 'robot'. */
  paint(renderer, scene, camera, look = 'room') {
    if (look === 'room') this.room?.mirror(renderer, this.fine ? camera : null);
    this.#finish(renderer, camera, () => renderer.render(scene, camera), look);
  }

  #finish(renderer, camera, render, look) {
    if (!this.fine) { render(); return; }
    this.picture ??= new Picture();
    this.picture.draw(renderer, camera, render, look);
  }

  renderToScreens(renderer, scene) {
    renderer.setRenderTarget(this.target);
    this.render(renderer, scene, this.small);
    renderer.setRenderTarget(null);
  }
}
