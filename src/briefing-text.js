// What the briefing screen says. Each text has a medical and an engineering reading.
import specs from './robot-joints.json' with { type: 'json' };

const range = (name) => {
  const { limit: [low, high], type } = specs.maryland.find((j) => j.name === name);
  const show = (v) => (type === 'prismatic' ? Math.round(v * 1000) : Math.round((v * 180) / Math.PI));
  return `${show(low)} to ${show(high)}${type === 'prismatic' ? ' mm' : '°'}`;
};

export const INTRO = {
  medical: 'The gallbladder is freed through small openings in the abdomen. You steer the instruments through the robot; it never moves on its own. This case ends at the critical view of safety, before anything is clipped or cut.',
  engineering: 'You drive jointed arms that each pass through one fixed point in the abdominal wall. The joints and their limits come from the published model of the da Vinci Research Kit, Si version.',
};

/** Joint values of the arm on the picture, in radians and metres. */
export const REST = { insertion: 0.14, pitch: -0.1, jaw: 0.5, wrist_pitch: 0.2 };

/**
 * The arm, part by part. links: which links of the arm carry its shapes. moves: joint and swing shown when the part is chosen.
 * close: the part is small, so the view moves in.
 */
export const PARTS = [
  { id: 'setup', name: 'Setup arm', links: ['SUJ_PSM1_L1', 'SUJ_PSM1_L2', 'SUJ_PSM1_L3'], moves: {},
    medical: 'Holds the arm above the patient. The team sets it once, before the operation, and nobody drives it afterwards.',
    engineering: 'A passive chain that places the base frame. It is locked during the operation, so it adds no motion.' },
  { id: 'base', name: 'Base', links: ['PSM1_base_link'], moves: {},
    medical: 'The fixed part that all other movement starts from. It stays still.',
    engineering: 'The fixed frame. Every joint position is measured from here.' },
  { id: 'yaw', name: 'Yaw', links: ['PSM1_yaw_link'], moves: { yaw: 0.45 },
    medical: 'Swings the instrument from side to side.',
    engineering: `Turns the arm about an axis through the entry point. Range: ${range('yaw')}.` },
  { id: 'pitch', name: 'Pitch', links: ['PSM1_pitch_link', 'PSM1_pitch_2_link', 'PSM1_pitch_3_link'], moves: { pitch: 0.35 },
    medical: 'Tilts the instrument forwards and backwards.',
    engineering: `A parallelogram of linked bars. It tilts the shaft about the entry point without a joint there. Range: ${range('pitch')}.` },
  { id: 'insertion', name: 'Insertion', links: ['PSM1_insertion_1_link', 'PSM1_insertion_2_link'], moves: { insertion: 0.07 },
    medical: 'Slides the instrument in and out. This decides how deep the tip is inside the patient.',
    engineering: `Moves along the shaft, in two stages that share the travel. Range: ${range('insertion')}.` },
  { id: 'entry', name: 'Entry point', links: [], moves: { yaw: 0.35, pitch: 0.25 },
    medical: 'The shaft turns about this one point in the skin. It cannot slide sideways here, because that would tear the tissue.',
    engineering: 'The remote centre of motion. Yaw and pitch turn about it, and insertion and roll run through it, so it stays still.' },
  { id: 'roll', name: 'Roll', links: ['PSM1_roll_link'], moves: { roll: 1.2 }, close: true,
    medical: 'Spins the long shaft, so the jaws turn without moving away.',
    engineering: `Turns the shaft about its own length. Range: ${range('roll')}.` },
  { id: 'wrist', name: 'Wrist', links: ['PSM1_wrist_pitch_link', 'PSM1_wrist_yaw_link'], moves: { wrist_pitch: 0.7, wrist_yaw: 0.6 }, close: true,
    medical: 'Two small joints that bend the tip up, down and sideways inside the patient.',
    engineering: `Two joints at the end of the shaft. Pitch: ${range('wrist_pitch')}. Yaw: ${range('wrist_yaw')}.` },
  { id: 'jaws', name: 'Jaws', links: ['PSM1_jaw_1_link', 'PSM1_jaw_2_link'], moves: { jaw: 0.35 }, close: true,
    medical: 'The working end. It opens to spread tissue and closes to hold it.',
    engineering: `One command opens both sides equally. Range: ${range('jaw')}.` },
];

export const INSTRUMENTS = [
  { name: 'Maryland bipolar forceps', medical: 'Left hand. Grips, spreads and separates tissue.', engineering: 'Left arm, PSM2. Roll, two wrist joints and jaws.' },
  { name: 'Hook cautery', medical: 'Right hand. Lifts and divides thin tissue with electric current.', engineering: 'Right arm, PSM1. Roll and two wrist joints, no jaws.' },
  { name: 'Endoscope', medical: 'The camera and its light. It goes in at the navel.', engineering: 'Its own arm, ECM. Yaw, pitch, insertion and roll, no wrist.' },
  { name: 'Clip applier', medical: 'Closes the duct and the artery with clips. Used in a later version.', engineering: 'Shares the arm joints of the other instruments. Used in a later version.' },
];
