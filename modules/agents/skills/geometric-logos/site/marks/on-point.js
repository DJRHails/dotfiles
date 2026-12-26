import { shatter } from "../engine/shatter.js";
import hound from "./standing-hound.js";

/** Cracks both standing hounds share: every one but the two in the lifted foreleg. */
export const cracks = {
  jawline: { between: [[694, 214], [782, 280]] },
  brow: { between: [[803, 216], [800, 276]] },
  blade: { between: [[520, 384], [712, 486]] },
  elbow: { between: [[590, 607], [654, 588]] },
  girth: { between: [[592, 604], [562, 420]] },
  forearm: { between: [[654, 590], [640, 640]] },
  flank: { between: [[425, 507], [465, 383]] },
  haunch: { along: "farThigh", near: [370, 468] },
  stifle: { along: "nearThigh", near: [342, 492] },
  hock: { between: [[209, 714], [277, 699]] },
  farHock: { between: [[330, 730], [395, 677]] },
  dock: { between: [[246, 560], [271, 545]] },
};

export const planes = {
  skull: { at: [745, 215], tone: 0.72 },
  muzzle: { at: [840, 250], tone: 1 },
  neck: { at: [660, 350], tone: 0.56 },
  shoulder: { at: [650, 520], tone: 0.86 },
  ribs: { at: [520, 480], tone: 0.44 },
  loin: { at: [410, 430], tone: 0.72 },
  haunch: { at: [390, 540], tone: 0.32 },
  thigh: { at: [310, 560], tone: 0.6 },
  tail: { at: [220, 640], tone: 0.44 },
  pastern: { at: [225, 780], tone: 0.44 },
  farPastern: { at: [385, 800], tone: 0.32 },
  farForeleg: { at: [620, 720], tone: 0.32 },
  foreleg: { at: [700, 640], tone: 1 },
};

export const theme = { paper: "#0d1b1e", ink: "#e2f7f1", guide: "#ff7a59" };

export default shatter({
  ...hound,
  id: "on-point",
  title: "On point",
  logic: "The hound has found something and points without touching it, so the light falls on the muzzle and the lifted paw. Every crack runs between two joints, such as elbow to withers, or carries the curve of a thigh on up through the body.",
  theme,
}, {
  seam: 7,
  cracks: { ...cracks, wrist: { between: [[711, 672], [747, 668]] } },
  planes: { ...planes, paw: { at: [710, 715], tone: 1 } },
});
