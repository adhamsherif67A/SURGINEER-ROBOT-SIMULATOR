# Progress

Read this first in a new session. Sources and licences are in `SOURCES.md`.

**Status, 2026-12-30:** steps 1 to 8, the promo video and lab parts 1 to 4 are built, and the speed work is done. The new briefing screen is built. Step 9: results and scoring are done for all fields. Accounts are built and tested with Firebase's local test services. They stay hidden until the owner's Firebase config is in `src/firebase-config.js`.

## Owner's answers
- No deadline, but sooner is better.
- No surgeon available. The site must say it has not been reviewed by a surgeon.
- Test laptop: MSI Katana 15 B14W, 16 GB RAM. The owner said RTX 5070, but Windows reports RTX 5060 Laptop and Intel UHD. Gamepad: PS4 controller.
- Accounts are in version 1.
- If time runs short: correct steps, then robot accuracy, then room realism.
- Version 1 phases: access, exposure, critical view of safety. Limit: 20 minutes, one config value.
- Pass: critical view achieved with no critical injury. Labelled as a design rule, not a validated pass mark.
- Named "robot-assisted laparoscopic cholecystectomy". The briefing says the scenario is simulated for teaching on a research robot.
- Endoscope view by default; instrument view in engineering mode.
- Single-joint control by default, plus a tip-control mode.
- Clip applier listed as "used in a later version".
- Loading (changed 2026-12-29, the 50 MB ceiling is lifted): small first load of about 25 to 50 MB, then the detailed room loads during the briefing, up to about 200 MB in total. A low-detail option for slow connections. Check the GitHub Pages limits before publishing.
- Paper: how the simulator was built. No student data.
- Public repository, MIT for our code; assets keep their own licences.

## Decided on 2026-12-29
- Robot: Si, with its outer covers labelled as estimated.
- Accounts: Firebase.
- The stack and steps below.

## Stack
- Three.js for 3D, Vite to build, plain JavaScript. No game engine.
- Our own small tissue solver, because dissection needs tissue that stretches and separates.
- GitHub Pages for the site, Firebase for sign-in and saved attempts.

## Speed work, 2026-12-30
- Before and after, measured on Intel UHD graphics at 1440 x 900: first look inside the patient 8,040 to 132 ms; fine graphics off 7,885 to 22 ms; one room picture 39.4 to 32.5 ms with fine graphics, 15.4 to 13.0 without; 3D files of the surgery page 16.4 to 9.3 MB.
- `src/warm.js` builds shaders before they are needed. A new material, light or drawing target must be reached by `FieldView.prepare` or `prepareFirst`, or the first picture with it freezes the page. Check: `renderer.info.programs.length` must not grow during play.
- Organs share shaders: `wet()` passes its numbers as uniforms. Do not write numbers into the shader text.
- `src/load-shapes.js` loads all `.glb` files. The build packs them with gzip (`vite.config.js`); the dev server serves them raw.
- Floor, walls, ceiling and backdrops are drawn last, so what is hidden costs nothing.
- Not measured: the NVIDIA card, and the frame rate during real play.

## Steps
Each ends with a commit and something the owner can open.
1. **Done.** Tissue test: one gallbladder-like shape to pull and dissect. Go on only if it holds 30 frames per second.
2. **Done.** Robot: Si arm on its real joints, driven by keyboard and gamepad. An automatic test checks that the shaft always passes through the remote centre.
3. **Done.** Theatre: VA room, walking, collisions, "E - Use robot".
4. **Done.** Close the gaps in the surgical sources and find licensed anatomy models. Owner approves the step list.
5. **Done.** Access phase: hand steps, ports, docking.
6. **Done.** Exposure phase, with automated assistants.
7. **Done.** Critical view phase: dissection, bleeding and injury consequences, the three criteria.
8. **Done.** Hints, sound and voice. **Done early, on the owner's request:** briefing screen, arm anatomy panel, medical/engineering switch.
9. **Results, versioned scoring and the accounts code done.** Still open: the owner's Firebase project.
10. Credits, phone version (explanations only), test on a mid-range laptop, publish.

The test laptop is faster than a mid-range one, so good speed there does not prove the target. Speed is measured on its Intel UHD graphics.

## Step 1 result
- Open it with `npm install`, then `npm run dev`. Tests: `npm test`. Speed: `node bench/tissue.js`.
- 1,442 vertices, 14 substeps: about 2.5 ms per 1/60 s step on an i7-14700HX.
- 139 to 165 frames per second on Intel UHD graphics, with the page in view.
- Lower readings also seen: 39 during a pull soon after loading, and 12 to 17 just after loading or while the browser pane was hidden. Do not quote a speed in the paper without a proper measurement.
- Not tested on a slower processor. The tissue runs on the processor, so that is the remaining speed risk.
- Stiffness, tear length and shape are tuned by eye. They need sourced values, or a clear label, before teaching use.
- The wall itself cannot be cut or perforated yet, only the strands under it.

## Step 2 result
- Open `robot.html` from the running dev server. Code: `src/robot-arm.js` (joints), `src/robot-input.js` (keyboard and gamepad), `src/robot-page.js` (page).
- Tests, 500 random poses each: the shaft stays within 0.01 mm of the remote centre, and the tip is within 0.1 mm of the dVRK controller's own model. This compares two published models. It does not measure a real robot.
- Rebuild the robot files: `python tools/robot-joints.py <dvrk_model clone>`, then `node tools/robot-meshes.js <dvrk_model clone>`. 
- About 165 frames per second in the browser pane.
- The gamepad was tested with simulated input only. The owner still has to try the real PS4 controller.
- Movement speeds and the setup arm's pose are our choices, not source values.
- The arm can pass through itself and the cart. There is no collision check yet.
- Shown but not driven: the setup arm. Not included yet: endoscope, other arms, clip applier.

