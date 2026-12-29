import { PropertyBinding } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Loads robot.glb. Returns a map from the mesh names in robot-joints.json to their models. */
export async function loadRobot(specs) {
  const { scene } = await new GLTFLoader().loadAsync('./robot.glb');
  scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  const names = Object.values(specs).flat().flatMap((j) => j.visuals).map((v) => v.mesh).filter(Boolean);
  // The loader removes slashes and dots from names, so look each part up the same way.
  return new Map(names.map((name) => [name, scene.getObjectByName(PropertyBinding.sanitizeNodeName(name))]));
}
