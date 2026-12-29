import { Vector3 } from 'three';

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

const FIELD = NAVEL.clone().add(new Vector3(0.06, -0.1, 0.14)); // where the instruments meet, on the patient's upper right

/** Places the cart, docks its arms and aims the instruments. Returns the distances left, in metres. */
export function dockCart(cart) {
  cart.root.position.set(CART.x, 0, CART.z);
  cart.root.rotation.y = Math.atan2(NAVEL.z - CART.z, CART.x - NAVEL.x) + Math.PI; // its front (local x) faces the patient
  // The endoscope stops short of the field, on the straight line from its port to it, so it looks at the tips.
  const aim = { ECM: [-0.037, 0.062, -0.087], PSM1: [-0.02, 0, 0], PSM2: [0.02, 0, 0] };
  // The setup arms fan out from the cart so they do not cross. Each arm's own yaw joint then does the aiming.
  const front = NAVEL.clone().sub(cart.root.position).setY(0).normalize();
  const fan = { ECM: 0, PSM1: -0.55, PSM2: 0.55 };
  const bend = { ECM: 1, PSM1: 1, PSM2: -1 };
  const report = {};
  for (const [name, port] of Object.entries(PORTS)) {
    const target = FIELD.clone().add(new Vector3(...aim[name]));
    const heading = front.clone().applyAxisAngle(new Vector3(0, 1, 0), fan[name]);
    report[name] = { port: cart.dock(name, port, heading, bend[name]) };
    cart.arms[name].set('insertion', 0.1);
    report[name].tip = cart.arms[name].reach(target);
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