## Step 3 result
- Open `theatre.html` from the running dev server. Page: `src/theatre-page.js`. Room: `src/room.js`, its pictures on screens: `src/room-screens.js`. Endoscope view: `src/field-view.js`. Robot cart and docking: `src/patient-cart.js`, `src/theatre-layout.js`. Walking: `src/walk.js`. Joint panel shared with `robot.html`: `src/arm-panel.js`.
- The room is modelled in `tools/room-build.js`. `node tools/bake-room.js` builds it, works out the bounced light for the bright and the dimmed mode, and writes `public/room.glb`. It takes one to four minutes, depending on how warm the laptop is. Run it again after any change to the room, the docking pose or the robot meshes.
- 343,528 triangles and 9.1 MB for the room, 2.4 MB for the robot.
- About 11 ms to draw one picture on Intel UHD graphics at 1536 x 1152, timed directly. Frame counters are not reliable while the browser pane is hidden: it slows the page to about 28 per second.
- 23 tests pass. `test/room.test.js` walks the real room file: the console and the robot can be reached, the walls and table cannot be crossed.
- Differences from the VA plan, on purpose: the robot stands over the patient's right shoulder, so the anaesthesia equipment moved to the patient's left.
- Ours, without a source: equipment shapes, colours, light strength, the base of the robot cart, the port distances, the 60 degree camera angle, walking speed.
- The inside of the patient is an empty stand-in until step 4.
- Still open: arms can pass through each other and the patient. The real PS4 controller, a slower laptop and other browsers are untested.

## Patient (added after step 3, asked for by the owner)
- A man of about 50 from MakeHuman's CC0 files replaced the simple figure. `tools/patient.py` shapes, poses and closes his eyes, and writes `tools/patient.glb`. Its header lists the files it needs; they are not in the repository. Run it with Python, numpy and pillow, then run `node tools/bake-room.js`.
- `tools/patient-figure.js` measures his surface, so the drape, cap, tape and arm board fit him. `test/patient.test.js` checks that the ports lie on his skin, within 1 cm.
- To fit his skin, the side ports moved closer to the navel. Step 5 set the final places, see `STEPS.md`.
- Skin hidden under the drape is left out. The room is now 381,379 triangles and 10.2 MB.
- About 18 ms to draw one picture on Intel UHD graphics at 1536 x 1152, looking at the patient. The 11 ms under step 3 was measured before he was added, and maybe from another view, so the two do not compare directly.
- `node tools/bake-room.js 48` gives a quick, grainy preview.
- 24 tests pass.

## Briefing screen (asked for by the owner on 2026-12-30, before step 4)
- Redesigned on 2026-12-30: "simple, premium, a little dark, with the robot arm". The whole arm in a dark studio, title and Enter on the left, one row of tabs, one text at a time. It replaced the dimmed room ("Lights down"). Accent `#f2c572`, text `#f5f3ee` and `#bcc1c8`. Three other designs were not chosen: desktop folder, `Designs/Briefing screen`.
- The arm is drawn before the room is ready, so there is something to see while loading. `prepared` in `src/theatre-page.js` turns true when every shader is built; before that, slow frames do not lower the graphics.
- The no-surgeon and practice-feedback notes must stay visible in the footer. The other notes are under "About this version".
- It is the first view of `theatre.html`. Texts: `src/briefing-text.js`. Screen and labelled arm: `src/briefing.js`. Joint ranges are read from `src/robot-joints.json`.
- The labelled arm is the left arm with the Maryland forceps. Choosing a part lights it, darkens the others and moves its joint. The setup arm and base do not move.
- "Last attempt" comes from the saved results.
- On a narrow window the picture sits above the text. The rest of the phone version is still step 10.
- The three lab tasks have the same screen (asked for by the owner on 2026-12-30). `src/studio.js`: the studio, its light and camera, and the tabs, shared by all fields. `src/labels.js`: the names around a robot, for surgery and the labs. `src/lab-parts.js`: names and texts of the lab robots' parts, ours; ranges and speeds are read from `src/lab-robots.json`. `src/lab-intro.js`: the lab briefing. The texts are in `wire.html`, `chips.html` and `gears.html`. `src/lab-page.js` moves the robot from the studio into the lab at "Start the task".
- Main menu pictures: `public/lab/wire.webp`, `chips.webp` and `gears.webp` are taken in the simulator, with the arms posed by script. All cards have the same size.
- The side panels are dark in all fields. The clip applier is listed as "used in a later version".
- 26 tests pass.

## Robot look (asked for by the owner on 2026-12-30, before step 4)
- Joints, lengths, limits and entry points did not change. Only surfaces and details did. The owner chose bare arms for now; clear sterile drapes can come with the access phase (step 5).
- `tools/robot-covers.js` finishes each published cover; `COVERS` lists what each part gets. `tools/robot-meshes.js <clone> [rays]` runs it, darkens the gaps between parts and writes `public/robot.glb` (about 40 s; 6 rays for a quick preview). Then run `node tools/bake-room.js`.
- Colours and gap shading are stored in the points, so each part needs only one plastic and one metal material, plus the lights.
- `src/cart-details.js` adds arm numbers and cables. The instrument cables follow the joints. `src/load-robot.js` adds the fine plastic grain.
- The gap shading is worked out for the docked pose. It does not change when an arm moves.
- 226,758 triangles and 5.6 MB for the robot, up from 2.4 MB. Drawing one picture on Intel UHD graphics took 14.9 and 14.8 ms with the new robot, 16.0 and 11.9 ms with the old one, in the same view at 983 x 737. The readings vary too much to name an exact cost.
- The bake now also lights tight cloth folds from their neighbours. Before, a corner of the drape near the feet was black.
- 27 tests pass.

