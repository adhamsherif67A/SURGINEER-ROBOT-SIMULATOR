# Writes the project's documentation as a research paper: the finished design and the reasons for it, nothing about its history.
# python tools/paper.py <documentation folder> tools/wire-training
# It needs the pictures in Photos and the videos in Videos of the documentation folder, and says which are missing.
import html
import json
import pathlib
import re
import sys

OUT, WORK = map(pathlib.Path, sys.argv[1:3])
CURVES = [json.loads((WORK / f'rl{i}/curve.json').read_text()) for i in (1, 2, 3)]
LAST = CURVES[0][-1]
COMPARE = [(a, b, json.loads(c)) for a, b, c in re.findall(r'^(.*?) +(AI|by hand) +(\{.*\})$', (WORK / 'compare.txt').read_text(), re.M)]

REFS = {
    'gupta23': 'Gupta V. How to achieve the critical view of safety for safe laparoscopic cholecystectomy: Technical aspects. <i>Ann Hepatobiliary Pancreat Surg</i> 2023;27:201-210. https://pmc.ncbi.nlm.nih.gov/articles/PMC10201064',
    'sgaramella': 'Sgaramella LI, Gurrado A, Pasculli A, et al. The critical view of safety during laparoscopic cholecystectomy: Strasberg Yes or No? An Italian Multicentre study. <i>Surg Endosc</i> 2021;35:3698-3708. https://pmc.ncbi.nlm.nih.gov/articles/PMC8195809',
    'nassar': 'Nassar AHM, Ng HJ, Wysocki AP, et al. Achieving the critical view of safety in the difficult laparoscopic cholecystectomy: a prospective study of predictors of failure. <i>Surg Endosc</i> 2021;35:6039-6047. https://pmc.ncbi.nlm.nih.gov/articles/PMC8523408',
    'guptajain': 'Gupta V, Jain G. Safe laparoscopic cholecystectomy: Adoption of universal culture of safety in cholecystectomy. <i>World J Gastrointest Surg</i> 2019;11:62-84. https://pmc.ncbi.nlm.nih.gov/articles/PMC6397793',
    'machado': 'Machado NO. Biliary complications postlaparoscopic cholecystectomy: mechanism, preventive measures, and approach to management: a review. <i>Diagn Ther Endosc</i> 2011;2011:967017. https://pmc.ncbi.nlm.nih.gov/articles/PMC3123967',
    'shapera': 'Shapera E, Touadi M, Dickow J, et al. Robotic Cholecystectomy Remains Safe and Effective After Regular Staffing Hours. <i>Cureus</i> 2024;16:e54413. https://pmc.ncbi.nlm.nih.gov/articles/PMC10950418',
    'schertz': 'Schertz P, Misra S, Livert D, et al. Comparison of Intraoperative Outcomes between Single-incision Robotic Cholecystectomy and Multi-incision Robotic Cholecystectomy. <i>Cureus</i> 2019;11:e5386. https://pmc.ncbi.nlm.nih.gov/articles/PMC6791390',
    'choi': 'Choi YJ, Sang NT, Jo HS, et al. A single-center experience of over 300 cases of single-incision robotic cholecystectomy comparing the da Vinci SP with the Si/Xi systems. <i>Sci Rep</i> 2023;13:9482. https://pmc.ncbi.nlm.nih.gov/articles/PMC10257706',
    'dughayli': 'Dughayli M, Shimunov S, Johnson S, et al. Single-site robotic cholecystectomy: comparison of clinical outcome and the learning curves in relation to surgeon experience in a community teaching hospital. <i>BMC Surg</i> 2018;18:39. https://pmc.ncbi.nlm.nih.gov/articles/PMC5996517',
    'seif': 'Seif M, Mourad M, Elkeleny MR, et al. Safe access to laparoscopic cholecystectomy in patients with previous periumbilical incisions: new approach to avoid entry related bowel injury. <i>Langenbecks Arch Surg</i> 2025;410:57. https://pmc.ncbi.nlm.nih.gov/articles/PMC11782402',
    'memar': 'Memar SA, VanSickle C, Funk S, et al. Variations of the Cystohepatic Blood Supply in American Midwestern Donor Cadavers. <i>Cureus</i> 2022;14:e32260. https://pmc.ncbi.nlm.nih.gov/articles/PMC9815782',
    'schraibman': 'Schraibman V, Epstein MG, Maccapani GN, et al. Single-port robotic cholecystectomy. Initial and pioneer experience in Brazil. <i>Einstein (Sao Paulo)</i> 2015;13:607-610. https://pmc.ncbi.nlm.nih.gov/articles/PMC4878639',
    'dvrk': 'Johns Hopkins University. da Vinci Research Kit: sawIntuitiveResearchKit and dvrk_model. Software and data, MIT licence. https://github.com/jhu-dvrk/dvrk_model',
    'xpbd': 'Macklin M, M&uuml;ller M, Chentanez N. XPBD: position-based simulation of compliant constrained dynamics. <i>Proc. 9th International Conference on Motion in Games</i>, 2016. https://doi.org/10.1145/2994258.2994272',
    'bp3d': 'BodyParts3D, (c) The Database Center for Life Science licensed under CC Attribution 4.0 International. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
    'hubmap': 'HuBMAP. 3D reference organ library: male blood vasculature v1.3. CC BY 4.0. https://humanatlas.io/3d-reference-library',
    'makehuman': 'MakeHuman community. MakeHuman, body shapes and skins. CC0. https://github.com/makehumancommunity/makehuman',
    'va': 'US Department of Veterans Affairs. Surgical and Endovascular Services Design Guide, room ORRB1. https://www.wbdg.org/FFC/VA/VADEGUID/dg_surgical_services.pdf',
    'menagerie': 'MuJoCo Menagerie: Franka Emika Panda (Apache-2.0) and Robotiq 2F-85 (BSD-2-Clause). https://github.com/google-deepmind/mujoco_menagerie',
    'panda': 'Franka Emika. Panda data sheet. https://www.generationrobots.com/media/panda-franka-emika-datasheet.pdf',
    'gaz': 'Gaz C, Cognetti M, Oliva A, Robuffo Giordano P, De Luca A. Dynamic Identification of the Franka Emika Panda Robot With Retrieval of Feasible Parameters Using Penalty-Based Optimization. <i>IEEE Robotics and Automation Letters</i>, 2019. https://doi.org/10.1109/lra.2019.2931248',
    'varga': 'Varga, Fritz, Kiss, Takacs, Galambos. An Open-Source ROS 2 Framework for Shared Control in Surgical Teleoperation. arXiv:2611.26485, 2026. Preprint, not yet reviewed. https://arxiv.org/abs/2611.26485',
    'ur': 'Universal Robots. UR3e technical details, and Universal_Robots_ROS2_Description (BSD-3-Clause). https://github.com/UniversalRobots/Universal_Robots_ROS2_Description',
    'robotiq': 'Robotiq. Adaptive Grippers product sheet. https://blog.robotiq.com/hubfs/Product-sheets/Adaptive%20Grippers/Product-sheet-Adaptive-Grippers-EN.pdf',
    'ti': 'Texas Instruments. Package drawings DW0016A, D0008A and DWV0008A. https://www.ti.com/lit/ds/symlink/max232.pdf',
    'nasa': 'NASA-STD-8739.2, Workmanship standard for surface mount technology, 31 August 1999. https://s3vi.ndc.nasa.gov/ssri-kb/static/resources/NASA-STD-8739-2.pdf',
    'abb': 'ABB. IRB 14000 YuMi data sheet. https://library.e.abb.com/public/ac2e1166cbf04ed192493bad15b6bca3/IRB%2014000_YuMi_DualArm-datasheet_digital_20210331.pdf',
    'yumi': 'Orebro University. YuMi robot description, BSD-2-Clause. https://github.com/OrebroUniversity/yumi',
    'ppo': 'Schulman J, Wolski F, Dhariwal P, Radford A, Klimov O. Proximal Policy Optimization Algorithms. arXiv:1707.06347, 2017. https://arxiv.org/abs/1707.06347',
    'gae': 'Schulman J, Moritz P, Levine S, Jordan M, Abbeel P. High-Dimensional Continuous Control Using Generalized Advantage Estimation. arXiv:1506.02438, 2015. https://arxiv.org/abs/1506.02438',
    'three': 'Three.js 0.188.0, MIT licence. https://threejs.org',
    'firebase': 'Google Firebase, Spark plan. https://firebase.google.com/pricing',
}
used = []


