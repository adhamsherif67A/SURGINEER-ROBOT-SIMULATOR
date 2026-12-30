import { Color, MeshPhysicalMaterial } from 'three';

/** Smooth random patterns for shaders. */
export const NOISE = `
float speck(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloud(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(speck(i), speck(i + vec3(1, 0, 0)), f.x), mix(speck(i + vec3(0, 1, 0)), speck(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(speck(i + vec3(0, 0, 1)), speck(i + vec3(1, 0, 1)), f.x), mix(speck(i + vec3(0, 1, 1)), speck(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float layers(vec3 p) { return 0.55 * cloud(p) + 0.3 * cloud(2.1 * p + 7.0) + 0.15 * cloud(4.3 * p + 3.0); }
float lobule(vec3 p) { return smoothstep(0.0, 0.5, abs(2.0 * cloud(p + 0.5 * cloud(1.7 * p)) - 1.0)) * (0.75 + 0.5 * cloud(p * 0.6 + 4.0)); } // round, uneven lumps with soft valleys between them
`;

/** Fine surfaces take work. value false: tissue is drawn a quicker, slightly rougher way, and the room and robot without their fine detail. */
export const fineRelief = { value: true };

/**
 * Living tissue: wet, uneven in colour, darker in deep gaps. Colours and sizes are ours, matched by eye.
 * second, tint: the other colour and how much of it. spots: size of the colour pattern, per metre.
 * grain: height of the fine relief, metres. lumps: [height in metres, number per metre] of fat lobules.
 * waves: height of the wide, shallow unevenness, metres. vessels: how many more of them, in the same space.
 * swell: how far the lobules push the surface itself out, metres. wetness: strength of the film of fluid.
 * ragged: the surface is gone where the attribute open is low, with an uneven, singed edge.
 */
export function wet(color, second, { tint = 1, spots = 260, grain = 0.00004, waves = 0.00025, vessels = 1, lumps = [0, 1], swell = 0, roughness = 0.5, veins = 0, wetness = 0.5, ragged = false, ...rest } = {}) {
  const material = new MeshPhysicalMaterial({ color, roughness, clearcoat: wetness, clearcoatRoughness: 0.24, envMapIntensity: 0.12, ...rest });
  const other = new Color(second);
  const [high, many] = lumps;
  // Numbers go in as uniforms, so organs that only differ in numbers share one shader. Each shader takes the browser about a second to build.
  const numbers = Object.fromEntries(Object.entries({ tint, spots, grain, waves, vessels, veins, swell, high, many }).map(([name, value]) => [`u_${name}`, { value }]));
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { other: { value: other }, fineRelief }, numbers);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 rest;\nattribute float open;\nvarying vec3 vRest;\nvarying float vOpen;\n${swell ? `uniform float u_swell;\nuniform float u_many;\n${NOISE}` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = rest;\nvOpen = open;\n${swell ? `transformed += normalize(objectNormal) * u_swell * (lobule(rest * u_many) - 0.6);` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest;
varying float vOpen;
uniform vec3 other;
uniform bool fineRelief;
${Object.keys(numbers).map((name) => `uniform float ${name};`).join('\n')}
${NOISE}
float height(vec3 p, float near) {
  return u_grain * near * layers(p * u_spots * 3.0)${high ? ' + u_high * lobule(p * u_many)' : ''} + u_waves * cloud(p * 150.0);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float tone = layers(vRest * u_spots);
  ${ragged ? 'float edge = vOpen - 0.2 - 0.4 * layers(vRest * 900.0);\n  if (edge < 0.0) discard;' : ''}
  diffuseColor.rgb = mix(diffuseColor.rgb, other, u_tint * smoothstep(0.3, 0.75, tone));
  ${high ? 'diffuseColor.rgb *= mix(vec3(0.86, 0.68, 0.55), vec3(1.0), smoothstep(0.0, 0.7, lobule(vRest * u_many)));' : ''}
  ${veins ? `
  vec3 way = vRest + 0.004 * vec3(cloud(vRest * 190.0), cloud(vRest * 190.0 + 9.0), cloud(vRest * 190.0 + 21.0));
  float some = smoothstep(0.35, 0.7, cloud(vRest * 90.0 * u_vessels + 5.0)); // vessels gather in some places and fade out in others
  float big = 1.0 - smoothstep(0.0, 0.03 * some, abs(cloud(way * 95.0 * u_vessels + 11.0) - 0.5));
  float small = 1.0 - smoothstep(0.0, 0.05 * some, abs(cloud(way * 330.0 * u_vessels + 3.0) - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.015, 0.02), u_veins * some * max(big, 0.55 * small));` : ''}
  diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(0.05, 0.75, vOpen));
  ${ragged ? 'diffuseColor.rgb *= mix(vec3(0.42, 0.27, 0.2), vec3(1.0), smoothstep(0.0, 0.14, edge));' : ''}
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor *= mix(0.65, 1.3, cloud(vRest * 210.0 + 17.0)); // wetter and drier places`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 [2] step = vec3[2](dFdx(vRest), dFdy(vRest));
  float near = 1.0 - smoothstep(0.25, 0.9, u_spots * 3.0 * max(length(step[0]), length(step[1]))); // far away the relief is finer than a pixel
  float here = height(vRest, near);
  vec2 rise = vec2(dFdx(here), dFdy(here));
  if (fineRelief) rise = vec2(height(vRest + step[0], near), height(vRest + step[1], near)) - here;
  vec2 most = 1.2 * vec2(length(step[0]), length(step[1])); // no steeper than this, or edges get black specks
  rise = clamp(rise, -most, most);
  vec3 sx = -dFdx(vViewPosition);
  vec3 sy = -dFdy(vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (rise.x * r1 + rise.y * r2));
}`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize(mix(nonPerturbedNormal, normal, 0.7)); // the film of fluid follows the relief')
      .replace('#include <opaque_fragment>', `{
  float facing = saturate(dot(normal, normalize(vViewPosition))); // light that comes back out at the edges is redder
  outgoingLight = mix(outgoingLight * vec3(1.2, 0.62, 0.55), outgoingLight, smoothstep(0.0, 0.7, facing));
}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `wet ${[high, swell, veins, ragged].map(Boolean)}`;
  return material;
}
