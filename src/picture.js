import {
  Color, DepthTexture, HalfFloatType, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget,
} from 'three';

const SPACE = `
uniform sampler2D depth;
uniform vec2 range; // near and far of the camera
uniform vec2 slope; // half the width and height of the view, one metre away
varying vec2 vUv;
float distanceAt(vec2 uv) { float d = texture2D(depth, uv).x; return range.x * range.y / (range.y - d * (range.y - range.x)); }
vec3 place(vec2 uv) { float d = distanceAt(uv); return vec3((2.0 * uv - 1.0) * slope * d, -d); }
`;
const vertexShader = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * How each view is finished. Ours, matched by eye. reach: size of a gap that turns dark, metres. dark: how dark. tint: how fast red, green and blue fade there.
 * soft: 1 blurs the background, which starts at 1.3 times focus, metres. edge: brightness of the corners. glow: how much bright things shine around them.
 */
export const LOOKS = {
  endoscope: { reach: 0.009, dark: 1.9, tint: new Color(0.85, 1.2, 1.2), soft: 1, focus: 0.1, edge: 0.4, glow: 0.02 }, // shadows in living tissue are red
  room: { reach: 0.24, dark: 1.9, tint: new Color(1, 1, 1), soft: 0, focus: 1, edge: 0.72, glow: 0.02 },
  bench: { reach: 0.03, dark: 1.8, tint: new Color(1, 1, 1), soft: 0.8, focus: 0.7, edge: 0.6, glow: 0.03 }, // focus follows the camera
  robot: { reach: 0.06, dark: 2, tint: new Color(1, 1, 1), soft: 0, focus: 1, edge: 0.85, glow: 0.02 },
};

