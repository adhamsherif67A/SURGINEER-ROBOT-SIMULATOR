/** Pushes a circle at (x, z) out of the turned rectangles [x, z, half width, half depth, turn]. */
export function pushOut(x, z, radius, solids) {
  for (let pass = 0; pass < 3; pass++) { // a corner between two objects needs more than one push
    for (const [cx, cz, hw, hd, turn] of solids) {
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const dx = x - cx;
      const dz = z - cz;
      // Into the rectangle's own frame (three.js turns about y: x' = x cos + z sin).
      const u = dx * cos - dz * sin;
      const v = dx * sin + dz * cos;
      const nearU = Math.min(hw, Math.max(-hw, u));
      const nearV = Math.min(hd, Math.max(-hd, v));
      let pu = u - nearU;
      let pv = v - nearV;
      const gap = Math.hypot(pu, pv);
      if (gap >= radius) continue;
      if (gap > 1e-9) {
        pu *= radius / gap;
        pv *= radius / gap;
        pu += nearU;
        pv += nearV;
      } else if (hw - Math.abs(u) < hd - Math.abs(v)) { // inside: leave by the nearest side
        pu = Math.sign(u || 1) * (hw + radius);
        pv = v;
      } else {
        pu = u;
        pv = Math.sign(v || 1) * (hd + radius);
      }
      x = cx + pu * cos + pv * sin;
      z = cz - pu * sin + pv * cos;
    }
  }
  return [x, z];
}

/** Walks from (x, z) by (dx, dz), in short steps so a slow frame cannot jump through a wall. */
export function walk(x, z, dx, dz, radius, solids) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius / 2)));
  for (let i = 0; i < steps; i++) [x, z] = pushOut(x + dx / steps, z + dz / steps, radius, solids);
  return [x, z];
}
