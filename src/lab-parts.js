// The parts of the lab robots, for the names on their briefings. The names and texts are ours. Ranges and speeds are read from lab-robots.json.
// links: what the part is made of. joints: what moves when it is chosen.

const DRIVERS = ['left_driver_joint', 'right_driver_joint', 'left_spring_link_joint', 'right_spring_link_joint', 'left_follower', 'right_follower_joint'];

export const LAB_PARTS = {
  wire: [
    { id: 'base', name: 'Base', links: ['link0'], text: 'Stands on the bench and stays still. Every joint after it carries all that follows.' },
    ...[
      ['Shoulder turn', 'Turns the whole arm to the left and right.'],
      ['Shoulder bend', 'Leans the arm forwards and back.'],
      ['Upper arm turn', 'Turns the upper arm about its own length, so the elbow swings out to the side. This is the extra joint: the hand can stay still while the elbow moves.'],
      ['Elbow', 'Folds and stretches the arm.'],
      ['Forearm turn', 'Turns the forearm about its own length.'],
      ['Wrist bend', 'Tips the hand up and down.'],
      ['Hand turn', 'Turns the hand about its own axis.'],
    ].map(([name, text], i) => ({ id: `j${i + 1}`, name, links: [`link${i + 1}`], joints: [`joint${i + 1}`], number: i + 1, text })),
    { id: 'hand', name: 'Hand and ring', links: ['hand'], text: 'Two fingers hold the handle of the ring. They stay closed during this task.' },
  ],
  chips: [
    { id: 'foot', name: 'Foot', links: ['base'], text: 'Stands on the bench and stays still. Every joint after it carries all that follows.' },
    ...[
      ['Base', 'shoulder', 'shoulder_pan', 'Turns the whole arm to the left and right.'],
      ['Shoulder', 'upper_arm', 'shoulder_lift', 'Raises and lowers the upper arm.'],
      ['Elbow', 'forearm', 'elbow', 'Folds and stretches the arm.'],
      ['Wrist 1', 'wrist_1', 'wrist_1', 'Bends in the same plane as the shoulder and the elbow. Together these three keep the gripper upright.'],
      ['Wrist 2', 'wrist_2', 'wrist_2', 'Swings the end of the arm to the side.'],
      ['Wrist 3', 'wrist_3', 'wrist_3', 'Turns the gripper about its own axis. This lines a chip up with its pads.'],
    ].map(([name, link, joint, text], i) => ({ id: joint, name, links: [link], joints: [joint], number: i + 1, text })),
    { id: 'gripper', name: 'Gripper', links: ['gripper'], joints: DRIVERS, text: 'Two fingers that close together. A linkage keeps their pads parallel, so they hold a chip by its two ends without pins.' },
  ],
  gears: [
    { id: 'body', name: 'Body', side: 'right', links: ['yumi_base_link'], text: 'Stands on the bench and carries both arms. It stays still.' },
    { id: 'other', name: 'Second arm', side: 'right', links: ['yumi_link_1_l'], joints: ['yumi_joint_3_l'], text: 'A mirror image of the first arm, with the same seven joints. One arm holds the holder still while the other sets a wheel.' },
    ...[
      ['Shoulder turn', 'Turns the whole arm about its mounting on the body.'],
      ['Shoulder bend', 'Raises and lowers the upper arm.'],
      ['Upper arm turn', 'Turns the upper arm about its own length, so the elbow swings out to the side. This is the extra joint: the hand can stay still while the elbow moves.'],
      ['Elbow', 'Folds and stretches the arm.'],
      ['Forearm turn', 'Turns the forearm about its own length.'],
      ['Wrist bend', 'Tips the hand up and down.'],
      ['Hand turn', 'Turns the hand about its own axis. This fits teeth between teeth.'],
    ].map(([name, text], i) => ({ id: `j${i + 1}`, name, side: 'left', links: [`yumi_link_${i + 1}_r`], joints: [`yumi_joint_${[1, 2, 7, 3, 4, 5, 6][i]}_r`], number: i + 1, text })),
    { id: 'fingers', name: 'Hand', side: 'left', links: ['gripper_r_base'], joints: ['gripper_r_joint'], text: 'Two fingers that close together to hold a wheel by its hub.' },
  ],
};
