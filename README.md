<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/precineer/lockup-dark.svg">
  <img src="public/brand/precineer/lockup-light.svg" alt="PreciNeer" width="360">
</picture>

A free, browser-based simulator for precise work with robot arms. It is an early version.

- **SurgiNeer, surgery:** robot-assisted gallbladder removal up to the critical view of safety. Three phases can be played. Every field gives a result at the end, saved in your browser. Signing in with Google is optional.
- **Wire tracing:** guide a ring along a bent wire with a Franka Emika Panda. It counts touches, time and distance from the middle. An AI taught itself the same task by reinforcement learning: watch it at three stages of its practice, or race it.
- **Chip placement:** set three chips on a circuit board with a UR3e and a Robotiq 2F-85 gripper. It measures how far each chip and its pins are off.
- **Watch gears:** set three wheels on their pins with the two-armed ABB YuMi. One hand holds the holder while the other works. It counts wheels that stood on a pin or on teeth, slips, drops, and hands that came too close.

It works with a keyboard and mouse, or a PS4 controller, and shows the keys of the one in use. Every level has a guide with a demo video. Phones show the explanations and the demos only.

**No surgeon has reviewed this project.** It is not clinical training, and a result is practice feedback, not proof of skill.

**Open it: https://adhamsherif67a.github.io/SURGINEER-ROBOT-SIMULATOR/**

## Run it

Needs [Node.js](https://nodejs.org).

```
npm install
npm run dev
```

Then open the address it prints. Run the tests with `npm test`.

## Windows program

**Download: https://github.com/adhamsherif67A/SURGINEER-ROBOT-SIMULATOR/releases/latest**

The same simulator in its own window. It works without internet and picks the faster graphics chip of a laptop by itself. To make `PreciNeer-Setup.exe`: `npm run build`, copy `dist` to `desktop/site`, then in `desktop` run `npm ci` and `npm run build`. The result is in `desktop/dist`.

To publish a new version: raise `version` in `desktop/package.json`, commit, and push a tag with the same number, such as `v1.0.1`. GitHub builds the installer, installs and starts it as a test, and puts it on the Releases page.

## More

- [SOURCES.md](SOURCES.md): where the data, models and facts come from, and what is our own design.
- [PROGRESS.md](PROGRESS.md): what is done and what comes next.

The code is under the [MIT License](LICENSE). The robot models keep their [own licences](public/lab/licences.txt). This project is not connected to the makers of the robots: Intuitive Surgical, Franka, Universal Robots, Robotiq and ABB.
