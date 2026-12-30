/**
 * Builds the shaders for what a camera will draw, before it draws. The browser does this beside the page, so nothing freezes.
 * Without it, the first picture of the organs stopped the page for 8 seconds. target: where the picture goes, or null for the page. A shader fits only one kind of target.
 */
export function warm(renderer, scene, camera, target = null) {
  const seen = { traverse: (visit) => scene.traverse((o) => { if (o.layers.test(camera.layers)) visit(o); }), traverseVisible() {} };
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const ready = renderer.compileAsync(seen, camera, scene);
  renderer.setRenderTarget(before);
  return ready;
}
