# Step list for version 1

**Approved by the owner on 2026-12-30.** All three phases are built. No surgeon has reviewed it. Checking papers is not clinical validation.

Version 1 covers three phases: access, exposure and the critical view of safety. It ends before anything is clipped or cut.

- **[A] to [I]** point to the papers at the end. Texts are in our own words.
- **Ours** marks a teaching or design choice without a source. The site must label these too.
- Most papers describe ordinary laparoscopy. Only B, C, D, E and J describe robotic surgery. The anatomy and the critical view are the same in both.

## Phase 1: access (hand steps, at the table)

| # | The learner | Source |
|---|---|---|
| 1.1 | Checks that the patient lies on his back | [B] |
| 1.2 | Makes a small cut at the navel and opens the layers under sight (open method) | [A] [F] |
| 1.3 | Places the camera port at the navel | [A] [B] |
| 1.4 | Fills the abdomen with gas to 12 mmHg | [A]; 12 to 15 in [D] |
| 1.5 | Looks inside with the camera first, then takes a short pause | [G] |
| 1.6 | Places the other ports while watching from inside | [B] [C] |
| 1.7 | Tilts the table: head up, right side up | [A] [D] |
| 1.8 | Docks the robot over the patient's right shoulder | [B] [C] [J] |
| 1.9 | Inserts the instruments while watching from inside | Ours |

**Entry method.** The papers use open entry, a needle, or a trocar with a camera. Paper F says no method prevents every injury. We propose the open method, because the main technique paper [A] uses it.

**Ports.** No free paper gives a full port plan for the Si with separate ports. Paper B gives one for the Xi, a newer robot, with the instrument in each port. We propose to follow it:

| Port | Place [B] | Instrument in B | In SurgiNeer |
|---|---|---|---|
| Left hand | Right anterior axillary line | Fenestrated bipolar | Maryland bipolar (**ours**; used in [E] and [J]) |
| Camera | Navel | 30 degree camera | Camera |
| Right hand | Left mid-clavicular line | Hook | Hook |
| Helper | Left anterior axillary line | Small grasper on a robot arm | Grasper held by the bedside assistant (**ours**) |

Why the last change: a person at the bedside may move on their own. A robot arm must not, because the briefing says the robot only moves when the learner moves it.

B names the lines but gives no heights or distances. Those are **ours**, fitted to this slim computer-made man. Seen from the navel: hook 8 cm to his left, Maryland 10.5 cm to his right, helper 11 cm to his left and 7 cm towards his head.

## Phase 2: exposure (at the console, automated assistant)

| # | What happens | Source |
|---|---|---|
| 2.1 | Assistant grips the fundus (top of the gallbladder) and pulls it towards the patient's right shoulder | [A] [J] |
| 2.2 | Learner grips the neck of the gallbladder with the left hand | [A] |
| 2.3 | Learner pulls the neck down and to the patient's right: the front of the triangle opens | [A] [G] |
| 2.4 | Learner pulls the neck towards the patient's left shoulder: the back of the triangle opens | [A] [G] |
| 2.5 | Learner finds the landmarks: Rouviere's sulcus, base of liver segment 4, umbilical fissure, cystic lymph node, duodenum | [A] [G] |
| 2.6 | Pause before dissection: check the landmarks and the safe zone, above the line that joins the first three | [A] [G] |

The scenario is a gallbladder without inflammation or adhesions. This is **ours**, to keep the first version learnable.

## Phase 3: critical view of safety (at the console)

| # | The learner | Source |
|---|---|---|
| 3.1 | Opens the peritoneum at the neck, close to the gallbladder, first at the back | [A] |
| 3.2 | Opens the peritoneum at the front, on the gallbladder side of the cystic lymph node | [A] |
| 3.3 | Clears fat and fibrous tissue from the triangle, from the back and the front in turn. Small bites: hook, lift, short burst | [A] [G] |
| 3.4 | Makes a window between the cystic duct and the cystic artery and clears both. Does **not** follow the duct to the main bile duct | [A] [H] |
| 3.5 | Frees at least the lower third of the gallbladder from the liver | [A] |
| 3.6 | Checks from the front and from the back that two, and only two, structures enter the gallbladder | [A] |
| 3.7 | Pauses, confirms the critical view and saves a picture | [A] [G] |

Phase 3 ends here. If the learner cannot reach the view, the right answer is to stop, ask for help or change the plan [A] [G]. We accept "stop and ask for help" as a safe ending. It does not count as achieving the view (**ours**).

## What goes wrong, and what the learner sees

The causes come from papers. Showing them, and calling them "critical" or not, is **ours**.

| Mistake | Result | Source | Critical |
|---|---|---|---|
| Neck not pulled sideways, only the fundus pulled up | Cystic duct and main bile duct line up and look like one | [A] [G] [H] | No, but it raises the risk |
| Pulling too hard | The cystic duct tears off or tears at its junction | [A] | Yes, if the main duct tears |
| Dissecting below the safe line or too far from the gallbladder | Injury of the common bile duct or common hepatic duct: bile leaks | [A] [G] | **Yes** |
| Long burst, too much tissue, or current near the duct | Heat damage to the bile duct | [G] [H] | **Yes** |
| Taking the right hepatic artery for the cystic artery | Heavy bleeding, and part of the liver loses its supply | [G]; the consequence is ours | **Yes** |
| Tearing the cystic artery | Bleeding hides the view | [H] | No |
| Using current or clips blindly in blood | Bile duct injury on top of the bleeding | [G] [H] | **Yes** |
| Going too deep into the liver bed | Bleeding from the liver, or a leak from a small duct | [G] | No |
| Hole in the gallbladder | Bile spills. It is rinsed and sucked away | [C] | No |
| Cutting on with the knife after the fascia is open | Injury of the bowel | Ours | **Yes** |
| Port placed without watching, or instrument out of view | Injury of the bowel or a large vessel | [C] [F] [H]; out of view is ours | **Yes** |

