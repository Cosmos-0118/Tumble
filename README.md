<div align="center">

<img src="docs/images/hero.png" alt="Tumble: balls rolling through ramps, bumpers, funnels and a duplicator ring" width="100%" />

<br />

# Tumble

**A tiny Rube Goldberg sandbox that plays music.**
Drop colored balls, build ramps and bumpers, and listen to the chain reactions.

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-FF4154?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Matter.js](https://img.shields.io/badge/physics-Matter.js-4B5563?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

[Features](#features) ·
[Getting started](#getting-started) ·
[How it works](#how-it-works) ·
[Project layout](#project-layout)

</div>

---

## Why Tumble

Watching a ball bounce down a ramp is oddly calming. Hearing it ring out a note every time it hits something is better. Tumble is a small, no-setup sandbox for exactly that: build a contraption, drop some balls in, and let it play itself.

- **Nothing to install or sign up for.** It runs entirely in the browser.
- **Every collision makes a sound.** Hits are mapped to a pentatonic scale, so whatever you build sounds pleasant.
- **Built for touch and mouse.** The canvas fills the screen and the toolbar scrolls on small phones.

## Features

|                           |                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ball**                  | Drop a ball exactly where you click or tap. Pick _Normal_, _Bouncy_ or _Perfect_ (a ball that never loses energy). Up to 250 balls at once. |
| **Ramp**                  | Drag to draw a ramp at any angle and length.                                                                                                |
| **Bumper**                | A fixed round bumper that bounces balls away.                                                                                               |
| **Funnel**                | A V-shaped guide that collects balls and drops them through the middle.                                                                     |
| **Spinner**               | A bar that spins constantly and flicks balls as they pass.                                                                                  |
| **Dup**                   | A duplicator ring. Drag to size it, or use the size slider. Balls falling through the green arc split in two.                               |
| **Select, Rotate, Erase** | Move, rotate or remove anything you have placed. Multi-part objects such as funnels and rings move as one.                                  |
| **Rain**                  | Drops a burst of balls across the top of the screen.                                                                                        |
| **Clear / Reset**         | _Clear_ removes the balls and keeps your build. _Reset_ removes everything.                                                                 |
| **Live sound**            | A Web Audio synth with a compressor, so busy scenes stay clean. Hard impacts and crowded corners set off a burst of particles.              |

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/Cosmos-0118/Tumble.git
cd Tumble
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

| Script            | What it does                 |
| ----------------- | ---------------------------- |
| `npm run dev`     | Start the dev server         |
| `npm run build`   | Build the production bundle  |
| `npm run preview` | Preview the production build |
| `npm run lint`    | Run ESLint                   |
| `npm run format`  | Format with Prettier         |

### Deploying

Tumble builds with [Nitro](https://nitro.build), which picks the right output for the host automatically. On Vercel, the included `vercel.json` installs with `npm ci` and builds with `npm run build`, so importing the repository is all you need.

## How it works

The simulation lives outside React. [Matter.js](https://brm.io/matter-js/) runs the physics and draws to a canvas that always matches the window size, so pointer positions map straight onto the world. A small hook, `useSandbox`, connects the engines to the toolbar and counters.

- **Physics** (`physics-engine.ts`): creates the world, places parts, handles pointer input and rebuilds the walls when the window resizes.
- **Audio** (`audio-engine.ts`): turns collisions into short oscillator tones on a pentatonic scale, batched so a pile-up does not flood the audio thread.
- **UI** (`components/`): the toolbar, the ball and part counters and the help hint.

More detail is in [`docs/architecture.md`](docs/architecture.md).

## Project layout

```
src/
├── features/sandbox/     physics engine, audio engine, toolbar, HUD and hooks
├── components/ui/        shared shadcn/ui components
├── core/                 config and error handling
└── routes/               TanStack Router pages (home, terms, privacy)
docs/                     architecture, setup guide and README images
```

## License

[MIT](LICENSE)
