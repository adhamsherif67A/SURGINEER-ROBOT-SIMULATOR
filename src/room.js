import {
  Color, DoubleSide, HalfFloatType, LinearMipmapLinearFilter, MathUtils, Matrix4, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator,
  RGBADepthPacking, SpotLight, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import { loadShapes } from './load-shapes.js';
import { drawScreen, logo } from './room-screens.js';
import { addDetail, kindOf } from './surface-look.js';
import { liftGLSL, tiltShareGLSL } from './theatre-layout.js';
import { fineRelief } from './tissue-look.js';
import { warm } from './warm.js';

const BAKE_SCALE = [6, 2]; // brightest stored value per mode, as in tools/bake-room.js
const LAMP_CANDELA = [10, 14]; // must match tools/bake-room.js, which stored their bounced light
const LAMPS = [[-0.78, 2.16, 0.18], [0.52, 2.24, 0.12]];
const LAMP_TARGET = [-0.16, 0.93, 0.76];

const dim = { value: 0 }; // 0 is bright, 1 is dimmed. Shared by every baked material.

// The polished floor: the room seen from below it, upside down.
const shine = { mirror: { value: null }, mirrorPlace: { value: new Matrix4() }, mirrorOn: { value: false } };

const gas = { value: 1 }; // how full the abdomen is. 1 is the stored shape
const RISES = /^(patientSkin|drape)/;
const sink = (shader) => {
  shader.uniforms.gas = gas;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float gas;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.y -= (1.0 - gas) * ${liftGLSL};`);
};

const tilt = { value: new Matrix4() }; // of the operating table. What tilts is not a separate mesh, so the points are moved here
const STILL = /^(floor|wall|ceiling|cove|accent|diffuser|led|can|trim|lamp|robot)/;
const lean = (shader, name) => {
  shader.uniforms.tilt = tilt;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform mat4 tilt;')
    .replace('#include <project_vertex>', `${tiltShareGLSL(RISES.test(name))}\ntransformed = mix(transformed, (tilt * vec4(transformed, 1.0)).xyz, tiltShare);\n#include <project_vertex>`);
};
const shadowOf = (change, key) => {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  material.onBeforeCompile = change;
  material.customProgramCacheKey = () => key;
  return material;
};
const sunkShadow = shadowOf((shader) => { sink(shader); lean(shader, 'drape'); }, 'sunk');
const leanShadow = shadowOf((shader) => lean(shader, ''), 'lean');

/** Adds the pre-calculated light to a material, blended between the two lighting modes. */
function withBakedLight(material, name) {
  const kind = kindOf(name);
  material.onBeforeCompile = (shader) => {
    if (kind) addDetail(shader, kind, 'vSpot');
    shader.uniforms.dim = dim;
    if (RISES.test(name)) sink(shader);
    if (!STILL.test(name)) lean(shader, name);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 bake0;\nattribute vec4 bake1;\nvarying vec3 vBake0;\nvarying vec3 vBake1;\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBake0 = bake0.rgb * bake0.rgb * ${BAKE_SCALE[0].toFixed(1)};
        vBake1 = bake1.rgb * bake1.rgb * ${BAKE_SCALE[1].toFixed(1)};
        vSpot = position;`);
    const floor = name === 'floor';
    if (floor) {
      Object.assign(shader.uniforms, shine);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 mirrorPlace;\nvarying vec4 vMirror;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirror = mirrorPlace * modelMatrix * vec4(position, 1.0);');
    }
    const flecks = floor ? `
        vec2 cell = vSpot.xz * 210.0;
        float fade = clamp(1.6 - 1.2 * max(fwidth(cell.x), fwidth(cell.y)), 0.0, 1.0);
        float fleck = fract(sin(dot(floor(cell), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + fade * (fleck > 0.93 ? 0.55 : fleck < 0.07 ? -0.4 : 0.0);` : '';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float dim;\nvarying vec3 vBake0;\nvarying vec3 vBake1;\nvarying vec3 vSpot;${floor ? '\nuniform sampler2D mirror;\nuniform bool mirrorOn;\nvarying vec4 vMirror;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${flecks}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 baked = mix(vBake0, vBake1, dim);
        irradiance = baked * PI; // replaces the engine's flat surrounding light
        radiance *= clamp(dot(baked, vec3(0.3, 0.6, 0.1)) / mix(0.2, 0.03, dim), 0.12, 1.0); // no reflections in dark corners
        ${floor ? `if (mirrorOn) {
          radiance *= mix(0.12, 0.45, dim); // a little of the rough guess stays, so a dark floor can still be seen
          float level = 1.0 + 4.0 * roughnessFactor; // a worn floor gives a softer picture
          for (int i = 0; i < 8; i++) {
            float angle = 0.7854 * float(i);
            radiance += textureLod(mirror, vMirror.xy / vMirror.w + (i < 4 ? 0.6 : 1.4) * vec2(cos(angle), sin(angle)) * exp2(level) / vec2(textureSize(mirror, 0)), level).rgb / 8.0;
          }
        }` : ''}`);
  };
  material.customProgramCacheKey = () => `baked ${kind} ${name === 'floor'} ${RISES.test(name)} ${STILL.test(name)}`;
}

export class Room {
  /** onProgress gets a share from 0 to 1 while the file loads. */
  static async load(onProgress) {
    // The screens are drawn once, so the logo and the font must be there. Without them, the screens still work.
    const ready = Promise.allSettled([logo.decode(), document.fonts.load('16px "Instrument Sans Variable"')]);
    const file = await loadShapes('./room.glb', onProgress);
    await ready;
    return new Room(file.scene);
  }

  constructor(scene) {
    this.root = scene;
    this.solids = scene.userData.solids;
    this.screens = [];
    this.glowing = [];
    const made = new Map();
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const { attributes } = mesh.geometry;
      for (const [from, to] of [['_n', 'normal'], ['_bake0', 'bake0'], ['_bake1', 'bake1']]) {
        if (attributes[from]) mesh.geometry.setAttribute(to, attributes[from]).deleteAttribute(from);
      }
      const source = mesh.material;
      if (mesh.name.startsWith('screen')) {
        mesh.geometry.computeBoundingBox();
        mesh.material = new MeshBasicMaterial();
        this.screens.push({ mesh, name: mesh.name.replace(/^screen/, '').replace(/\d+$/, '') });
        return;
      }
      if (!made.has(source.name)) {
        const { color, roughness, metalness, map, transparent, side } = source;
        const material = new MeshStandardMaterial({ color, roughness, metalness, map, transparent, side });
        if (source.name === 'glass') Object.assign(material, { transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide });
        else withBakedLight(material, source.name);
        if (/^(drape|cap|tape)/.test(source.name)) material.side = DoubleSide; // cloth is seen from both sides
        const { glow } = source.userData;
        if (glow) {
          material.emissive = new Color(color);
          this.glowing.push({ material, glow });
        }
        made.set(source.name, material);
      }
      mesh.material = made.get(source.name);
      mesh.userData.kind = source.name;
      if (/^(floor|wall|ceiling)/.test(source.name)) mesh.renderOrder = 1; // drawn last, so what is hidden behind other things costs nothing
      if (!STILL.test(source.name)) mesh.customDepthMaterial = RISES.test(source.name) ? sunkShadow : leanShadow;
      mesh.receiveShadow = source.name !== 'glass';
      mesh.castShadow = !['glass', 'floor', 'ceiling', 'wall', 'wallLow', 'led', 'lampFace', 'white', 'cream', 'patientBrows', 'patientLashes'].includes(source.name);
    });
    this.lamps = LAMPS.map((at) => {
      const lamp = new SpotLight('#fffaf0', 0, 6, Math.acos(0.95), 0.5);
      lamp.position.set(...at);
      lamp.target.position.set(...LAMP_TARGET);
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.camera.near = 0.3;
      lamp.shadow.normalBias = 0.01;
      lamp.shadow.radius = 4;
      lamp.shadow.autoUpdate = false; // nothing in the light moves while walking
      scene.add(lamp, lamp.target);
      return lamp;
    });
    for (const s of this.screens) drawScreen(s, 0);
    this.setDim(0);
  }

  /** Photographs the room from its middle, so shiny surfaces and the robot reflect it. */
  async captureReflections(renderer, scene) {
    const maker = new PMREMGenerator(renderer);
    const middle = { position: new Vector3(0.3, 1.5, -0.9) };
    this.reflections = [];
    const like = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    for (let pass = 0; pass < 2; pass++) { // the second pass lets metal reflect metal
      for (const mode of [0, 1]) {
        this.setDim(mode);
        scene.environment = this.reflections[mode] ?? null;
        scene.environmentIntensity = 1;
        if (mode === 0) await warm(renderer, scene, new PerspectiveCamera(), like);
        this.refreshShadows();
        const shot = maker.fromScene(scene, 0, 0.05, 20, middle).texture;
        this.next = [...(this.next ?? []), shot];
      }
      this.reflections = this.next;
      this.next = undefined;
    }
    maker.dispose();
    like.dispose();
    this.scene = scene;
    this.setDim(0);
  }

  /** Draws what the floor reflects, for a camera that is about to see it. Without a camera, the floor goes back to a rough guess. */
  mirror(renderer, camera) {
    shine.mirrorOn.value = false;
    if (!camera) return;
    if (!this.below) {
      this.below = new PerspectiveCamera();
      this.pool = new WebGLRenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
      this.floors = [];
      this.root.traverse((o) => { if (o.userData.kind === 'floor') this.floors.push(o); });
    }
    const { below, pool } = this;
    const size = renderer.getDrawingBufferSize(new Vector2()).multiplyScalar(0.5).ceil();
    if (pool.width !== size.x || pool.height !== size.y) pool.setSize(size.x, size.y);
    camera.updateMatrixWorld();
    const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const to = camera.getWorldDirection(new Vector3()).add(eye);
    below.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    for (const v of [eye, to, below.up]) v.y *= -1;
    below.position.copy(eye);
    below.lookAt(to);
    below.near = camera.near;
    below.far = camera.far;
    below.updateMatrixWorld();
    below.projectionMatrix.copy(camera.projectionMatrix);
    below.projectionMatrix.elements[8] *= -1; // left and right are swapped down there
    below.projectionMatrixInverse.copy(below.projectionMatrix).invert();
    shine.mirrorPlace.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(below.projectionMatrix).multiply(below.matrixWorldInverse);
    for (const f of this.floors) f.visible = false;
    renderer.setRenderTarget(pool);
    fineRelief.value = false; // the floor blurs it anyway
    renderer.render(this.scene, below);
    fineRelief.value = true;
    renderer.setRenderTarget(null);
    for (const f of this.floors) f.visible = true;
    shine.mirror.value = pool.texture;
    shine.mirrorOn.value = true;
  }

  /** 0 is before the gas, 1 is filled. */
  setGas(share) { gas.value = share; }

  /** matrix: from tableTilt. */
  setTilt(matrix) { tilt.value.copy(matrix); }

  refreshShadows() {
    for (const lamp of this.lamps) lamp.shadow.needsUpdate = true;
  }

  /** 0 is fully bright, for walking and preparing. 1 is dimmed, for using the robot. */
  setDim(amount) {
    dim.value = amount;
    this.lamps.forEach((lamp) => { lamp.intensity = MathUtils.lerp(...LAMP_CANDELA, amount); });
    for (const { material, glow } of this.glowing) material.emissiveIntensity = MathUtils.lerp(...glow, amount);
    for (const { mesh } of this.screens) mesh.material.color.setScalar(MathUtils.lerp(0.8, 1.15, amount));
    if (!this.scene) return;
    // The two reflections swap halfway, at a point where they are about equally bright.
    this.scene.environment = this.reflections[amount < 0.5 ? 0 : 1];
    this.scene.environmentIntensity = amount < 0.5 ? MathUtils.lerp(1, 0.2, amount * 2) : 1;
  }
}