## Name and logo (2026-12-30)
- The project is called SurgiNeer, with a capital N. The owner chose the name, and logo A of three: a robot arm bent into the letter S, reaching for a point of light.
- `python tools/logo.py public/brand` draws every flat version, with our own letters, so there is no font licence. `tools/logo-3d.html` renders the realistic one.
- File names say which background they are for: `lockup-dark.svg` goes on dark. Use the realistic picture from 48 px up, the flat logo below that, and `icon.svg` at tab size.
- Colours: ink `#14232b` or `#f1f6f8`, teal `#0b7d8a` on light and `#5fd6e0` on dark, tile `#0f191e`.
- It is on the briefing, in the corner of the room, on the wall screen, on the side panels and in the browser tab. It is not on the robot, where it could look like a maker's mark.
- One web search found no other SurgiNeer. No trademark register was checked. Do that before publishing.
- The hidden preview pane draws one picture per second, and the room lights then never change. This is not a fault of the page.

## Step 4 result (2026-12-30)
- `STEPS.md` is the sourced step list for the three phases, with the mistakes, the critical injuries and the numbers. The models and the open gaps are in `SOURCES.md`.
- Engineering ideas recommended to the owner, not yet approved: a live robot panel (axes, reach, singularity warning), motion data with CSV export, and experiments with motion scaling, tremor filter and delay.
- PMC and SAGES pages block automatic reading. NCBI's `efetch` service works for papers with an open licence, one at a time.
- No code changed in this step.

## Step 5 result (2026-12-30)
- In `theatre.html`: walk to the patient, press E, and do the nine steps by hand. Then the surgeon console can be used. Before that it says the robot is not docked. "Skip this phase" makes the robot ready at once and counts as not done.
- Rules, without 3D: `src/access.js`, tested in `test/access.test.js`. It keeps a list of mistakes with their step, for the score in step 9. View and hand: `src/table-view.js`. Arms coming down: `src/docking.js`.
- Order is not enforced by a menu. A wrong move is refused, or shows its result, and the case goes on. Hints only come on request.
- The stored patient is the filled one. `lift()` in `src/theatre-layout.js` lowers him before the gas. It must match `lay()` in `tools/patient.py`.
- The bare skin in the drape is now 26 cm wide, and the cloth is stuck to it. Run `node tools/bake-room.js` after changing the ports.
- Limits: The cart itself is already parked, only its arms move. The baked light and shadows in the room are those of the docked robot. The instruments the hand holds are simple shapes. No gloved hands are shown.
- Not tested: a real PS4 controller.

## Step 6 result (2026-12-30)
- At the surgeon console: the assistant lifts the gallbladder, the learner grips its neck with the Maryland, opens the triangle at the front and the back, points at five landmarks, then pauses. "Skip this phase" counts as not done.
- Rules, without 3D: `src/exposure.js`. Soft organs, without drawing: `src/organs.js`, on the solver in `src/tissue.js`. Both tested in `test/exposure.test.js`. Drawing: `src/anatomy-view.js`. Panel and controls: `src/exposure-view.js`.
- `node tools/anatomy.js <folder>` builds `public/anatomy.glb` (0.55 MB) and `src/anatomy-places.json` from the two atlases. The folder's layout is at the top of the script. The atlases themselves are not in the repository.
- The atlas parts fit together within 0.2 mm. The atlas liver has no Rouviere's sulcus, so we carved one. The atlas duct is only 11 mm long, so the moving one is 24 mm.
- The endoscope now looks 30 degrees down, and the learner can drive it (key 3). Instruments stop at the liver, the bowel and the main duct. They pass through the gallbladder.
- One picture of the moving organs takes about 1.7 ms to work out on this laptop.
- Limits: no bowel loops, no diaphragm detail. The picture stays level when the endoscope rolls. The assistant does one fixed movement. In the back view the fatty sheet lies partly over the main duct.
- Not tested: a real PS4 controller, and how hard the pulling is for a person. It was played by a script.

## Step 7 result (2026-12-30)
- After exposure, "Go on to phase 3" opens the critical view phase in the same panel. The hook catches fat by touch, lifts it like a tent, and cuts with a short burst: hold F, the Current button, or Square on the PS4 controller. "Stop, ask for help" is a safe ending without the critical view.
- Rules, without 3D: `src/dissection.js`, tested in `test/dissection.test.js`. Panel and hook: `src/dissection-view.js`. The fat, the smoke, blood and bile: `src/anatomy-view.js`. Strands to the liver: `Organs.strandsAt` and `freed`. Phase 2 goes on underneath: grip, pull and tear.
- Injuries come from distance: heat reaches further with time and without lifting. The main duct and the right hepatic artery are the atlas's own, hidden under the peritoneum.
- "Confirm" keeps a picture of the view in the page, with a link to save it. Nothing is sent anywhere.
- Changed from step 6: the stomach and duodenum lie 6 mm lower, the hook waits in view instead of inside the stomach, and the bowel gives way to the shaft, so there only the last 15 mm of an instrument is stopped. A search tree (three-mesh-bvh) made that check fall from 4.3 ms to 0.01 ms.
- Played from start to end by a script at the real speed of the arms: about 50 bites, critical view reached. Between runs the script made no mistake, or one or two small ones. Injuries, pressing, burning in blood and asking for help were tried too.
- Speed, 1590 x 1080, Intel UHD: 98 ms fine and 46 ms plain, against 95 and 48 ms before this step. The NVIDIA card is not measured.
- Limits: fat is a thin sheet that disappears in bites, not a solid. Strands to the liver are not drawn. The shaft can sink into the stomach. In the back view the Maryland hides part of the artery. No suction by the learner: the assistant rinses by itself. The 20 minutes and the score come in step 9.
- Not tested: a person playing it, a real PS4 controller.

