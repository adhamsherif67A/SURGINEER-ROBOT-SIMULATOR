# Sources and licences

Checked 2026-12-29 and 2026-12-30. No surgeon has reviewed this project. Checking sources is not clinical validation.

## Robot

| What | Source | Licence | Status |
|---|---|---|---|
| Si joint chain, limits, remote centre | [`PSM_Si_physical.json`](https://github.com/jhu-dvrk/sawIntuitiveResearchKit/blob/main/share/kinematic/PSM_Si_physical.json), [`PSM_Si.json`](https://github.com/jhu-dvrk/sawIntuitiveResearchKit/blob/main/share/kinematic/PSM_Si.json) | MIT | Usable. The source calls its joint limits "a bit approximative" |
| Si arm and setup arm meshes | [`dvrk_model`](https://github.com/jhu-dvrk/dvrk_model) | MIT | Usable, but the README says "Surface contours are estimates" |
| Maryland bipolar 420172, cautery hook 420183, Cadiere 420049, medium-large clip applier 420327 | `dvrk_model`, `sawIntuitiveResearchKit/share/tool` | MIT, with a disclaimer that some instrument models derive from Intuitive's models | Tip meshes exist for all four |
| Si endoscope, 0 and 30 degrees | `dvrk_model` `endoscopes.yaml` | MIT | One body mesh serves both angles |

Files in this repository made from `dvrk_model`, commit `85543781b1420c6e2618087c6cec9ac50ae75e49`:
- `src/robot-joints.json`: joint origins, axes and limits, expanded from its robot description without changes.
- `public/robot.glb`: its meshes, converted, for the cart, all four arms, two instruments and the endoscope. The endoscope's colours are our choice. The instrument housing went from 280,064 to 12,200 triangles, and both wrist-pitch parts to 12,000. The covers of the arms, setup arms and column are finished by `tools/robot-covers.js`: rounded corners (up to 4 mm on the arms, 11 mm on the column), seams, screws, joint caps, buttons, stickers without words, lights and a longer cannula. **These details are our own design.** They are guided by public photos, and they are not measured from a real robot. The shaft colour follows photos.
- Also ours: the arm numbers and cables (`src/cart-details.js`) and the base of the cart (`tools/room-build.js`). No company names or logos are used.
- Photos looked at, not copied into the project: [Si cart, Cambridge Science Festival 2015](https://commons.wikimedia.org/wiki/File:Cmglee_Cambridge_Science_Festival_2015_da_Vinci.jpg) and [instruments, Fort Belvoir](https://commons.wikimedia.org/wiki/File:Fort_Belvoir_Community_Hospital_astounds_with_groundbreaking_technology_and_devotion_to_patient_care_120530-A-AJ780-010.jpg), both on Wikimedia Commons.
- Its licence text ships as `public/robot-LICENSE.txt`.

Values used from the Si files:
- Parallelogram sides: 203.130 mm and 346.122 mm.
- Yaw: ±2.964 rad. Pitch: -1.265 to 1.301 rad. Insertion: 0 to 290 mm.
- Cautery hook: roll ±260°, wrist pitch ±80°, wrist yaw ±85°.

## Patient

| What | Source | Licence |
|---|---|---|
| Body shape, skeleton and weights | [MakeHuman](https://github.com/makehumancommunity/makehuman), `makehuman/data` | CC0, see its `LICENSE.ASSETS.md` |
| Skin picture, eyebrows, eyelashes | [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html): `middleage_caucasian_male`, `eyebrow008`, `eyelashes01` | CC0 |

- He is a computer-made man of about 50, not a scan or photograph of a real patient. The site must not call him a real person.
- Our choices, without a source: his build, his pose, and the 4 cm that the gas lifts his abdomen.
- The drape, cap, breathing tube, tape, cuff, drip and leads are our own generic shapes. No clinician has checked how they are placed.

## Surgical content

| Used for | Source | Licence |
|---|---|---|
| Three critical view criteria | [PMC8195809](https://pmc.ncbi.nlm.nih.gov/articles/PMC8195809) | CC BY 4.0 |
| Critical view limits: not achievable in about 1 in 6 cases of one surgeon's series | [PMC8523408](https://pmc.ncbi.nlm.nih.gov/articles/PMC8523408) | CC BY 4.0 |
| Pneumoperitoneum 12-15 mmHg, reverse Trendelenburg with right side up, then docking (Si/Xi, single incision) | [PMC10257706](https://pmc.ncbi.nlm.nih.gov/articles/PMC10257706) | CC BY |
| Assistant grasps the fundus; hook or Maryland dissects duct and artery (Si, single incision) | [PMC5996517](https://pmc.ncbi.nlm.nih.gov/articles/PMC5996517) | CC BY |
| Example multi-port layout, from a different robot (Versius) | [PMC9762713](https://pmc.ncbi.nlm.nih.gov/articles/PMC9762713) | CC BY-NC-ND: cite facts only, do not adapt figures |

Critical view of safety, paraphrased from PMC8195809:
1. The hepatocystic triangle is cleared of fat and fibrous tissue.
2. The lower third of the gallbladder is separated from the liver.
3. Two, and only two, structures are seen entering the gallbladder.

The step list, `STEPS.md`, names the source of every step, mistake and number, with its licence. Added on 2026-12-30: PMC10201064 (CC BY-NC 4.0), PMC6397793 (CC BY-NC 4.0), PMC3123967 (CC BY 3.0), PMC11782402 (CC BY 4.0), PMC9815782 (CC BY 3.0), PMC4878639 (CC BY 4.0). From the two NC papers, cite facts only.

### Still open
- Port plan for the Si with separate ports. Not found in a free paper. We follow the Xi plan of PMC10950418 and must say so.
- PMC5835599, PMC3662947, PMC2769095 and the SAGES pages do not allow automatic reading. A search extract says PMC5835599 asks for at least 10 cm between port and target on the Si. The paper itself was not read, so do not use that number. The owner can open these pages in a normal browser.
- No source yet for the force that tears tissue, the speed of bleeding or the spread of heat.

## Anatomy models

Checked on 2026-12-30: licences, part lists and sizes. The owner approved the first two downloads. Both are good enough to use, and `tools/anatomy.js` turns them into `public/anatomy.glb`.

What we changed: the eight liver segments are joined and made coarser, with a groove carved for Rouviere's sulcus; the gallbladder, ducts, artery, duodenum and stomach are made coarser; the cystic duct is longer; the stomach and duodenum are moved about 2 cm; the HuBMAP artery is moved, turned and scaled to fit the other body. The lymph node, the fatty sheet, the space around the organs and all colours are ours.

| Model | Has | Licence | Decision |
|---|---|---|---|
| [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html), `partof_BP3D_4.0_obj_99.zip`, 62 MB | Gallbladder (FJ2817), cystic duct (FJ3080), common hepatic duct (FJ3079), the rest of the bile duct without its own name (FJ3096, FJ3123), right hepatic artery trunk (FJ3117), liver in segments, portal vein, stomach, duodenum, colon. **No cystic artery** | [CC BY 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html). Older copies say CC BY-SA | **Use.** Main source |
| [HuBMAP male blood vessels v1.3](https://cdn.humanatlas.io/digital-objects/ref-organ/blood-vasculature-male/v1.3/assets/3d-vh-m-blood-vasculature.glb), 18 MB | Cystic artery and vein, hepatic arteries, portal vein | CC BY 4.0, doi 10.48539/HBM473.XTPP.725. That address did not open on 2026-12-31, so the credits page links the [library](https://humanatlas.io/3d-reference-library) | **Use** for the cystic artery |
| [HuBMAP male liver v1.2](https://cdn.humanatlas.io/digital-objects/ref-organ/liver-male/v1.2/assets/3d-vh-m-liver.glb), 1.1 MB | Liver with lobes and ligaments. No gallbladder | CC BY 4.0, [doi](https://doi.org/10.48539/HBM896.WMSL.867) | Spare liver |
| [Z-Anatomy](https://github.com/Z-Anatomy) | Built on BodyParts3D | CC BY-SA 4.0 | Not needed |
| [3D-IRCADb-01](https://www.ircad.fr/research/data-sets/liver-segmentation-3d-ircadb-01/) | Liver scans with meshes | CC BY-NC-ND 4.0 | **Not usable:** no changes allowed |

- Credit line that BodyParts3D asks for: "BodyParts3D, (c) The Database Center for Life Science licensed under CC Attribution 4.0 International".
- The two atlases show two different bodies. We must fit the cystic artery to the other body ourselves, so its path is **our own** and the site must say so.
- Neither has the peritoneum, the fat in the triangle or the cystic lymph node as separate parts. We make those ourselves.

## Operating theatre

[VA Surgical and Endovascular Services Design Guide](https://www.wbdg.org/FFC/VA/VADEGUID/dg_surgical_services.pdf), room ORRB1 "Operating Room, Robotics", pages 4-126 onward (plates dated 2022-08-31).

- Plan: 26'-10" x 28'-8" (8.18 x 8.74 m). Area: 750 NSF (69.69 m²).
- Finished ceiling: 10'-0" (3.05 m).
- The guide calls it a typical template, not a specific built room. The site must say so, and must never call it a scan.
- `tools/room-build.js` places the walls, doors and equipment from plans 4-128 and 4-129 and the elevations, read off the drawing to within a few centimetres. Equipment shapes are our own generic designs.
- Reuse terms for the drawings were not checked. Use the dimensions; do not copy the plates.

Robot position and arm order:

| Used for | Source | Licence |
|---|---|---|
| Cart over the patient's right shoulder. Camera at the umbilicus, instruments to both sides. Written for the Xi | [PMC10950418](https://pmc.ncbi.nlm.nih.gov/articles/PMC10950418) | CC BY 4.0 |
| Robot at the patient's right shoulder | [PMC6791390](https://pmc.ncbi.nlm.nih.gov/articles/PMC6791390) | CC BY 3.0 |

The VA plan shows the robot at the patient's feet. We follow the papers instead, because they describe this operation.

## Software and hosting

| What | Licence or limits |
|---|---|
| [Three.js](https://www.npmjs.com/package/three) 0.188.0 | MIT |
| [Vite](https://www.npmjs.com/package/vite), build tool only | MIT |
| [three-gpu-pathtracer](https://www.npmjs.com/package/three-gpu-pathtracer) 0.0.31, only to render the PreciNeer logo | MIT |
| [three-mesh-bvh](https://www.npmjs.com/package/three-mesh-bvh), used to pre-calculate the light, and in the site to find what an instrument touches | MIT |
| Tissue method: [XPBD, Macklin et al. 2016](https://doi.org/10.1145/2994258.2994272) | Published method; the code is our own |
| [Firebase Spark plan](https://firebase.google.com/pricing) | No billing account. 50K sign-in users a month; Firestore 1 GiB, 50K reads and 20K writes a day |
| [Supabase Free](https://supabase.com/pricing) | 50K users a month, 500 MB. Pauses after 1 week without activity |

The Windows program also uses [Electron](https://www.electronjs.org) 45.8.3 (MIT), which contains Chromium; its licence texts are installed with it. [electron-builder](https://www.electron.build) (MIT) packs it.

## Sound and voice

The simulator's sounds are made by our own code from tones and noise. Its voice is the browser's own speech. There are no recordings to credit. The sounds are our design and are not copied from a real device.

## Promo video

| What | Licence |
|---|---|
| [Remotion](https://www.remotion.dev/docs/license) 4.0.552 | Free for individuals and organisations of up to 3 people. A larger organisation needs a paid licence |
| [HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.81, on this computer only | Apache-2.0 |
| [Video Shotcraft](https://github.com/Vincentwei1021/video-shotcraft), shot cards and sound list | Apache-2.0 |
| Music: [Convergence](https://www.scottbuckley.com.au/library/convergence/) by Scott Buckley, shortened and edited by us | CC BY 4.0. Credit: 'Convergence' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au. On YouTube the credit must also be in the description |
| Music of the first version: [Cat Walk](https://assets.mixkit.co/music/371/371.mp3) by Arulo | Mixkit Stock Music Free License |
| Sounds: Mixkit 2299, 1143, 2608, 3114, 2633, 2854, 2530, 3117, 2585 | Mixkit Sound Effects Free License |

The Mixkit licences are as listed by Video Shotcraft. Read them on mixkit.co before publishing the video.

## Lab robots
| What | Source, version | Licence |
|---|---|---|
| Franka Emika Panda: shapes, joints, limits | [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/franka_emika_panda), from franka_ros | Apache-2.0 |
| Robotiq 2F-85 gripper | [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/robotiq_2f85_v4), from ROS-Industrial | BSD-2-Clause |
| Universal Robots UR3e | [Universal_Robots_ROS2_Description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/tree/d2d53bb3dd80ff343852c01464474fd2aee18453), from its maker | BSD-3-Clause |
| ABB YuMi | [OrebroUniversity/yumi](https://github.com/OrebroUniversity/yumi/tree/fb7f57df05444e6a28df6eda26034de730b8f8fe), Orebro University | BSD-2-Clause |

- The licence texts are in `public/lab/licences.txt` and go out with the site.
- The Panda's joint speed limits are from [franka_ros](https://github.com/frankaemika/franka_ros/blob/develop/franka_description/robots/panda/joint_limits.yaml), Apache-2.0. Reach 855 mm and repeatability 0.1 mm (ISO 9283): Franka's [data sheet](https://www.generationrobots.com/media/panda-franka-emika-datasheet.pdf), read.
- The Panda's link lengths match the table in [Gaz et al. 2019](https://hal.science/hal-02265293), figure 1, read.
- Links, joints and limits are unchanged. The UR3e's elbow limit of 180 degrees was set by the authors of that file.
- Changed by us: fewer triangles, smoothed edges, shine, and the YuMi's greys (its fingers are bright blue in the source). The gripper sits straight on the UR3e's flange, without the adapter plate a real one needs.
- Bench, light and tasks are our own design.
- Research to read before numbers are used, so far only seen as abstracts or summaries: UR3e, [CMAME 2025](https://doi.org/10.1016/j.cma.2025.117951). No independent measurement of the YuMi's repeatability was found.

## Wire tracing
- Varga, Fritz, Kiss, Takacs, Galambos: [An Open-Source ROS 2 Framework for Shared Control in Surgical Teleoperation](https://arxiv.org/abs/2611.26485), 19 November 2026. A preprint, not yet reviewed by other researchers. Facts only, no text or pictures copied.
- Used from it: a wire of 0.21 m in five straight pieces (0.04, 0.03, 0.05, 0.05, 0.04 m), a ring of 0.02 m, and counting touches and time. Also its result without guidance, 20 people: 31.85 touches (SD 16.78) and 96.31 s (SD 37.47). The page shows it for comparison and says it is not a grade.
- Ours: the bends, the 3 mm wire, the 2.5 mm ring metal, the stand, the buzzer, the lab, the speeds, and when a touch starts and ends.

- The AI: trained by us with PPO, [Schulman et al. 2017](https://arxiv.org/abs/1707.06347), and generalized advantage estimation, [Schulman et al. 2015](https://arxiv.org/abs/1506.02438). Published methods; the code, the rewards and all other numbers are our own. No model or data of others is used.

## Watch gears
- YuMi, from [ABB's data sheet](https://library.e.abb.com/public/ac2e1166cbf04ed192493bad15b6bca3/IRB%2014000_YuMi_DualArm-datasheet_digital_20210331.pdf), read: reach of each arm 559 mm, repeatability 0.02 mm (ISO 9283), and watches as a use. ABB's product specification could not be downloaded, so the joint speed limits are only from Orebro University's model.
- The teeth, 80 / 10 x 75 / 10 = 60, are arithmetic: the last wheel turns 60 times as fast as the first. The numbers of teeth are our choice.
- Ours: the task, the wheels and all their sizes, the plate, the holder, the trays, the speeds, the 0.15 mm around a pin, when teeth fit, and what counts as a drop.

## Chip placement
- UR3e: pose repeatability 0.03 mm (ISO 9283), 180 degrees per second for joints 1 to 3 and 360 for the others: [data sheet](https://www.universal-robots.com/media/1802780/ur3e-32528_ur_technical_details_.pdf), read. It gives a reach of 500 mm. The maker's sheet of December 2026 says 540 mm. The page shows neither.
- Robotiq 2F-85: stroke 85 mm, closing speed 20 to 150 mm/s, position resolution at the fingertip 0.4 mm: [product sheet](https://blog.robotiq.com/hubfs/Product-sheets/Adaptive%20Grippers/Product-sheet-Adaptive-Grippers-EN.pdf), read. The fingertips' path is measured in our model.
- Chip sizes and pads, from Texas Instruments' drawings, read: DW0016A in [MAX232](https://www.ti.com/lit/ds/symlink/max232.pdf), D0008A in [NE555](https://www.ti.com/lit/ds/symlink/ne555.pdf), and [DWV0008A](https://www.ti.com/lit/ml/mpds382/mpds382.pdf). We use the middle of each range and the greatest height. Facts only, no drawings copied.
- How far a pin may be off its pad: [NASA-STD-8739.2](https://s3vi.ndc.nasa.gov/ssri-kb/static/resources/NASA-STD-8739-2.pdf), 31 August 1999, read: for gull wing leads at most 25 percent of the lead width, sideways and at the toe. It is an old standard for soldered joints. We use it as a practice limit.
- Ours: the task, the board and its lines, the mat, the places, the speeds, when the fingers take a chip, and what counts as a drop.

## Fonts
| What | Licence |
|---|---|
| [Instrument Serif](https://github.com/Instrument/instrument-serif), headings of the promo video only, npm `@fontsource/instrument-serif` 6.0.0 | SIL Open Font License 1.1 |
| [Instrument Sans](https://github.com/Instrument/instrument-sans), all other text, npm `@fontsource-variable/instrument-sans` 6.0.0 | SIL Open Font License 1.1 |

The licence texts are in `public/font-licences.txt`. The fonts go out with the site, so nothing is loaded from Google.

## Name and logo
- The SurgiNeer and PreciNeer logos are our own drawing. No stock picture or company mark was used. The name PreciNeer in its logo is set in Instrument Sans (SIL Open Font License); the letters of SurgiNeer are our own.