/** Finishes a picture: soft shadows in the gaps, glow around bright things, a soft background and darker edges. */
export class Picture {
  constructor() {
    this.whole = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
    this.gaps = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.bright = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    const shared = { depth: { value: this.whole.depthTexture }, range: { value: new Vector2() }, slope: { value: new Vector2() }, pixel: { value: new Vector2() } };
    for (const [name, value] of Object.entries(LOOKS.room)) shared[name] = { value };
    this.shared = shared;
    // How much of the space around each point is filled: dark where things nearly touch.
    this.findGaps = new ShaderMaterial({
      uniforms: shared,
      vertexShader,
      fragmentShader: `${SPACE}
uniform vec2 pixel;
uniform float reach;
uniform float dark;
void main() {
  vec2 at = vUv + 0.5 * pixel; // the middle of a pixel. Half-size points lie between two, and rounding to either side drew stripes
  vec3 p = place(at);
  vec3 r = place(at + vec2(pixel.x, 0.0)) - p; vec3 l = p - place(at - vec2(pixel.x, 0.0));
  vec3 u = place(at + vec2(0.0, pixel.y)) - p; vec3 d = p - place(at - vec2(0.0, pixel.y));
  vec3 normal = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float filled = 0.0;
  for (int i = 0; i < 16; i++) {
    float share = (float(i) + 0.5) / 16.0;
    float angle = turn + 2.39996 * float(i);
    vec3 way = place(at + sqrt(share) * vec2(cos(angle), sin(angle)) * reach / (-p.z * slope * 2.0)) - p;
    float far = length(way);
    filled += max(0.0, dot(way, normal) / (far + 1e-6) - 0.15) * max(0.0, 1.0 - far * far / (4.0 * reach * reach));
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - dark * filled / 16.0, 0.0, 1.0)), 1.0);
}`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.findBright = new ShaderMaterial({
      uniforms: { picture: { value: this.whole.texture }, pixel: shared.pixel },
      vertexShader,
      fragmentShader: `uniform sampler2D picture;
uniform vec2 pixel;
varying vec2 vUv;
void main() {
  vec3 sum = vec3(0.0);
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) {
    vec3 c = min(texture2D(picture, vUv + (vec2(x, y) * 2.0 - 1.0) * pixel).rgb, vec3(12.0));
    sum += c * smoothstep(0.9, 2.2, max(c.r, max(c.g, c.b)));
  }
  gl_FragColor = vec4(sum / 4.0, 1.0);
}`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.finish = new ShaderMaterial({
      uniforms: { ...shared, picture: { value: this.whole.texture }, gaps: { value: this.gaps.texture }, bright: { value: this.bright.texture } },
      vertexShader,
      fragmentShader: `${SPACE}
uniform sampler2D picture;
uniform sampler2D gaps;
uniform sampler2D bright;
uniform float reach;
uniform vec3 tint;
uniform float soft;
uniform float edge;
uniform float glow;
uniform vec2 pixel;
uniform float focus;
float blur(float d) { return clamp((d - 1.3 * focus) / focus, 0.0, 1.0); }
void main() {
  float here = distanceAt(vUv);
  float open = 0.0; float sum = 0.0;
  for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) { // evens out the grain of the gaps, but not across edges
    vec2 at = vUv + (vec2(x, y) - 1.5) * 2.0 * pixel;
    float w = exp(-abs(distanceAt(at) - here) * 8.0 / reach) + 1e-4;
    open += w * texture2D(gaps, at).x; sum += w;
  }
  open /= sum;
  vec4 color = texture2D(picture, vUv);
  float far = soft * blur(here);
  if (far > 0.02) {
    float all = 1.0;
    for (int i = 0; i < 20; i++) {
      float angle = 2.39996 * float(i);
      vec2 at = vUv + sqrt((float(i) + 0.5) / 20.0) * vec2(cos(angle), sin(angle)) * far * vec2(0.0045 * slope.y / slope.x, 0.0045);
      float w = blur(distanceAt(at)); // sharp things in front do not smear into the background
      color.rgb += w * min(texture2D(picture, at).rgb, vec3(6.0)); all += w;
    }
    color.rgb /= all;
  }
  color.rgb *= pow(vec3(open), tint);
  vec3 shine = vec3(0.0);
  for (int level = 1; level < 6; level++) for (int i = 0; i < 6; i++) { // wide and narrow glow together, smoothed between the coarse steps
    float angle = 1.0472 * float(i) + float(level);
    shine += textureLod(bright, vUv + vec2(cos(angle), sin(angle)) * pixel * 3.0 * exp2(float(level)), float(level)).rgb / 6.0;
  }
  color.rgb += glow * shine;
  vec2 off = (vUv - 0.5) * vec2(slope.x / slope.y, 1.0);
  color.rgb *= mix(1.0, edge, smoothstep(0.35, 1.05, length(off)));
  gl_FragColor = vec4(color.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      depthTest: false,
      depthWrite: false,
    });
    this.sheet = new Mesh(new PlaneGeometry(2, 2), this.finish);
    this.sheet.frustumCulled = false;
    this.flat = new OrthographicCamera();
    this.size = new Vector2();
  }

  /** render: draws the scene with the camera into the target that is set. look: the name of one of LOOKS. */
  draw(renderer, camera, render, look) {
    const { size, shared, sheet } = this;
    renderer.getDrawingBufferSize(size);
    if (this.whole.width !== size.x || this.whole.height !== size.y) {
      this.whole.setSize(size.x, size.y);
      this.gaps.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      this.bright.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4));
    }
    for (const [name, value] of Object.entries(LOOKS[look])) shared[name].value = value;
    shared.pixel.value.set(1 / size.x, 1 / size.y);
    shared.range.value.set(camera.near, camera.far);
    shared.slope.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    renderer.setRenderTarget(this.whole);
    render();
    sheet.material = this.findGaps;
    renderer.setRenderTarget(this.gaps);
    renderer.render(sheet, this.flat);
    sheet.material = this.findBright;
    renderer.setRenderTarget(this.bright);
    renderer.render(sheet, this.flat);
    sheet.material = this.finish;
    renderer.setRenderTarget(null);
    renderer.render(sheet, this.flat);
  }
}
