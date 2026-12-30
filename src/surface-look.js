// Fine detail for the room and the robot, worked out from the place on the surface. No pictures are loaded. Sizes and strengths are ours, matched by eye.
import { NOISE, fineRelief } from './tissue-look.js';

// Each recipe may set: up, the relief in metres; rough, times the roughness; tint, times the colour; fuzz, light caught by loose fibres.
// What is finer than a pixel is not worked out at all.
const RECIPES = {
  floor: `
    float worn = layers(p * 1.7);
    tint = vec3(0.9 + 0.2 * layers(p * vec3(0.8, 1.0, 0.8) + 3.0));
    rough = mix(0.8, 1.5, worn); // polish and wear
    float weld = abs(mod(p.x + 0.4, 2.0) - 1.0); // the vinyl comes in sheets 2 m wide
    tint *= 1.0 - 0.3 * (1.0 - smoothstep(0.002, 0.002 + max(0.002, fwidth(p.x)), weld)) * clear(p.x * 120.0);`,
  wall: `
    tint = vec3(0.95 + 0.1 * layers(p * 0.9));
    rough = mix(0.85, 1.2, layers(p * 3.0));
    float seen = clear(p.x * 420.0 + p.y * 420.0 + p.z * 420.0);
    if (seen > 0.0) up = 0.00006 * cloud(p * 420.0) * seen;`,
  cloth: `
    vec3 bend = p + 0.05 * vec3(cloud(p * 7.0), cloud(p * 7.0 + 5.0), cloud(p * 7.0 + 9.0));
    float fold = abs(2.0 * cloud(bend * vec3(13.0, 8.0, 13.0)) - 1.0);
    float seen = clear(p.x * 900.0 + p.z * 700.0);
    float fibre = seen > 0.0 ? layers(p * vec3(900.0, 900.0, 400.0)) : 0.0;
    up = 0.0016 * smoothstep(0.0, 0.9, fold) + 0.00012 * fibre * seen;
    tint = vec3(0.92 + 0.08 * smoothstep(0.0, 0.8, fold) + 0.16 * (fibre - 0.5) * seen);
    fuzz = 0.5;`,
  steel: `
    float run = p.y + p.z;
    float seen = clear(run * 1300.0);
    float streak = seen > 0.0 ? layers(vec3(p.x * 30.0, run * 1300.0, 3.0)) - 0.5 : 0.0; // brushed in one direction
    rough = mix(0.92, 1.15, layers(p * 11.0)) + 0.5 * streak * seen;
    tint = vec3(1.0 + 0.16 * streak * seen);
    up = 0.000012 * streak * seen;`,
  skin: `
    float seen = clear((p.x + p.y + p.z) * 1300.0);
    up = (seen > 0.0 ? 0.00012 * cloud(p * 1300.0) * seen : 0.0) + 0.0002 * layers(p * 240.0);
    tint = mix(vec3(1.0), vec3(1.05, 0.93, 0.9), smoothstep(0.35, 0.75, layers(p * 34.0)));
    rough = mix(0.85, 1.25, cloud(p * 60.0));`,
  plastic: `
    float seen = clear((p.x + p.y + p.z) * 1100.0);
    if (seen > 0.0) up = 0.00004 * cloud(p * 1100.0) * seen;
    float smear = layers(p * vec3(9.0, 14.0, 9.0));
    rough = mix(0.75, 1.4, smear);
    tint = vec3(0.955 + 0.07 * layers(p * 5.0 + 2.0));`,
  robot: `
    float seen = clear((p.x + p.y + p.z) * 1100.0);
    float smear = layers(p * vec3(16.0, 22.0, 16.0));
    float mark = smoothstep(0.5, 0.75, cloud(p * 13.0));
    if (mark > 0.0) mark *= smoothstep(0.86, 0.95, cloud(vec3(p.x * 60.0, p.y * 420.0, p.z * 60.0) + 4.0)); // short scuffs, gathered in some places
    if (seen > 0.0) up = 0.00005 * cloud(p * 1100.0) * seen;
    rough = mix(0.7, 1.45, smear) + 0.5 * mark;
    tint = vec3(0.94 + 0.09 * layers(p * 9.0)) * (1.0 - 0.16 * mark);`,
};

const KIND = {
  floor: 'floor', wall: 'wall', wallLow: 'wall', drape: 'cloth', drapeLight: 'cloth', capCloth: 'cloth', steel: 'steel', darkSteel: 'steel', patientSkin: 'skin',
  white: 'plastic', cream: 'plastic', greyPlastic: 'plastic', darkPlastic: 'plastic', door: 'plastic', robotSlate: 'robot', robotCover: 'robot', plastic: 'robot', metal: 'steel',
};

/** The kind of detail a material gets from its name, or undefined. */
export const kindOf = (name) => KIND[name];

/** Adds the detail to a shader. place: the name of the varying with the place on the surface, in metres. */
export function addDetail(shader, kind, place) {
  shader.uniforms.fineRelief = fineRelief; // a slow computer goes without
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
${NOISE}
float clear(float cells) { return 1.0 - smoothstep(0.2, 0.7, fwidth(cells)); } // 0 where the pattern is finer than a pixel
uniform bool fineRelief;
float up; float fuzz; float rough;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
up = 0.0; fuzz = 0.0; rough = 1.0;
if (fineRelief) {
  vec3 p = ${place};
  vec3 tint = vec3(1.0);
  ${RECIPES[kind]}
  diffuseColor.rgb *= tint;
}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * rough, 0.05, 1.0);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (fineRelief) {
  vec3 sx = -dFdx(vViewPosition);
  vec3 sy = -dFdy(vViewPosition);
  vec2 most = 0.7 * vec2(length(sx), length(sy));
  vec2 rise = clamp(vec2(dFdx(up), dFdy(up)), -most, most);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  if (abs(det) > 1e-14) normal = normalize(abs(det) * normal - sign(det) * (rise.x * r1 + rise.y * r2));
}`)
    .replace('#include <opaque_fragment>', `if (fuzz > 0.0) outgoingLight += fuzz * diffuseColor.rgb * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * dot(reflectedLight.indirectDiffuse + reflectedLight.directDiffuse, vec3(2.0));
#include <opaque_fragment>`);
}
