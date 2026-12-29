<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/lockup-dark.svg">
  <img src="public/brand/lockup-light.svg" alt="SurgiNeer" width="360">
</picture>

A free, browser-based simulator for learning robot-assisted gallbladder removal. It is an early version: you can walk the operating room and move the robot. The operation itself is still being built.

**No surgeon has reviewed this project.** It is not clinical training, and a score will be practice feedback, not proof of skill.

## Run it

Needs [Node.js](https://nodejs.org).

```
npm install
npm run dev
```

Then open `theatre.html` at the address it prints. Run the tests with `npm test`.

## More

- [SOURCES.md](SOURCES.md): where the data, models and facts come from, and what is our own design.
- [PROGRESS.md](PROGRESS.md): what is done and what comes next.

The code is under the [MIT License](LICENSE). SurgiNeer is not connected to Intuitive Surgical, the maker of the da Vinci robot.