def c(*names):
    """Citation numbers, in the order in which the sources first appear."""
    for n in names:
        if n not in used:
            used.append(n)
    return '[' + ', '.join(f'<a href="#ref-{n}">{used.index(n) + 1}</a>' for n in names) + ']'


count = {'Figure': 0, 'Table': 0}


def label(kind, text):
    count[kind] += 1
    return f'<b>{kind} {count[kind]}.</b> {text}'


def figure(text, *files):
    cells = ''.join(f'<img src="Photos/{f}" alt="{html.escape(re.sub("<[^>]+>", "", text))}">' if not f.endswith('mp4') else f'<video src="Videos/{f}" poster="Photos/{f[:-4]}.jpg" controls preload="metadata"></video>' for f in files)
    return f'<figure><div class="n{len(files)}">{cells}</div><figcaption>{label("Figure", text)}</figcaption></figure>'


def table(text, head, *rows):
    line = lambda cells, tag: '<tr>' + ''.join(f'<{tag}>{x}</{tag}>' for x in cells) + '</tr>'
    return f'<table><caption>{label("Table", text)}</caption><thead>{line(head, "th")}</thead><tbody>{"".join(line(r, "td") for r in rows)}</tbody></table>'


def hours(round_):
    minutes = round_ * 20480 * 0.05 / 60
    return f'{minutes:.0f} min' if minutes < 90 else f'{minutes / 60:.0f} h'


