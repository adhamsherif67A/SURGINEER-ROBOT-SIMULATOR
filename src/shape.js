import { IcosahedronGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { shapeSphere } from './tissue.js';

/** Closed test shape: 1,442 vertices and 2,880 triangles. */
export function testShape() {
  const sphere = new IcosahedronGeometry(1, 11);
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  const geometry = mergeVertices(sphere, 1e-5);
  shapeSphere(geometry.attributes.position.array);
  return geometry;
}
