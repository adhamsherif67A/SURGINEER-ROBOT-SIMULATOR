import {
  BackSide, Color, Group, Mesh, MeshPhysicalMaterial, PerspectiveCamera, SphereGeometry, SpotLight, Vector3, WebGLRenderTarget, BufferAttribute, SRGBColorSpace,
} from 'three';
import { PORTS } from './theatre-layout.js';

export const INSIDE = 1; // drawing layer for what the endoscope sees. The room is on layer 0.

/** The endoscope's picture: the instruments inside an empty space under the abdominal wall. */
export class FieldView {
  constructor(cart, screens) {
    this.scope = cart.arms.ECM;
    this.screens = screens;
    this.root = new Group();
    this.camera = new PerspectiveCamera(60, 1, 0.003, 1); // shortcut: 60 degrees is our choice, find the Si endoscope's real angle in step 4
    this.camera.layers.set(INSIDE);

    const lamp = new SpotLight('#fff6ea', 0.075, 0.6, 1.1, 0.6); // the endoscope carries its own light
    lamp.position.set(0, 0, 0);
    lamp.layers.set(INSIDE);
    this.camera.add(lamp, lamp.target);
    lamp.target.position.set(0, 0, -1);

    // shortcut: a plain cavity stands in for the abdomen until the anatomy models of step 4.
    const shape = new SphereGeometry(1, 96, 64);
    const p = shape.attributes.position;
    const colors = new Float32Array(3 * p.count);
    const tone = new Color();
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const bump = Math.sin(7 * x + 3 * Math.sin(5 * z)) * Math.sin(6 * z + 2 * Math.sin(6 * y));
      p.setXYZ(i, x * (1 + 0.03 * bump), y * (1 + 0.04 * bump), z * (1 + 0.03 * bump));
      tone.setRGB(0.5 + 0.05 * bump, 0.17 + 0.04 * bump, 0.13 + 0.03 * bump).toArray(colors, 3 * i);
    }
    shape.setAttribute('color', new BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    const cavity = new Mesh(shape, new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35, side: BackSide, envMapIntensity: 0.1 }));
    cavity.layers.set(INSIDE);
    cavity.scale.set(0.17, 0.1, 0.19);
    cavity.position.copy(PORTS.ECM).add(new Vector3(0.03, -0.1, 0.09));
    this.root.add(cavity, this.camera);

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

  /** Puts the camera at the lens, looking along the endoscope with the horizon level. */
  follow() {
    const lens = this.scope.tipPosition();
    const along = new Vector3().setFromMatrixColumn(this.scope.links.ECM_adaptor_link.matrixWorld, 2);
    for (const c of [this.camera, this.small]) {
      c.position.copy(lens);
      c.lookAt(lens.clone().add(along));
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
    const shape = new SphereGeometry(0.034, 64, 24);
    const p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) { // an uneven edge, very flat
      const angle = Math.atan2(p.getZ(i), p.getX(i));
      const size = 1 + 0.22 * Math.sin(3 * angle + 1) + 0.14 * Math.sin(5 * angle) + 0.07 * Math.sin(11 * angle + 2);
      p.setXYZ(i, p.getX(i) * size, p.getY(i) * 0.12, p.getZ(i) * size);
    }
    shape.computeVertexNormals();
    const pool = new Mesh(shape, new MeshPhysicalMaterial({ color: '#4a0303', roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.05 }));
    pool.position.copy(PORTS.ECM).add(new Vector3(0.03 + 0.4 * (x - 0.03), -0.186, 0.09 + 0.4 * (z - 0.09)));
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

  renderToScreens(renderer, scene) {
    renderer.setRenderTarget(this.target);
    this.render(renderer, scene, this.small);
    renderer.setRenderTarget(null);
  }
}
