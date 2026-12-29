import { PropertyBinding } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Gives moulded plastic its very fine grain. It fades out with distance, so it never flickers. */
export function addGrain(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vPlace;
float speck(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float grain(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(speck(i), speck(i + vec3(1, 0, 0)), f.x), mix(speck(i + vec3(0, 1, 0)), speck(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(speck(i + vec3(0, 0, 1)), speck(i + vec3(1, 0, 1)), f.x), mix(speck(i + vec3(0, 1, 1)), speck(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 cell = vPlace * 1100.0; // grains of about 1 mm
  float clear = 1.0 - smoothstep(0.25, 0.9, length(fwidth(cell)));
  if (clear > 0.0) {
    float here = grain(cell);
    vec3 slope = vec3(grain(cell + vec3(0.5, 0, 0)), grain(cell + vec3(0, 0.5, 0)), grain(cell + vec3(0, 0, 0.5))) - here;
    normal = normalize(normal + 0.09 * clear * slope);
  }
}`);
  };
  material.customProgramCacheKey = () => 'grain';
}

/** Loads robot.glb. Returns a map from the mesh names in robot-joints.json to their models. */
export async function loadRobot(specs) {
  const { scene } = await new GLTFLoader().loadAsync('./robot.glb');
  const plastics = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (o.material.name === 'led') o.material.emissiveIntensity = 2.5;
    if (o.material.name === 'plastic') plastics.add(o.material);
  });
  plastics.forEach(addGrain);
  const names = Object.values(specs).flat().flatMap((j) => j.visuals).map((v) => v.mesh).filter(Boolean);
  // The loader removes slashes and dots from names, so look each part up the same way.
  return new Map(names.map((name) => [name, scene.getObjectByName(PropertyBinding.sanitizeNodeName(name))]));
}