## Step 8 result (2026-12-30)
- Hints, only on request. The first one for a step is words. Asking again also marks the button to use and puts a ring around the place for 6 seconds. Every hint is written down in `hints` of its phase (step, words, shown or not), ready for the score of step 9. The panel shows how many were used. Rules: `askHint` in `src/phase-panel.js`.
- Sound: `src/sound.js` makes everything from tones and noise. No recordings. Room air, heartbeat and breath in time with the patient monitor, steps, tools, gas, the robot's motors, the current and its crackle, and a tone for a right move, a mistake and an injury. How things sound is ours, not copied from a real device.
- Voice: `src/voice.js` reads the messages and hints aloud with the browser's own English voices, those on the computer first. A new message replaces the old one, but a note waits until a mistake or injury has been read. Everything spoken is also on the screen.
- M turns the sound off, V the voice. The two choices are kept in the browser (localStorage), nothing else is. A line of text now tells the learner where to walk.
- Tests: `test/guidance.test.js`. Tried in the browser: the ring and the marked button for the steps of all three phases, the level of each sound, both switches. The voice was tried in Edge, muted: it starts about 1 second after the first message and 0.2 seconds after later ones, and an injury interrupts a note. The browser built into the Claude app does not speak.
- Not checked: nobody has listened to the sounds or the voice. Other browsers and a real PS4 controller. If a browser has no English voice, the button says "No voice here". An online voice, used only when the computer has none, sends the words to the maker of the browser.

## Step 9 result, first part (2026-12-30)
- Surgery rules: `src/score.js`, without 3D. Raise `VERSION` there when a rule in any phase changes. Lab tasks have their own `VERSION`. Tests: `test/score.test.js`.
- Pass: view confirmed, no critical injury in the phases played, within 20 minutes. A skipped phase does not fail the case, but the result names it. The score only reports; it blocks nothing.
- The clock (`time` in `src/theatre-page.js`) starts with the first step in the room and pauses while the page is hidden. A case that is left before its end is not saved.
- The report: `src/report.js` and `#report` in `theatre.html`. Saving: `src/attempts.js`, `localStorage` key `attempts`, newest 200. Page: `results.html`.
- Accounts: Google sign-in, chosen by the owner. `src/account.js` is loaded only by `results.html`, or after a task when somebody is signed in. The account's results sit under `account-attempts`, apart from `attempts`, so results do not mix on a shared computer.
- To switch accounts on: make the project (Spark, no billing, Analytics off), enable Google under Authentication, create Firestore, publish `firestore.rules`, add the site's domain to the authorized domains, and put the web config in `src/firebase-config.js`. The config is public; never add a service account or private key.
- When a new task is added, add it to `firestore.rules` and publish the rules again.
- Tested with `firebase emulators:start` (needs Java 25): `tools/rules-check.js`, and the site built with `VITE_FIREBASE_EMULATOR=1`. Not tested with a real Google account. The pop-up does not work in Claude's browser pane.

## Surgery steps that could block the learner (2026-12-30)
- The owner got stuck at the gas. The pressure started at 0, picking Gas said nothing, and a controller could not reach the number box. Now there are - and + buttons (3 mmHg a press), Enter starts the gas, and the panel says what to do and when the pressure is not enough.
- Phase 2: the neck's hanging place was measured about 6 seconds after "lift". A learner who pulled earlier could not finish the front and back views. It is now a fixed value, `HUNG` in `src/organs.js`, and a test compares it with the simulation.
- Phase 2: the hint ring for the duodenum pointed at the stomach. It now points at the middle of the visible part.
- Played by script: phase 1 with real mouse clicks and with a simulated controller; phases 2 and 3 with real clicks on the buttons and landmarks, the arms moved by script. All 9, 6 and 7 steps finish. Not yet played with a real controller.

## New menu design (2026-12-31)
- Colour blocks layout with dark glass colours, chosen by the owner. Each card shows a picture from inside its level, and the robot in front of it.
- Pictures in `public/menu/`: `<field>.webp` is the level itself, taken in the simulator with the robot hidden `<field>-robot.webp` is the robot of the briefing, cut out. Surgery is one picture of the docked robot over the patient, half bright and half dimmed light, tall and wide (`surgery-wide.webp`): the single arm looked broken off. For the picture of the gears the three wheels were put on their pins by script.
- The same look is on My results, the briefings, side panels, result window and the two test pages. Buttons that are on or lead forward are pale (`#eef0f6`), links and chosen robot parts light cyan (`#a5e3ea`). Orange stays for hints and mistakes only. The briefing's backdrop is painted in `src/studio.js`, in greyer colours, because the fine graphics strengthen them.
- Headings are Instrument Sans now. Instrument Serif is only used by the promo video, which still shows the older look.

