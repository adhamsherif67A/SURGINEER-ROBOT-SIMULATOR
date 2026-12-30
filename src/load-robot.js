import { PropertyBinding } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addDetail, kindOf } from './surface-look.js';

/** Gives the robot's plastic its grain, smears and scuffs, and its metal a brushed look. Other materials stay as they are. */
export function addGrain(material) {
  const kind = kindOf(material.name);
  if (!kind) return;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;');
    addDetail(shader, kind, 'vPlace');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;');
  };
  material.customProgramCacheKey = () => `detail ${kind}`;
}

/** Loads robot.glb. Returns a map from the mesh names in robot-joints.json to their models. */
export async function loadRobot(specs) {
  const { scene } = await new GLTFLoader().loadAsync('./robot.glb');
  const materials = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (o.material.name === 'led') o.material.emissiveIntensity = 2.5;
    materials.add(o.material);
  });
  materials.forEach(addGrain);
  const names = Object.values(specs).flat().flatMap((j) => j.visuals).map((v) => v.mesh).filter(Boolean);
  // The loader removes slashes and dots from names, so look each part up the same way.
  return new Map(names.map((name) => [name, scene.getObjectByName(PropertyBinding.sanitizeNodeName(name))]));
}
