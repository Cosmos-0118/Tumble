import type { ToolInfo } from "./types";

export const PENTATONIC = [
  130.81, 146.83, 164.81, 196.0, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33,
  659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0, 2349.32, 2637.02,
  3135.96, 3520.0,
];

export const BALL_COLORS = ["#ff6fae", "#5ee4ff", "#ffd166", "#a6f56a", "#c39bff", "#ff9a5e"];

export const MAX_BALLS = 250;

export const TOOLS: ToolInfo[] = [
  { id: "ball", label: "Ball", hint: "Spawn balls" },
  { id: "ramp", label: "Ramp", hint: "Place ramps" },
  { id: "bumper", label: "Bumper", hint: "Bounce balls" },
  { id: "funnel", label: "Funnel", hint: "Guide balls" },
  { id: "spinner", label: "Spinner", hint: "Rotate on impact" },
  { id: "duplicator", label: "Dup", hint: "Split balls" },
  { id: "select", label: "Select", hint: "Select objects" },
  { id: "rotate", label: "Rotate", hint: "Rotate objects" },
  { id: "erase", label: "Erase", hint: "Remove objects" },
];