## The operating table tilts (2026-12-30)
- Head up 10 degrees and right side up 4 degrees, or the other way. The angles are ours. `tableTilt()` in `src/theatre-layout.js`.
- The room's pieces are joined by material, so `src/room.js` moves the points of the table, patient, drapes, arm board, tubes and leads in the shader, like the gas. `tiltShareGLSL` says which points. If something near the table is moved, look at that region again.
- Ports, marks, cuts and tools lie in `TableView.root`, placed on the level table and tilted as a whole. Clicks are taken back to the level table.
- Limits: the robot still docks on the untilted ports, at most 8 mm off, hidden by the robot's own port. A steeper side tilt needs a new docking place. The stored light on the table does not change with the tilt. The organs already hung as if tilted.
- Docking too early now says how many ports are missing.

## Promo video (2026-12-30)
- Third version, 37.5 seconds, 1920 x 1080, for PreciNeer and all four fields. In the documentation folder as `Videos/precineer-promo.mp4`; the second one is kept there as `surgineer-promo-version-2.mp4`. The points after these are about the second version. Its film, music script and logo scenes were taken out of `promo/` and are in commit `1e80cc3`.
- **The sound of the third version comes from a clip by someone else, chosen by the owner. Its rights are not known.** Before the video is published: get permission, or use a track with a clear licence and set the new beat in `Promo.tsx`. The sound is not in the repository.
- Its beat: one every 0.80515 s, beat 0 at 10.442 s. Every cut in `promo/src/Promo.tsx` is given in beats. Measured after rendering: all 26 cuts are within one picture of their beat. `promo/sound.py` stops the sound at 34.085 s, before the sound of the clip's app, and lets it ring out.
- `promo/film-lab.js` films the three lab tasks, `promo/film.js` the room and the organs. The turning robots, the pictures of the website's screens and the hook shot (`burn`) came from throwaway scripts; the clips are in `promo/public/`, which is not in the repository. The result window in the film is an example, made with `showReport`, and says so.
- Second version, 84 seconds, 1920 x 1080, in `promo/`. The owner found the first one (49 seconds, "Cat Walk") not professional enough and chose the music for this one: "Convergence" by Scott Buckley. All pictures of the room, the robot and the organs are filmed in the simulator. The result is in the documentation folder, `Videos/surgineer-promo.mp4`. The first version is kept there as `surgineer-promo-version-1.mp4`.
- `promo/film.js` films the simulator picture by picture. `promo/logo/` holds the two logo scenes, made with HyperFrames. `promo/src/Promo.tsx` is the film, made with Remotion. The captions, joint list, landmark marks and transitions follow Video Shotcraft's cards and rules.
- HyperFrames also exists as a free program that runs on this computer (Apache-2.0). That one was used. Its online service renders for money, and nothing was uploaded to it.
- The music has 90 beats per minute, so one beat is exactly 20 pictures. Its harmony repeats every 5 bars. `promo/music.py` cuts it: phrases 5 to 9, then the last phrase with its own ending. While the duct is torn the music is made to sound far away.
- The soft background is the endoscope's blur from `src/picture.js`, set stronger for filming. The simulator itself does not blur the room.
- The film must keep its credits: the music and the organ models are CC BY 4.0. On YouTube the composer also wants the music credit in the video's description.
- The clips, the music and the sounds are not in the repository: Mixkit's licence does not allow passing on the sound files themselves. The sound names in `Promo.tsx` are the file names in Video Shotcraft's `assets/audio`.
- To render again: film with `film.js`, turn the pictures into `promo/public/*.mp4`, render `logo/intro.html` and `logo/outro.html` with `npx hyperframes render`, then `npm run render` in `promo/`. On this computer the path is too long for Remotion's browser: copy it to a short folder and pass `--browser-executable`.
- In the exposure shot the lift is shown twice as fast than in the simulator.
- For a version without music, render with `--props` and `{"music": false}`. The first version has one in the folder.
- Filming showed that the bile after a tear looked like a green leaf. It now spreads out as a smooth, see-through pool, in the simulator too.

## More fields (2026-12-30)
- The owner wants tasks outside surgery. The project is now **PreciNeer**. SurgiNeer stays the name and logo of the surgery part. Names, robots and logo A were approved by the owner. No trademark register was checked.
- Agreed order, each shown to the owner before the next, and before steps 9 and 10:
  1. **Done.** Name, logo, start screen, and the three robots' models.
  2. **Done.** Wire tracing, Franka Emika Panda: move a ring along a bent wire without touching. Distance from the path in mm, touches, time.
  3. **Done.** Chip placement, UR3e with Robotiq 2F-85: error in mm and degrees.
  4. **Done.** Watch gears, ABB YuMi with two arms: fit, dropped parts, both hands.
- Promised: the robots, joints and limits are real. The bench, wire, board and gears are our own design, and the site says so. The tasks are exercises, not real industrial uses. Results are about the simulator, not a real robot. Check each published number in its source before it goes on the screen.
- `index.html` is the start screen, `theatre.html` surgery, `tissue.html` the old tissue test.
- Robots: `src/lab-robots.json` (links, joints, limits), `public/lab/*.glb` (shapes), `src/lab-robot.js` (moves them), `test/lab-robot.test.js` (flange places, gripper stroke, both YuMi arms). Rebuild: `python tools/lab-robots.py <folder> <work>`, then `node tools/lab-robots.js <work>`. Pictures: `tools/lab-photos.html`.
- Fonts, chosen by the owner from three: Instrument Serif for large headings, Instrument Sans for everything else, also on the room's screens. Set in `src/style.css`. The second promo video keeps the old font, the third uses these.
- Logos: `python tools/logo.py public/brand` writes every file. The realistic picture of SurgiNeer comes from `tools/logo-3d.html`.
- Not started, waiting for the owner's answer: live robot panel, motion data as CSV, motion scaling and tremor filter.

