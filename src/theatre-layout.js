import { Euler, Matrix4, Vector3 } from 'three';

// Metres. x is east, z is south, the origin is the centre of the room.
// Room and table: VA design guide, room ORRB1, plan 4-128.
export const ROOM = { width: 8.18, length: 8.74, height: 3.048 };
export const TABLE = { x: -0.18, z: 0.5, length: 2.06, top: 0.617 }; // the head is at the south end
export const EYE_HEIGHT = 1.65;

// The cart stands over the patient's right shoulder (PMC10950418, PMC6791390), not at the feet as in the VA plan.
// The exact spot is ours: close enough for the camera arm, which has the shortest reach.
export const CART = { x: 0.62, z: 1.46 };

const NAVEL = new Vector3(TABLE.x, 0.93, 0.72);
// All lie on the patient's skin (tools/patient.py). The lines and the order follow PMC10950418, written for the Xi: navel, left mid-clavicular line
// (hook), right anterior axillary line (Maryland), left anterior axillary line (helper). It gives no distances, so those are ours, fitted to this slim man.
export const PORTS = {
  ECM: NAVEL.clone(),
  PSM1: NAVEL.clone().add(new Vector3(-0.08, -0.0129, 0)),
  PSM2: NAVEL.clone().add(new Vector3(0.105, -0.0293, 0)),
};
export const HELPER = NAVEL.clone().add(new Vector3(-0.112, -0.0307, 0.07)); // the bedside assistant's port

/** How far the gas raises the skin at (x, z), in metres. Must match lay() in tools/patient.py. The stored patient is already filled. */
export const lift = (x, z) => 0.04 * Math.exp(-(((x - NAVEL.x) / 0.17) ** 4) - ((z - NAVEL.z - 0.05) / 0.17) ** 4);
export const liftGLSL = `0.04 * exp(-pow(abs(position.x - (${NAVEL.x.toFixed(3)})) / 0.17, 4.0) - pow(abs(position.z - ${(NAVEL.z + 0.05).toFixed(3)}) / 0.17, 4.0)) * clamp((position.y - 0.8) / 0.11, 0.0, 1.0)`;

/** The table tilted about the line through the robot's ports. head, side: 1 is head up and right side up, -1 is the other way, 0 is level. The angles are ours. */
export const tableTilt = (head, side, to = new Matrix4()) => {
  const pivot = NAVEL.clone().setY(0.915); // between the heights of the ports
  // shortcut: the robot still docks on the untilted ports. At 4 degrees to the side they are at most 8 mm off, so a steeper tilt needs a new docking place.
  to.makeRotationFromEuler(new Euler((-10 * Math.PI * head) / 180, 0, (4 * Math.PI * side) / 180));
  return to.setPosition(pivot.clone().sub(pivot.clone().applyMatrix4(to)));
};
/** Which points of the room tilt with the table: 1 on the table and the patient, 0 around them, in between on hoses and leads. cloth hangs lower than the table's frame starts. */
export const tiltShareGLSL = (cloth) => `
  float tiltLeft = mix(mix(-0.72, -1.2, smoothstep(0.72, 0.8, position.z)), -0.56, smoothstep(1.2, 1.3, position.z));
  float tiltShare = smoothstep(tiltLeft - 0.1, tiltLeft, position.x) * (1.0 - smoothstep(0.32, 0.4, position.x)) * smoothstep(-1.12, -1.02, position.z)
    * (1.0 - smoothstep(1.48, 1.64, position.z)) * (1.0 - smoothstep(1.25, 1.4, position.y))${cloth ? '' : ' * smoothstep(0.42, 0.53, position.y)'};`;

export const ORGANS = NAVEL.clone().add(new Vector3(0.045, -0.115, 0.155)); // where the cystic duct meets the main duct. Ours, close to the atlas body
const FIELD = ORGANS.clone().add(new Vector3(0.008, 0.008, 0.004)); // the middle of the triangle
export const SCOPE_ANGLE = Math.PI / 6; // the endoscope looks 30 degrees down from its shaft (PMC10950418, PMC6397793)

/** Where the lens goes so that the angled endoscope looks at the field from a distance, in metres. */
function lensPlace(distance) {
  const way = FIELD.clone().add(new Vector3(0.004, 0.012, 0.01)).sub(NAVEL); // a little above it, so the top of the gallbladder is seen too
  const reach = way.length();
  const rise = Math.asin((distance * Math.sin(SCOPE_ANGLE)) / reach); // the shaft points this much above the field
  const side = new Vector3(0, 1, 0).cross(way).normalize();
  return NAVEL.clone().addScaledVector(way.normalize().applyAxisAngle(side, -rise), (reach * Math.sin(SCOPE_ANGLE - rise)) / Math.sin(SCOPE_ANGLE));
}

/** Places the cart, docks its arms and aims the instruments. Returns the distances left, in metres. */
export function dockCart(cart) {
  cart.root.position.set(CART.x, 0, CART.z);
  cart.root.rotation.y = Math.atan2(NAVEL.z - CART.z, CART.x - NAVEL.x) + Math.PI; // its front (local x) faces the patient
  // The instruments wait short of the organs, in view.
  const aim = { ECM: lensPlace(0.135), PSM1: FIELD.clone().add(new Vector3(-0.018, 0.032, -0.034)), PSM2: FIELD.clone().add(new Vector3(0.03, 0.022, -0.045)) };
  // The setup arms fan out from the cart so they do not cross. Each arm's own yaw joint then does the aiming.
  const front = NAVEL.clone().sub(cart.root.position).setY(0).normalize();
  const fan = { ECM: 0, PSM1: -0.55, PSM2: 0.55 };
  const bend = { ECM: 1, PSM1: 1, PSM2: -1 };
  const report = {};
  for (const [name, port] of Object.entries(PORTS)) {
    const heading = front.clone().applyAxisAngle(new Vector3(0, 1, 0), fan[name]);
    report[name] = { port: cart.dock(name, port, heading, bend[name]) };
    cart.arms[name].set('insertion', 0.1);
    report[name].tip = cart.arms[name].reach(aim[name]);
  }
  // The third instrument arm is folded away beside the cart, without an instrument.
  for (const [i, value] of [0.45, 0.9, 2.5, -2.2, 1.6].entries()) cart.setup.set(`SUJ_PSM3_J${i}`, value);
  cart.arms.PSM3.set('pitch', 0.6);
  return report;
}

// Walking.
export const START = { x: 2.07, z: -4.6 }; // just inside the double door
export const BODY = 0.24; // radius of the person walking
export const CONSOLE = [-1.75, -3.55]; // where the robot is driven
export const BEDSIDE = [TABLE.x, 0.72]; // where the hand steps are done
export const USE_REACH = 1.25; // how close to one of them you must be