def curve():
    """The learning curves of the three trainings: how far, and how long."""
    w, h, left, low = 620, 230, 46, 34
    end = LAST['round']
    x = lambda r: left + (w - left - 14) * (r / end) ** 0.5
    y = lambda v: 12 + (h - low - 12) * (1 - v)
    lines = ''.join('<polyline points="' + ' '.join(f'{x(p["round"]):.1f},{y(max(0, p["along"])):.1f}' for p in one) + '"/>' for one in CURVES)
    grid = ''.join(f'<path d="M{left} {y(v)}H{w - 14}"/><text x="{left - 8}" y="{y(v) + 4}" text-anchor="end">{100 * v:.0f} %</text>' for v in (0, .5, 1))
    ticks = ''.join(f'<text x="{x(r):.1f}" y="{h - 10}" text-anchor="{"end" if r == end else "middle"}">{hours(r)}</text>' for r in (1, 3, 10, end))
    return f'<figure><svg viewBox="0 0 {w} {h}" role="img" aria-label="Learning curves">{grid}{ticks}{lines}</svg><figcaption>{label("Figure", "Average distance reached along 30 unseen wires, against simulated practice time (square-root scale). Each line is one training from a new random start.")}</figcaption></figure>'


show = lambda r: (f'{100 * r["finished"]:.0f} %', f'{100 * r["clean"]:.0f} %', f'{r["touches"]:.2f}', f'{r["time"]:.1f} s', f'{r["off"]:.2f} mm')
stage_rows = [(f'{hours(p["round"])}', f'{p["decisions"]:,}', *show(p)) for p in CURVES[0] if p['round'] in (1, 3, 5, 10, 20, 40, LAST['round'])]
compare_rows = [(name[0].upper() + name[1:], {'AI': 'Learned', 'by hand': 'Hand-written'}[who], *show(r)) for name, who, r in COMPARE]
final_rows = [(f'{i}', *show(one[-1])) for i, one in enumerate(CURVES, 1)]
FINDINGS = (WORK / 'findings.html').read_text(encoding='utf-8')
TESTS = (WORK / 'tests.txt').read_text().strip()