## Lab part 4: watch gears (2026-12-30)
- Open `gears.html`. Rules and measuring, without drawing: `src/gear-task.js`, with a `VERSION`. Drawing: `src/gear-view.js`. Page: `src/gear-page.js`. Tests: `test/gear-task.test.js`.
- `src/lab-page.js` now takes `arms` for a robot with two. H, the circle button or the two buttons change the arm. With single joints O and P turn joint 7, so B and N close and open the hand there.
- Left and right are as the learner sees them. The learner's left arm is `_r` in ABB's names.
- One hand must hold a tab of the holder while the other sets a wheel. A hand that holds a tab stays still until it opens. Without it the holder slips away. The first and third wheel are on the left, the second on the right, so the hands change roles.
- A wheel goes on its pin when it is within 0.15 mm. Then its small gear must fit between the teeth of the wheel before it, else it stands on them until it is turned. Geared wheels turn each other, 60 to 1 over the train. The order comes from the heights of the wheels.
- YuMi's body was packed again with four times as many triangles, because its cooling slots looked crumpled. `public/lab/yumi.glb` is now 4.3 MB.
- Played by a script with the page's own keys: three wheels in 85 s, no mistakes. Also tried: slip, drop, one hand steered into the other, every single joint, start again. Wheel on a pin and teeth on teeth are only in the automatic tests. The wire and chip pages were steered again. Nobody has played it by hand, and no real PS4 controller was used.
- One picture, Intel UHD: 60 ms fine, 24 ms plain, measured before the finer body. NVIDIA is not measured.
- Not modelled: the arm's 0.02 mm error, forces, bent pins, and arms that touch each other above the hands.

## Lab part 3: chip placement (2026-12-30)
- Open `chips.html`. Rules and measuring, without drawing: `src/chip-task.js`, with a `VERSION`. Drawing: `src/chip-view.js`. Page: `src/chip-page.js`. Tests: `test/chip-task.test.js`.
- `src/lab-page.js` is new: robot, steering, both pictures and the panel for every lab task. `src/wire-page.js` now uses it too, and was played again.
- Three real package sizes with the pads of their maker's drawings. The task itself is ours. Factories use machines with suction for this.
- A chip is good when it is the right way round and no pin is off its pad by more than 25 % of the pin's width. NASA-STD-8739.2 has that limit for the sides and the toe. We use it for the heel too.
- The fingers take a chip only at its two ends without pins. Up to 12 degrees crooked they turn it straight. They push a chip that is not in the middle. A chip let go from more than 2 mm up counts as a drop.
- The fingertips move down a little as they close, as on the real gripper. When the learner steers the gripper, the arm makes up for it. With single joints it does not.
- The small picture leaves the robot out and shows the fingertips as lines. No real camera could see this.
- Played by a script with the page's own keys: three good chips in 82 s, 0.02 to 0.08 mm off. Also tried: a chip beside its pads, the wrong way round, a drop, picking up again, closing crooked and on the pins, the floor, the side of the board, single joints. Nobody has played it by hand, and no real PS4 controller was used.
- One picture, 1665 x 1350, Intel UHD: 82 ms fine, 33 ms plain. NVIDIA is not measured.
- Not modelled: the arm's 0.03 mm and the fingers' 0.4 mm error, grip force, solder paste, bent pins, links of the arm that hit something, and a chip that tips over an edge.

## Lab part 2: wire tracing (2026-12-30)
- Open `wire.html`. Rules and measuring, without drawing: `src/wire-task.js`, with a `VERSION` for later scores. Drawing: `src/wire-view.js`. Page: `src/wire-page.js`. The lab room, for all lab tasks: `src/lab-scene.js`. Arm steering for any tool and robot: `reach` in `src/lab-robot.js`. Sound and voice buttons, shared with surgery: `src/audio-buttons.js`. Tests: `test/wire-task.test.js`.
- The task is a known research test. Wire length, its five pieces, the 20 mm ring, and the measures "touches" and "time" follow Varga et al. 2026, a preprint. The bends are ours, because its text does not give the angles.
- The ring cannot pass through the wire. The arm gives way instead and slides along it. One scrape counts as one touch until the gap is 0.4 mm. The time runs from the first black sleeve to the second.
- The arm keeps to its joint limits and joint speed limits. When it cannot follow, it stays, and the page says so.
- Played by a script with the page's own keys: 0 touches when steered along the middle. Pushing into the wire, both ends, and single joints were tried too. Nobody has played it by hand, and no real PS4 controller was used.
- One picture, 1665 x 1350, Intel UHD: 71 ms fine, 29 ms plain. A slow computer loses fine graphics and then resolution by itself. NVIDIA is not measured.
- Not modelled: the arm's own error of 0.1 mm, forces, a wire that bends, and links that hit the stand.

