import { Raycaster, Vector2, Vector3 } from 'three';

const REACH = 14; // pixels
const ray = new Raycaster();
const pointer = new Vector2();
const point = new Vector3();
const low = new Vector3();

/** Cuts the strands under a drag between two screen points, except those hidden behind the wall. */
export function cutAlongPath(tissue, wall, camera, from, to, width, height) {
  // A fast drag jumps many pixels between events, so check points along the whole path.
  const steps = Math.max(1, Math.ceil(from.distanceTo(to) / REACH));
  wall.geometry.computeBoundingSphere(); // the shape moves, so the cached sphere is stale
  for (let s = 0; s <= steps; s++) {
    const x = from.x + (to.x - from.x) * s / steps;
    const y = from.y + (to.y - from.y) * s / steps;
    pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    ray.setFromCamera(pointer, camera);
    cutAtPointer(tissue, ray.intersectObject(wall)[0], camera, width, height);
  }
}

function cutAtPointer(tissue, hit, camera, width, height) {
  for (let i = 0; i < tissue.linkAlive.length; i++) {
    if (!tissue.linkAlive[i]) continue;
    point.fromArray(tissue.pos, 3 * tissue.linkVertex[i]);
    low.fromArray(tissue.linkAnchor, 3 * i);
    point.lerp(low, 0.5);
    // Strands behind the wall are out of reach, as they would be for a real hook.
    if (hit && point.distanceTo(camera.position) > hit.distance + 0.002) continue;
    point.project(camera);
    const dx = (point.x - pointer.x) * width / 2;
    const dy = (point.y - pointer.y) * height / 2;
    if (Math.hypot(dx, dy) < REACH) tissue.cutLink(i);
  }
}