**Bleeding:** the right answer is to press on the point and wait, not to burn blindly [H].

**Critical injuries in version 1:** common bile duct, common hepatic duct, right hepatic artery, bowel, large abdominal vessel.

**Pass rule** (design rule, not a validated mark): critical view achieved, and none of these injuries.

## Limits used in phase 1

All **ours**, in `src/access.js`: a port may be 2.5 cm off its place; a place counts as in view within 4.5 cm of the middle of the camera's picture; the cut is 1.2 to 3.5 cm long, around the 2 cm in [F]; below 10 mmHg there is no room to look or to place ports.

## Limits used in phase 2

All **ours**, in `src/exposure.js` and `src/organs.js`: the front counts as open when the neck is 6 mm to his right and the ducts are 50 degrees apart; the back when the neck is 6 mm to his left and 2 mm towards his head; each view is held for 0.7 seconds. The duct gives a warning at 120 % of its length and tears at 145 %, at the main duct, which counts as critical. The order of front and back is free.

The sulcus and the lymph node are not in the atlas: we made them. The duct is 24 mm instead of the atlas's 11 mm, so that there is a triangle to open.

## Limits used in phase 3

All **ours**, in `src/dissection.js`, `src/dissection-view.js` and `src/anatomy-view.js`, tuned by playing:

- A bite needs 0.35 seconds of current and is about 4 mm in radius. Letting go is needed before the next one. A burst over 1 second gets a warning.
- Heat reaches 0.8 mm plus 1 mm for each second of current. It reaches twice as far when the fat was not lifted 2 mm first. If it reaches a duct, an artery or the bowel, that is injured.
- The triangle counts as cleared when 85 % of its fat is gone on each side. The fat near the main duct is not counted, so it can stay. The space between duct and artery, and the strip on the artery, need 90 %. When both are reached, the last shreds come away by themselves, so that the duct and the artery are seen bare. The strands under the lower third of the gallbladder need 90 % too.
- The back is opened first in [A]. Here the front may go first; the learner is only told.
- Damage to the cystic duct by heat counts as a mistake, not as a critical injury, because it is not on the list above.
- Pressing for 5 seconds without letting go stops any bleeding. Real bleeding from the right hepatic artery would not stop so easily.
- Current within 12 mm of a bleeding point counts as burning blindly. A burst that itself starts the bleeding does not.

## Numbers

| Number | Value | Source |
|---|---|---|
| Gas pressure | 12 mmHg | [A] |
| Hook power | 25 W or less in A, 30 W or less in G. We use 25 | [A] [G] |
| Cystic artery | 1.6 mm wide, about 21 mm long, 18 donor bodies | [I] |
| Camera angle | 30 degrees or more preferred. Ours looks 30 degrees down | [B] [G] [H] |

Pull strength that tears tissue, the speed of bleeding and how far heat spreads have **no source yet**. They stay "tuned by eye" and are labelled so.

## Papers

All opened and read in the parts used, except D and E, which were read earlier in this project.

- **[A]** [How to achieve the critical view of safety, PMC10201064](https://pmc.ncbi.nlm.nih.gov/articles/PMC10201064). Laparoscopy. CC BY-NC 4.0.
- **[B]** [Robotic cholecystectomy after regular hours, PMC10950418](https://pmc.ncbi.nlm.nih.gov/articles/PMC10950418). Xi robot. CC BY 4.0.
- **[C]** [Single and multi-incision robotic cholecystectomy, PMC6791390](https://pmc.ncbi.nlm.nih.gov/articles/PMC6791390). CC BY 3.0.
- **[D]** [PMC10257706](https://pmc.ncbi.nlm.nih.gov/articles/PMC10257706). Si and Xi, single incision. CC BY.
- **[E]** [PMC5996517](https://pmc.ncbi.nlm.nih.gov/articles/PMC5996517). Si, single incision. CC BY.
- **[F]** [Safe access after earlier navel cuts, PMC11782402](https://pmc.ncbi.nlm.nih.gov/articles/PMC11782402). Laparoscopy. CC BY 4.0.
- **[G]** [Safe laparoscopic cholecystectomy, PMC6397793](https://pmc.ncbi.nlm.nih.gov/articles/PMC6397793). CC BY-NC 4.0.
- **[H]** [Biliary complications: mechanism and prevention, PMC3123967](https://pmc.ncbi.nlm.nih.gov/articles/PMC3123967). CC BY 3.0.
- **[I]** [Blood supply of the gallbladder in donor bodies, PMC9815782](https://pmc.ncbi.nlm.nih.gov/articles/PMC9815782). CC BY 3.0.
- **[J]** [Single-port robotic cholecystectomy in Brazil, PMC4878639](https://pmc.ncbi.nlm.nih.gov/articles/PMC4878639). Robot version not stated. CC BY 4.0.

A and G are "non-commercial": cite their facts, and do not copy their pictures or text.