## Better graphics (2026-12-30)
- The owner asked for better graphics before a new promo video. Order agreed: 1 inside the patient (built), 2 robot and room (built), 3 a new video with calm, modern, precise music (built). Step 7 is next. Ask before each part.
- `src/tissue-look.js` draws living tissue, `src/picture.js` adds gap shadows, a soft background and darker edges, and the endoscope's lamp throws shadows. Colours, sizes and strengths are ours, matched by eye.
- Part 2: `src/surface-look.js` adds fine detail to floor, walls, cloth, steel, plastic, skin and the robot covers. `src/picture.js` now finishes every view: gap shadows, and glow around the lamps. `Room.mirror` draws the room again from below for the floor's reflection. The robot arm on the briefing screen throws a shadow on itself. The robot's panel seams, arm numbers and labels were there before.
- With fine graphics the bright room's floor looks darker than before: it now mirrors the dark walls instead of a rough guess of pale light. The plain setting keeps the old pale floor.
- Part 2 speed, room view, 1920 x 1080, Intel UHD: 57 to 61 ms fine, 19 to 21 ms plain, 18.5 to 21.8 ms before. The NVIDIA card is not measured.
- "Fine graphics" at the robot and in the Controls tab turns this off. A slow computer turns it off by itself and does not save that as the choice.
- One picture at 1920 x 1080 on Intel UHD: 48 ms fine, 24 ms plain, 26 to 29 ms before. Not measured on the NVIDIA card: the app's browser uses the Intel one.
- After a tear the loose end of the duct shrinks to about a third. Our design, not measured.

## Documentation folder (asked for by the owner on 2026-12-29, changed on 2026-12-31)
- The owner keeps a folder on the desktop, "Surgical Robot Simulator - Documentation". Since 2026-12-31 `Documentation.html` is a research paper: only the finished design and the reasons for it, no steps, rejected ideas or old looks. `python tools/paper.py <folder> tools/wire-training` writes it. Change the text there when the design changes.
- Pictures and videos that the paper does not use are in the folder's `Archive`. Nothing was deleted.
- Room theme, chosen by the owner on 2026-12-29: dark robotic room. Lighting switches by phase: bright while walking and preparing, dimmed once the robot is in use. A first white and teal proposal was rejected.
- Concept colours: walls `#465664`, lower band `#33424e`, floor `#4a5863`, border `#2b3741`, ceiling `#5d6a74`, drapes `#1f4f70`, steel `#b9c2c6`, covers `#d3d9dc`, bases `#14191d`, accent `#2fb4d6`. Our design, no source.
- Videos recorded in the browser carry a wrong length. Repack them with `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`.

## Back buttons and speed (2026-12-31)
- Every page except the menu has a Back button at the top left. It goes one step back: table or console, room, briefing, menu. In a lab task it loads the page again, so the run ends. In the room the case stays open and its clock goes on. Every logo leads to the menu. The browser asks before an open surgery case is lost.
- `src/pace.js` keeps the picture smooth: a middle frame time above 22 ms first turns the fine graphics off, then lowers the pixels, down to 0.7 per point. It keeps this for the visit (`sessionStorage`). Fine graphics switched on by hand stay on. The room is timed while it loads, so a slow chip starts in the plain picture.
- Measured in Edge at 1440 x 810, pixel ratio 1.5, on an MSI Katana 15 HX with a 165 Hz screen. Middle frame time on Intel UHD: briefing 54 ms before and 6 ms now, walking 73 and 12 to 18, phases 2 and 3 24 and 18. On its NVIDIA RTX 5060: 6 ms everywhere with fine graphics. One longer frame (up to 0.4 s) can still happen at the first steps in the room.
- Windows gives the browser the Intel chip there. A page cannot choose. The user can, in Windows Settings, System, Display, Graphics.
- `keyOf` in `src/robot-input.js` reads the letters from the place of the key when the keyboard has another alphabet, such as Arabic.

## New PreciNeer logo (2026-12-31)
- The owner chose a realistic robot arm that stands as the letter P and holds a point of light. The arm is our own design. SurgiNeer keeps its logo.
- `tools/logo-studio.html` holds the 3D model and renders it with simulated light (`three-gpu-pathtracer`, only for this page, needs WebGPU). With `?size=2048&samples=700&light=0.88` it takes about 80 seconds. A soft shine round the light was added afterwards. The result is `tools/precineer-logo.webp`.
- `tools/logo.py` makes the files in `public/brand/precineer` from that picture. The name is in Instrument Sans, drawn as outlines. `icon.svg`, `symbol-*` and the black and white lockups use a simple drawing of the same arm.
- The promo video still shows the old logo.

## Guides, credits and phones (2026-12-31)
- Asked for by the owner before publishing: every level has a Guide tab with a demo video, the steps, and what each key and tool does. `public/guide` holds the videos (1920 x 1080, no sound) and their first pictures.
- `tools/film-guides.mjs` makes the videos. A script plays the real page. In the lab levels it holds the real keys; in the surgery it uses the real buttons and mouse for the table, and moves the instrument tips itself at the console. The page's clock stands still between two pictures, so the film is smooth on any computer. It ignores controllers and page reloads. When a level changes how it looks or works, film it again.
- Found by that script and fixed: in the watch gears, a second hand that gripped the holder off its middle, while the first hand held it, was stuck until Start again. Now that hand gives way.
- `credits.html` lists every source that the site uses, from `SOURCES.md`. Keep both the same.
- Phones, and tablets without a mouse, get the explanations and the demo only, as planned. `src/start.js` decides with `src/phone.js`, and `src/phone-page.js` replaces the simulator there, so no 3D is loaded. Tested only as a simulated phone.

