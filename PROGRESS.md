# Progress

Read this first in a new session. Sources and licences are in `SOURCES.md`.

**Status, 2026-12-29:** plan approved. Step 1 is built and passed its speed gate. Next: step 2, after the owner says go.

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
- First load: 50 MB ceiling, about 25 MB target.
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

## Steps
Each ends with a commit and something the owner can open.
1. **Done.** Tissue test: one gallbladder-like shape to pull and dissect. Go on only if it holds 30 frames per second.
2. Robot: Si arm on its real joints, driven by keyboard and gamepad. An automatic test checks that the shaft always passes through the remote centre.
3. Theatre: VA room, walking, collisions, "E - Use robot".
4. Close the gaps in the surgical sources and find licensed anatomy models. Owner approves the step list.
5. Access phase: hand steps, ports, docking.
6. Exposure phase, with automated assistants.
7. Critical view phase: dissection, bleeding and injury consequences, the three criteria.
8. Briefing screen, arm anatomy panel, medical/engineering switch, hints, sound and voice.
9. Results, versioned scoring, accounts.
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
