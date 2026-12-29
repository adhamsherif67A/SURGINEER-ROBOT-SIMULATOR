import { MathUtils } from 'three';

const smooth = (t) => MathUtils.smoothstep(t, 0, 1);
const LIFT = 0.15; // metres. The camera arm has less room above it and takes what it has

/** Moves the three docked arms between folded away (0) and docked (1), and hides instruments that are not in yet. Our own movement, not a source value. */
export class Docking {
  /** cart: already docked. cables: from dressCart, two for the endoscope and one for each instrument. */
  constructor(cart, cables) {
    this.cart = cart;
    this.cables = { ECM: cables.slice(0, 2), PSM1: [cables[2]], PSM2: [cables[3]] };
    this.goal = {};
    for (const name of ['ECM', 'PSM1', 'PSM2']) {
      const arm = cart.arms[name];
      this.goal[name] = {
        setup: [0, 1, 2, 3].map((i) => cart.setup.get(`SUJ_${name}_J${i}`)),
        ...Object.fromEntries(['yaw', 'pitch', 'insertion'].map((j) => [j, arm.get(j)])),
      };
    }
  }

  place(share) {
    for (const [name, goal] of Object.entries(this.goal)) {
      const arm = this.cart.arms[name];
      const away = 1 - smooth(share / 0.65); // first over the patient, then down on the port
      const up = 1 - smooth((share - 0.55) / 0.45);
      const fold = Math.sign(goal.setup[2]) * (2.7 - Math.abs(goal.setup[2])) * away; // folding the elbow draws the arm back to the cart
      const [height, shoulder, elbow, wrist] = goal.setup;
      [height + LIFT * up, shoulder - fold / 2, elbow + fold, wrist - fold / 2].forEach((v, i) => this.cart.setup.set(`SUJ_${name}_J${i}`, v));
      arm.set('yaw', goal.yaw * (1 - away));
      arm.set('pitch', MathUtils.lerp(goal.pitch, -1, up));
    }
  }

  /** share: how far an instrument is in, from 0 to 1, or null when it is not on the arm. */
  insert(name, share) {
    const arm = this.cart.arms[name];
    const prefix = name === 'ECM' ? 'ECM_endoscope_link' : null;
    const parts = prefix ? [arm.links[prefix]] : [arm.links.PSM1_housing_link, arm.links.PSM1_roll_link];
    for (const part of parts) part.visible = share !== null;
    for (const cable of this.cables[name]) cable.mesh.visible = share !== null;
    arm.set('insertion', this.goal[name].insertion * smooth(share ?? 0));
  }
}