## Keyboard or controller (2026-12-31)
- Asked for by the owner: the keys that work now stand at the bottom of the picture, and the page notices by itself whether the keyboard or a controller is in use. `src/device.js` does both. A pressed button or a stick pushed more than 0.4 means controller; a key or a mouse button means keyboard. Moving the mouse alone changes nothing.
- In the pages, `data-pad` on an element holds the text for the controller. In the texts of the rules and tasks, `{E|Cross}` holds both.
- New layout, the same in all four levels: left stick moves left, right, up, down. Right stick goes nearer or away and turns; with R1 held it tilts and leans. R2 closes, L2 opens, and R2 is the current of the hook. L1 is slow. Triangle changes between steering the tool and single joints. Circle leaves, or changes the hand in the watch gears. The D-pad chooses the instrument in the surgery (left, right, up) and walks through the buttons of the panel, Cross presses one. Options gives a hint. Small pushes of a stick move finely.
- The surgery now starts with tip control, like the lab levels. Before, it started with single joints.
- Played with a simulated controller only: all four levels, and phase 1 from start to end without mouse and keys. The first real test is below.

## First test with the real PS4 controller (2026-12-31)
- The owner played the surgery for ten minutes with a PS4 controller over Bluetooth, on the MSI Katana, in Edge. The controller was found, all three phases opened, and phase 1 was finished. The picture ran at a middle frame time of 18 ms on the Intel chip. The three lab levels were not played with it.
- Its record showed three problems, now fixed. After every use of a tool the D-pad started again at the first button: now it goes on from the last one, and up and down move a whole row. While pointing at landmarks, Cross on a panel button counted as a wrong answer: now it presses the button, until the left stick moves. Texts said "Click": now they name Cross.
- The triggers have a dead zone, so a worn L2 cannot open the jaws.
- In a second window the owner pressed controller buttons on the menu for over a minute, then played the watch gears for 50 seconds: the first wheel was held, and it fell. Wire tracing was opened but not played, chip placement was not opened.
- After that the menu got controller support (`src/menu-page.js`): the D-pad chooses, Cross opens. Circle leads back from the start page of a level to the menu, and from the room to the briefing. The next page keeps the names of the controller. "Single joints" stands in amber at the bottom, because Triangle is pressed by accident.

## The AI of the wire task (2026-12-31)
- Asked for by the owner ("add RL"). In the wire level: watch the AI after 17 minutes, 51 minutes and 23 hours of practice, or race it. The briefing has a tab that explains it, with the learning curve.
- `src/wire-ai.js`: what it senses, the network, and a ring without an arm (`FreeRing`) for the training and the race. `src/lab-steer.js`: how speeds move a tool, shared by the page and the training. `src/wire-brains.json`: the three networks.
- Train again after any change to the wire's rules, the speeds or these two files: `node tools/train-wire.js <folder> 80 <seed>` for three seeds (about 11 minutes when they run together), then `node tools/pack-wire.js 80 <folder 1> <folder 2> <folder 3>` puts the networks and the curve into the site. `node tools/compare-wire.js <brain.json>` compares it with a controller written by hand.
- Results: all three trainings trace every unseen wire without a touch after 5 rounds. The controller written by hand is as fast and stays closer to the middle, so the AI is there to show learning, not because it is needed. Both fail at a delay of 0.3 seconds. The paper says so.
- A run that the AI steers is not saved. Its steering does not depend on the learner's camera.
- Limits: it knows exactly where the wire is, it does not use Lean, and it was trained without the arm. It says nothing about a real Panda. No AI in the surgery, on purpose: nobody has checked it.

## Idea for later: Robot Lab
- The owner asked for a place to learn about robot arms and a robot that learns to walk, and put it off on 2026-12-31. Idea: short lessons on joints and reach, and a walking robot dog with MuJoCo, which has an official browser package (`@mujoco/mujoco`). NVIDIA's Isaac Lab needs more memory than the owner's laptop has.

## Publishing (2026-12-31)
- `.github/workflows/pages.yml` tests, builds and publishes the site on GitHub Pages after every push to `main`. A fresh copy passed the tests and built (38 MB), and every page worked from a subfolder.
- The owner makes the GitHub account, an empty public repository, and sets Settings, Pages, Source to "GitHub Actions". Push only after the owner's yes.
- No keys, email addresses or paths of the owner's computer are in the files or the history (searched).
- Names, web search only, no legal check: nothing found with the names PreciNeer or SurgiNeer. PRECISIONEERS is a similar name with US applications, one by Piezosystem Jena for motion and measuring products. The owner decides.
- Repository: https://github.com/adhamsherif67A/SURGINEER-ROBOT-SIMULATOR. Live since 2026-12-31: https://adhamsherif67a.github.io/SURGINEER-ROBOT-SIMULATOR/. All 9 pages opened there without errors. Every push to `main` publishes, so ask the owner before a push.

## Windows program (asked for by the owner on 2026-12-31)
- `desktop/`: Electron shows the built site from its own files, without internet. How to build it is in `README.md`. The owner wants everyone to be able to install it: `.github/workflows/windows.yml` builds, tries and publishes the installer on the Releases page when a version tag is pushed, and the menu has a download button (not on phones, not inside the program).
- It is not signed, because a certificate costs money. Windows can warn at the first start.
- It asks for the fast graphics chip, which a web page cannot. Links to sources open in the normal browser. F11 is full screen.
- Played offline by a script: menu, guide video, the AI, all labs, the operating room, closing. In one of fifteen runs the AI's run did not end; the cause was not found, and it never came back. The installer itself was not run, only the program inside it.
- Found this way and fixed for the site too: fine vertical stripes on flat surfaces when the picture was 2560 pixels wide (`src/picture.js`).