body = f'''
<header>
<img class="logo" src="Designs/Logo PreciNeer/lockup-light.svg" alt="PreciNeer">
<h1>PreciNeer: a free browser simulator for precise work with robot arms, from surgery to watchmaking</h1>
<p class="by">The PreciNeer project. Version of 31 December 2026</p>
</header>
<section class="abstract"><h2>Abstract</h2>
<p>Learning to steer a robot arm normally needs a robot, a licence or a powerful computer. PreciNeer is a free simulator that runs in a web browser, with a keyboard or a game controller. It contains four fields. SurgiNeer covers the first three phases of a robot-assisted gallbladder removal, up to the critical view of safety, on a model of the da Vinci Si. Three laboratory tasks cover wire tracing with a Franka Emika Panda, chip placement with a Universal Robots UR3e, and the assembly of watch gears with a two-armed ABB YuMi. All robots move on their published joints and within their published limits. The surgical steps, mistakes and pass criteria are taken from open papers, and every value without a source is named as our own choice. A small neural network learned the wire task by reinforcement learning, inside the same rules that the learner meets; the learner can watch it at three stages of its training and race it. We describe the design, the reason for each choice, and what was measured. The simulator has not been reviewed by a surgeon, a robot maker or an educator, and no study with learners has been done. Its results are practice feedback and not evidence of skill.</p>
</section>

<h2>1. Introduction</h2>
<p>Robot arms do work in which a millimetre matters: they hold instruments in a patient, place parts on a circuit board and assemble small mechanisms. People who want to learn how this feels seldom have access to such a machine. PreciNeer was built to lower that barrier. It opens in a browser, costs nothing, and needs no installation.</p>
<p>The aims were:</p>
<ol><li>real robots, with published joints, lengths and limits, and not invented ones;</li><li>tasks with rules that measure precision in millimetres, touches and time;</li><li>a surgical scenario whose steps, structures and mistakes come from papers, with every exception named;</li><li>free to use, free to run, and with as little personal data as possible;</li><li>a clear line, on the screen itself, between what is published and what is our design.</li></ol>
<p>The last aim shapes the whole project. A simulator looks convincing long before it is correct. For this reason the software and this paper name each approximation.</p>
{figure('The main menu. Each card shows the inside of its level behind the robot that works there.', 'paper-menu.jpg')}

<h2>2. Design decisions</h2>
<p>Table 1 lists the choices that determine the rest, with their reasons.</p>
{table('Main decisions and why they were made.', ('Decision', 'Reason'),
 ('Runs in the browser, with Three.js ' + c('three'), 'Nothing to install and no licence. The learner only needs a link. A game engine would add a large download for features that this project does not use.'),
 ('No server for the simulation', 'All calculations happen on the learner’s computer. The site is a set of files, so it can be hosted free of charge and cannot run up costs.'),
 ('da Vinci Si for surgery ' + c('dvrk'), 'It is the surgical robot for which the research community has published joints, limits and shapes under an open licence, through the da Vinci Research Kit.'),
 ('Gallbladder removal, up to the critical view of safety ' + c('sgaramella', 'gupta23'), 'The operation has a published, checkable goal with three criteria. A simulator can test these, instead of inventing its own idea of success.'),
 ('Stops before anything is clipped or cut', 'The critical view is the decision point of the operation. A smaller scope can be sourced step by step.'),
 ('Panda, UR3e and YuMi for the laboratory', 'Each fits its task: seven joints to follow a bent wire at any angle, a small arm with a common parallel gripper to place chips, and two arms for work that needs a second hand. All three have open models.'),
 ('Own soft-tissue solver, method XPBD ' + c('xpbd'), 'Dissection needs tissue that stretches, tears and separates. General physics libraries for the browser are made for solid bodies. XPBD stays stable at the step sizes that a browser can afford.'),
 ('Keyboard and PS4 controller', 'Everyone has a keyboard. Two analogue sticks are a cheap way to steer several directions at once and to move finely.'),
 ('Phones show explanations only', 'Precise steering needs two hands on real keys or sticks, and the 3D files are large for a mobile connection.'),
 ('Results stay in the browser; an account is optional', 'Practice needs no personal data. Who wants results on several computers can sign in with Google, so that the project never handles a password.'),
 ('Firebase for accounts ' + c('firebase'), 'Its free plan works without a billing account, so it cannot cost money, and it does not pause after a week without visitors.'))}

<h2>3. The simulator</h2>
<h3>3.1 Robots</h3>
<p>Each robot is a chain of links and joints read from a published description: the Si from the da Vinci Research Kit {c('dvrk')}, the Panda and the Robotiq 2F-85 gripper from MuJoCo Menagerie {c('menagerie')}, the UR3e from its maker {c('ur')} and the YuMi from Orebro University {c('yumi')}. Lengths, axes, limits and speed limits were not changed. The link lengths of the Panda also agree with the table of Gaz et al. {c('gaz')}. The shapes were made lighter, so that a browser can load them.</p>
<p>The outer covers of the Si are estimates of the source. We finished them with rounded edges, seams, screws and cables, guided by public photographs. These details are our own design and carry no maker’s name or mark.</p>
{figure('The start screen of a level, with the parts of its robot named. A chosen part lights up and moves, with its real range and top speed.', 'paper-parts-surgery.jpg', 'paper-parts-panda.jpg')}
<h3>3.2 Steering</h3>
<p>The learner steers the tool and the computer works out the joints. This is how such robots are used, and it puts the attention on the task. A second mode turns single joints, to show how much work the computer does. When a joint reaches its limit or cannot follow, the arm stops and the page says so. It never jumps or stretches.</p>
<p>In surgery the shaft of each instrument must always pass through the same point in the abdominal wall, the remote centre. The parallelogram of the real arm guarantees this mechanically, and the model reproduces it.</p>
<h3>3.3 Soft tissue</h3>
<p>The gallbladder, its duct and artery and the tissue around them are points joined by constraints, solved with XPBD {c('xpbd')}. Strands and fat break when they are cut, burned or pulled too far. Stiffness and tearing length were tuned by eye, because we found no source for them.</p>
<h3>3.4 Picture and speed</h3>
<p>Light bounces between surfaces, which is too slow to calculate live. A program works this out once for the operating room, for bright and dimmed light, and stores it in the room file. Living tissue, gap shadows, reflections and a soft background are drawn live. When the picture takes longer than 22 ms, the page lowers the graphics by itself, because steady movement matters more for steering than detail does.</p>
<h3>3.5 Look</h3>
<p>All pages share one dark, blue-grey theme with large, calm surfaces, because the learner looks at a screen for a long time and the work itself should be the brightest thing on it. Orange is kept for hints and mistakes, so that a warning is never mistaken for decoration. The logo is a robot arm that stands as the letter P and holds a point of light, which stands for precision. The typeface is Instrument Sans.</p>

<h2>4. SurgiNeer: the surgical field</h2>
<h3>4.1 Scenario</h3>
<p>The case is a robot-assisted laparoscopic cholecystectomy on a gallbladder without inflammation. This is the easiest form, chosen so that a beginner can learn the anatomy first. The critical view cannot always be reached: in one series this happened in about one of six cases {c('nassar')}. For this reason “Stop, ask for help” is accepted as a safe ending, although it does not count as reaching the view. A few steps, such as putting in the instruments while watching from inside, are our own; <code>STEPS.md</code> marks each of them.</p>
{table('The three phases, with their sources.', ('Phase', 'What the learner does', 'Source'),
 ('1. Access', 'Checks the position, opens the abdomen at the navel under sight, places the camera port, fills with gas to 12 mmHg, looks inside, places the other ports in view, tilts the table, docks the robot, inserts the instruments', c('gupta23', 'shapera', 'schertz', 'choi', 'seif', 'guptajain', 'schraibman')),
 ('2. Exposure', 'With an automated assistant that lifts the gallbladder: grips its neck, opens the triangle at the front and at the back, points at five landmarks, pauses', c('gupta23', 'guptajain', 'schraibman')),
 ('3. Critical view', 'Opens the peritoneum, clears fat in small bites with the hook, frees the lower third of the gallbladder, checks from both sides, confirms with a picture', c('gupta23', 'sgaramella', 'machado')))}
{figure('Phases 1, 2 and 3 in play.', 'paper-phase1.jpg', 'paper-phase2.jpg', 'paper-phase3.jpg')}
<h3>4.2 Room, patient and anatomy</h3>
<p>The room follows a published template for a robotic operating room, 8.18 × 8.74 m {c('va')}. It is not a scan of a real room. The template puts the robot at the patient’s feet. We put it over the right shoulder, because the papers on this operation do {c('shapera', 'schertz')}. No free paper gives a full port plan for the Si with separate ports, so the plan follows one for the newer Xi {c('shapera')}. The left hand holds Maryland forceps and the right hand a hook, as reported for the Si {c('dughayli')}. The room is bright while the learner prepares, and dims when the robot is in use, so that the light leads to the work.</p>
<p>The patient is a computer-made man {c('makehuman')}, not a real person. The organs come from BodyParts3D {c('bp3d')}. That atlas has no cystic artery, so this one comes from the HuBMAP library {c('hubmap')} and was fitted to the other body by us. A study of donor bodies served as the guide for its size {c('memar')}. The lymph node, the fat and the groove of the liver are our own models.</p>
{figure('The operating room while preparing, and with the robot in use.', 'paper-room.jpg', 'paper-room-dim.jpg')}
<h3>4.3 Mistakes and injuries</h3>
<p>Most wrong moves are not blocked. They have the result that the papers describe: traction in the wrong direction lines up the cystic duct with the main duct, hard pulling tears the duct, and a long burst of current near the duct injures it {c('gupta23', 'guptajain', 'machado')}. Five injuries count as critical: to the common bile duct, the common hepatic duct, the right hepatic artery, the bowel, or a large vessel. How far heat reaches, how fast tissue bleeds and which force tears it are our values, because we found no source.</p>
<h3>4.4 Result</h3>
<p>A case passes when the critical view is confirmed, without a critical injury, within 20 minutes. This is a design rule and not a validated standard. The report shows the three published criteria, and the steps, mistakes and hints of each phase. Each result carries the version of its rules, so that results under different rules are never compared.</p>
{figure('The report at the end of a case. The case shown was played by a script for the demo video.', 'paper-result.jpg')}

<h2>5. The laboratory fields</h2>
{table('The three laboratory tasks.', ('Task', 'Robot', 'Measured', 'Why this limit'),
 ('Wire tracing', 'Franka Emika Panda, 855 mm reach, repeatability 0.1 mm ' + c('panda'), 'Touches, time in contact, time, distance from the middle of the ring', 'Wire length, its five pieces, the 20 mm ring and the measures follow a published test ' + c('varga') + '. The bends are ours'),
 ('Chip placement', 'UR3e, repeatability 0.03 mm ' + c('ur') + ', with a Robotiq 2F-85 ' + c('robotiq'), 'Error of each chip in millimetres and degrees, overhang of its pins, drops', 'Chip sizes and pads from the maker’s drawings ' + c('ti') + '. A pin may be off its pad by 25 % of its width, from an old NASA standard for soldered joints ' + c('nasa')),
 ('Watch gears', 'ABB YuMi, two arms, repeatability 0.02 mm ' + c('abb'), 'Wheels in place, wheels that stand on a pin or on teeth, slips, drops, hands too close', 'The maker names watches as a use ' + c('abb') + '. The wheels, 80/10 × 75/10 teeth, turn 60 to 1, as from seconds to minutes. Sizes and limits are ours'))}
<p>In all three tasks the parts resist: the ring cannot pass through the wire, a chip is pushed by the fingers, and a wheel stands on the teeth of its neighbour until it is turned. In the watch gears one hand must hold the plate while the other works, and the hands change roles between wheels. This makes the second arm necessary and not a decoration.</p>
{figure('Wire tracing, chip placement and watch gears. The small picture gives the view that the task needs, for example along the wire.', 'paper-wire.jpg', 'paper-chips.jpg', 'paper-gears.jpg')}

<h2>6. An AI that learns the wire task</h2>
<h3>6.1 Why, and why here</h3>
<p>Reinforcement learning is a common way to teach robots movements that are hard to write down. In PreciNeer it has two purposes: the learner sees how a machine learns the same task, from helpless to skilled, and gets an opponent. Wire tracing was chosen because its rules give a clear reward at every moment and because the task has no patient. We did not use it in the surgical field: an AI there would suggest a correctness that nobody has checked.</p>
<h3>6.2 Method</h3>
<p>The AI meets the same rules, the same top speeds (4 cm/s and 0.45 rad/s) and the same easing of the controls as the learner. The code is shared, not copied. The training leaves out the arm and moves only the ring, which makes it fast enough for a laptop. In the level the finished AI steers the full arm with seven joints.</p>
{table('The learning problem.', ('Part', 'Choice', 'Reason'),
 ('Senses, 24 numbers', 'The wire at 0, 10, 20 and 35 mm ahead, the direction of the ring and its error, its own speeds, the gap to the wire', 'Everything is seen from the ring. A new wire therefore looks familiar'),
 ('Actions, 5 numbers', 'Left-right, up-down, near-far, turn, tilt, 20 times a second', 'The sixth control only turns the ring in its own plane at the start'),
 ('Reward', '+100 per metre of progress, +3 at the end, −0.15 × (distance/8.75 mm)², −0.03 × angle, −3 per touch, −0.3 while touching, −0.02 per decision', 'Progress alone would teach it to scrape along the wire. A touch must cost more than the time that it saves'),
 ('Wires', 'A new random wire for each try. The level’s own wire is never used', 'So that it learns to trace wires, not to repeat one path'),
 ('Frame times', '2 to 5 pictures per decision, at random', 'Computers draw at different speeds'),
 ('Network', '24-32-32-5, tanh, 2,021 weights; a second one for the value', 'Small enough to run in a browser without any library'),
 ('Algorithm', 'PPO ' + c('ppo') + ' with generalized advantage estimation ' + c('gae') + ': discount 0.98, λ 0.95, clip 0.2, up to 6 passes, batches of 512, Adam from 3 × 10⁻⁴', 'A standard, robust method for continuous actions. Written in plain JavaScript, so it uses the simulator itself'))}
<h3>6.3 Results</h3>
<p>We trained three times from different random starts, with {LAST["decisions"]:,} decisions each, in 80 rounds of 20,480. This equals {hours(LAST["round"])} of practice in real time.</p>
{curve()}
{table('The first training on 30 unseen wires. Clean: finished without a touch. The time counts from the start of the wire; a run was stopped after 40 seconds.', ('Practice', 'Decisions', 'Finished', 'Clean', 'Touches', 'Time', 'Off the middle'), *stage_rows)}
{table('The three trainings at their end, on the same 30 wires.', ('Training', 'Finished', 'Clean', 'Touches', 'Time', 'Off the middle'), *final_rows)}
<p>We compared the first network with a simple controller written by hand, which moves to a point 6 mm ahead on the wire. Both saw 100 new wires, also with errors in the sensed position (standard deviation in each direction) and with a delay before the commands reach the ring. Neither was made for such troubles.</p>
{table('Learned and hand-written control on 100 unseen wires, and on the wire of the level.', ('Condition', 'Control', 'Finished', 'Clean', 'Touches', 'Time', 'Off the middle'), *compare_rows)}
{FINDINGS}
{figure('A race: the learner steers the metal ring, the AI the blue one. Right: how the start screen explains the training.', 'paper-race.jpg', 'paper-ai.jpg')}

<h2>7. Help for the learner</h2>
<ul><li><b>Start screen.</b> Each level begins in a quiet studio with the robot. The task, the parts, the measures and the controls each have their own tab, so that only one text is open at a time.</li><li><b>Guide.</b> A demo video, the steps, and what each key does. The videos are filmed in the simulator, so they show what the learner will see.</li><li><b>Hints only on request.</b> The first hint is in words, the second shows the place. Hints are counted. This leaves the learner time to think.</li><li><b>Controls on the screen.</b> The keys that work now stand at the bottom of the picture. The page notices by itself whether a keyboard or a controller is in use and shows the right names.</li><li><b>Sound and voice.</b> Sounds are made by our own code from tones and noise, so there is nothing to license. Every spoken text is also on the screen.</li></ul>
{figure('The guide of a level, and the controls as a PS4 controller shows them.', 'guide-page.jpg', 'controller-surgery.jpg')}

<h2>8. Verification</h2>
<p>These are checks of the software. They do not show that the simulator teaches well, nor that it matches a real robot or a real patient.</p>
{table('What was checked.', ('Check', 'Result'),
 ('Automatic tests of rules, geometry, input and learning', TESTS),
 ('Si: distance of the shaft from the remote centre, 500 random poses', 'Within 0.01 mm'),
 ('Si: tip position against the controller model of the research kit, 500 random poses', 'Within 0.1 mm. This compares two published models'),
 ('Ports on the patient’s skin', 'Within 1 cm'),
 ('Each level played from start to end by a script', 'All finish. Three chips placed 0.02 to 0.08 mm off'),
 ('Middle time between two pictures, 1440 × 810 at pixel ratio 1.5, Intel UHD', '6 ms on the start screen, 12 to 18 ms in the room, 18 ms at the console'),
 ('The same on an NVIDIA RTX 5060 Laptop', '6 ms everywhere, with fine graphics'),
 ('Rules that protect accounts', '16 of 16 checks, with Firebase’s local test services'),
 ('PS4 controller, played by one person', 'Phase 1 finished; phases 2 and 3 opened. Watch gears tried for under a minute'))}

<h2>9. Limitations</h2>
<ul><li>No surgeon has reviewed the steps. Checking papers is not clinical validation.</li><li>No study with learners was done. Whether practice here helps with a real robot is unknown. A study would first need ethics approval.</li><li>The robots are exact. Their real errors, forces, bending and weight are not modelled, and arms can pass through each other.</li><li>The speed of bleeding, the spread of heat, and the stiffness and strength of tissue are tuned by eye.</li><li>The port plan comes from a different robot, and the artery from a different body than the other organs.</li><li>The AI knows exactly where the wire is and saw no arm in its training. The result says nothing about a real Panda.</li><li>Speed was measured on one laptop with a fast processor. Slower computers, real phones and browsers other than Edge were not tested.</li><li>Wire tracing and chip placement were not yet played with a real controller, and sign-in was not tested with a real account.</li></ul>

<h2>10. Conclusion</h2>
<p>PreciNeer shows that four precise robot tasks, one of them surgical, can run in a browser on published robot data and free tools. A small network can learn one of these tasks on a laptop, inside the same rules that a person meets. The most useful next steps are a review by a surgeon, a test on slower computers, and then a study with learners.</p>

<h2 id="videos">Videos</h2>
{figure('Demo of the surgical field.', 'guide-surgery.mp4')}
{figure('Demos of wire tracing, chip placement and watch gears.', 'guide-wire.mp4', 'guide-chips.mp4', 'guide-gears.mp4')}

<h2>Code, data and licences</h2>
<p>Our code is under the MIT licence. Robot models, organs, patient, fonts and libraries keep their own licences; the credits page of the simulator and <code>SOURCES.md</code> name each of them. The training can be repeated with <code>tools/train-wire.js</code> and the comparison with <code>tools/compare-wire.js</code>. PreciNeer is not connected to Intuitive Surgical, Franka, Universal Robots, Robotiq or ABB.</p>
'''

