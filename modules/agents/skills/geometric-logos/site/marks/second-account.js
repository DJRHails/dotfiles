import { resolveCurves } from "../engine/construct.js";
import { shatter } from "../engine/shatter.js";
import onPoint, { cracks, planes } from "./on-point.js";
import hound from "./standing-hound.js";

const WATER = 854;

/** The hound the water shows: the same animal, with its lifted foreleg on the ground. */
const outline = hound.shapes[0].outline;
const lifted = outline.findIndex(([edge]) => edge === "forearmTop");
const planted = {
  ...hound,
  curves: { ...hound.curves, plantedPaw: { centre: [726, 850], r: hound.curves.forePaw.r } },
  shapes: [{
    name: "hound",
    outline: [
      ...outline.slice(0, lifted),
      ["line", [710, 785]],
      ["line", [727, 825]],
      ["+plantedPaw", [751, 850]],
      ["ground", [703, 850]],
      ["line", [680, 785]],
      ...outline.slice(outline.findIndex(([, node]) => node[0] === 641)),
    ],
  }],
};
const account = shatter(planted, { seam: 7, cracks, planes: { ...planes, foreleg: { at: [672, 700], tone: 1 } } });

const flip = ([x, y]) => [x, 2 * WATER - y];
const curves = Object.fromEntries(Object.entries(resolveCurves(account.curves)).map(([name, curve]) => [
  `${name}Below`,
  curve.type === "circle" ? { centre: flip(curve.c), r: curve.r } : { from: flip(curve.from), to: flip(curve.to) },
]));
const flipEdge = (edge) =>
  edge === "line" ? edge : `${edge.replace(/^[+-]/, (turn) => (turn === "+" ? "-" : "+"))}Below`;
const reflection = account.shapes.map(({ name, tone, outline: edges }) => ({
  name: `${name}Below`,
  tone: tone * 0.45,
  outline: edges.map(([edge, node]) => [flipEdge(edge), flip(node)]),
}));

export default {
  ...onPoint,
  id: "second-account",
  title: "Second account",
  view: [-306, WATER - 780, 1560, 1560],
  logic: "The hound and its reflection are the same drawing turned over at the ground line, except for one leg: the hound has a forepaw in the air, and the hound in the water has it on the ground.",
  theme: { paper: "#0e1628", ink: "#dde8ff", guide: "#ff9d5c" },
  curves: { ...onPoint.curves, ...curves },
  shapes: [...onPoint.shapes, ...reflection],
};
