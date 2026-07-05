import type { ToolInfo } from "./types";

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