links = lambda t: re.sub(r'(https?://\S+)$', r'<a href="\1">\1</a>', t)
refs = '<h2>References</h2><ol class="refs">' + ''.join(f'<li id="ref-{n}">{links(REFS[n])}</li>' for n in used) + '</ol>'
css = '''
body{font:17px/1.6 Georgia,"Times New Roman",serif;color:#1a1e27;background:#fff;max-width:860px;margin:0 auto;padding:48px 28px 96px}
header{text-align:center;margin-bottom:32px}.logo{width:230px;margin:0 auto 26px}h1{font-size:31px;line-height:1.25;margin:0 auto 12px;max-width:24em;text-wrap:balance}.by{color:#4c5466;margin:0}
h2{font-size:22px;margin:44px 0 10px}h3{font-size:18px;margin:26px 0 6px}p{margin:0 0 13px}li{margin-bottom:5px}a{color:#17616d}
.abstract{padding:0 38px;font-size:16px}.abstract h2{font-size:17px;text-align:center;margin:0 0 6px}
figure{margin:26px 0;break-inside:avoid}figure>div{display:grid;gap:8px}figure .n2{grid-template-columns:1fr 1fr}figure .n3{grid-template-columns:repeat(3,1fr)}
img,video,svg{display:block;width:100%;height:auto}figcaption,caption{font-size:15px;line-height:1.45;color:#3b4252;text-align:left}figcaption{margin-top:8px}caption{margin-bottom:7px;caption-side:top}
table{width:100%;border-collapse:collapse;font-size:15px;line-height:1.45;margin:22px 0;border-top:1.5px solid #1a1e27;border-bottom:1.5px solid #1a1e27}th,td{text-align:left;vertical-align:top;padding:6px 14px 6px 0}thead{border-bottom:1px solid #1a1e27}tr{break-inside:avoid}
svg text{font:13px Georgia,serif;fill:#3b4252}svg path{stroke:#c9ced8;fill:none}svg polyline{fill:none;stroke:#17616d;stroke-width:2;stroke-linejoin:round}
.refs{font-size:15px;line-height:1.45;overflow-wrap:anywhere}code{font-size:.88em}
@media(max-width:640px){.abstract{padding:0}figure .n2,figure .n3{grid-template-columns:1fr}table{display:block;overflow-x:auto}}
@media print{body{font-size:10.5pt;max-width:none;padding:0}figure:has(video),#videos{display:none}h2,h3{break-after:avoid}}'''
page = f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PreciNeer: a free browser simulator for precise work with robot arms</title><style>{css}</style></head><body>{body}{refs}</body></html>'
(OUT / 'Documentation.html').write_text(page, encoding='utf-8')
media = re.findall(r'(?:src|poster)="([^"]+)"', page)
print('missing:', [m for m in media if not (OUT / m).exists()], 'not cited:', [n for n in REFS if n not in used])
