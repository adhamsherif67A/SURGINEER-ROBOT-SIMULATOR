// The dark studio behind every briefing: a robot, its light, a camera that fits it beside the text, and the tabs of the page.
import { Box3, CanvasTexture, CircleGeometry, DirectionalLight, HemisphereLight, MathUtils, Matrix4, Mesh, PerspectiveCamera, SRGBColorSpace, Scene, ShadowMaterial, Vector3 } from 'three';

const $ = (id) => document.getElementById(id);
export const still = matchMedia('(prefers-reduced-motion: reduce)');
const UP = new Vector3(0, 1, 0);

/** The tabs of #intro. change(name) runs at every choice. Escape goes back to the overview. Returns a function that opens a tab. */
export function tabs(change) {
  const buttons = document.querySelectorAll('#intro [aria-controls]');
  const open = (name) => {
    for (const b of buttons) {
      b.setAttribute('aria-expanded', b.value === name);
      $(b.getAttribute('aria-controls')).hidden = b.value !== name;
    }
    $('text').scrollTop = 0;
    change(name);
  };
  for (const b of buttons) b.onclick = () => open(b.value);
  $('intro').onkeydown = (e) => { if (e.key === 'Escape') open('overview'); };
  return open;
}

/** A dark wall with soft coloured light behind the robot. */
function backdrop() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 640 });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#1c1f2b';
  pen.fillRect(0, 0, 1024, 640);
  for (const [x, y, size, colour] of [[220, 470, 430, '#3a7f88'], [700, 230, 520, '#6b70a8'], [600, 640, 330, '#80587f']]) { // the light of the menu page, greyer because the picture strengthens colours
    const light = pen.createRadialGradient(x, y, 0, x, y, size);
    light.addColorStop(0, `${colour}90`);
    light.addColorStop(1, `${colour}00`);
    pen.fillStyle = light;
    pen.fillRect(0, 0, 1024, 640);
  }
  const picture = pen.getImageData(0, 0, 1024, 640);
  for (let i = 0; i < picture.data.length; i += 4) { // a little noise, or the dark steps show as rings
    const noise = Math.random() * 3 - 1.5;
    for (let c = 0; c < 3; c++) picture.data[i + c] += noise;
  }
  pen.putImageData(picture, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class Studio {
  /** root: the robot in its pose. from: the direction it is seen from. stands: on a floor, or it hangs. */
  constructor(environment, root, from, stands = false) {
    this.from = from.normalize();
    this.scene = new Scene();
    this.scene.background = backdrop();
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.5;
    this.scene.add(root);
    this.scene.updateMatrixWorld(true);
    this.camera = new PerspectiveCamera(28, 1, 0.02, 20);

    // How much room the robot takes, seen from there.
    const turn = new Matrix4().lookAt(this.from, new Vector3(), UP);
    const back = turn.clone().invert();
    const seen = new Box3();
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      seen.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld.clone().premultiply(back)));
    });
    this.size = seen.getSize(new Vector3());
    this.middle = seen.getCenter(new Vector3()).applyMatrix4(turn);
    this.target = this.middle.clone();

    const key = new DirectionalLight('#fff3e2', 3.2);
    key.position.set(1.4, 2.4, 2.2); // from the right, above and in front
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 8 });
    key.shadow.normalBias = 0.004;
    key.shadow.radius = 4;
    const rim = new DirectionalLight('#dbe8f5', 3);
    rim.position.set(-2.2, 1.6, -2); // behind, on the left: it draws the outline
    for (const light of [key, rim]) {
      light.position.applyMatrix4(turn).add(this.middle);
      light.target.position.copy(this.middle);
      this.scene.add(light, light.target);
    }
    this.scene.add(new HemisphereLight('#c9d6e6', '#10141a', 0.3));
    if (stands) {
      const floor = new Mesh(new CircleGeometry(2, 48).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.45 }));
      floor.receiveShadow = true;
      this.scene.add(floor);
    }
  }

  /** The free part of the window, beside or above the text. */
  static area() {
    const { top } = $('intro').getBoundingClientRect();
    if (top > 40) return { x: 0, y: 0, w: innerWidth, h: top };
    const x = $('words').getBoundingClientRect().right;
    const y = document.querySelector('#intro header').getBoundingClientRect().bottom;
    return { x, y, w: innerWidth - x, h: document.querySelector('#intro footer').getBoundingClientRect().top - y };
  }

  /** Points the camera. side: pixels to keep free on both sides. close: a place to go near to, or null. hold: no slow drift round the robot. Returns the free area. */
  aim(now, dt, { side = 0, close = null, hold = false } = {}) {
    const area = Studio.area();
    const { camera } = this;
    const [w, h] = close ? [0.09, 0.09] : [this.size.x * 1.06, this.size.y * 1.06];
    const reach = (Math.max(h / area.h, w / Math.max(80, area.w - 2 * side)) * innerHeight) / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    const quick = still.matches || !this.distance ? 1e3 : 5;
    this.distance = MathUtils.damp(this.distance ?? reach, reach, quick, dt || 1);
    for (const axis of ['x', 'y', 'z']) this.target[axis] = MathUtils.damp(this.target[axis], (close ?? this.middle)[axis], quick, dt || 1);
    this.turn = MathUtils.damp(this.turn ?? 0, hold || still.matches ? 0 : 0.16 * Math.sin(now / 7000), 2, dt);
    camera.position.copy(this.from).applyAxisAngle(UP, this.turn).multiplyScalar(this.distance).add(this.target);
    camera.lookAt(this.target);
    camera.aspect = innerWidth / innerHeight;
    camera.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - area.x - area.w / 2, innerHeight / 2 - area.y - area.h / 2, innerWidth, innerHeight); // the middle of the picture goes to the middle of the free area
    camera.updateMatrixWorld();
    return area;
  }
}
