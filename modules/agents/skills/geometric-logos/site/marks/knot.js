// Six equal rings on a hexagon. Centre distance equals ring radius, so all pass through the
// middle. Each strand that passes under stops on a circle concentric with the ring above it.
import { rotated } from "../engine/construct.js";

const CENTRE = [150.5, 178.5];
const RADIUS = 62;
const HALF_BAND = 7.6;
const GAP = 6;

const curves = {};
for (let i = 0; i < 6; i++) {
  const centre = rotated([CENTRE[0], CENTRE[1] - RADIUS], 60 * i, CENTRE);
  curves[`ring${i}`] = { centre, r: RADIUS };
  curves[`outer${i}`] = { concentric: `ring${i}`, grow: HALF_BAND };
  curves[`inner${i}`] = { concentric: `ring${i}`, grow: -HALF_BAND };
  curves[`haloOut${i}`] = { concentric: `outer${i}`, grow: GAP };
  curves[`haloIn${i}`] = { concentric: `inner${i}`, grow: -GAP };
}

// Ring 0 is at the top and numbering runs clockwise. These five strands plus their
// half-turn copies, and the S through the middle, are the whole weave.
const strands = [
  {
    name: "top arc",
    outline: [["+inner0", [203.4, 134.3]], ["+haloOut2", [216.3, 134.7]], ["-outer0", [97.8, 71.6]], ["+haloOut5", [115.4, 74.1]]],
  },
  {
    name: "upper-left arc",
    outline: [["+inner5", [137.8, 111.2]], ["+haloOut1", [145.4, 99.7]], ["-outer5", [32.1, 170.6]], ["+haloOut4", [42.6, 156.7]]],
  },
  {
    name: "upper-right arc",
    outline: [["+inner1", [215.5, 200.6]], ["+haloOut3", [221.4, 213.6]], ["-outer1", [216.9, 79.4]], ["+haloOut0", [223.4, 96]]],
  },
  {
    name: "upper-left inner arc",
    outline: [["+inner0", [97.5, 98.6]], ["-haloIn5", [83.8, 101.1]], ["-outer0", [137.5, 184.1]], ["+haloOut1", [131.2, 167.8]]],
  },
  {
    name: "right inner arc",
    outline: [
      ["-outer2", [157.3, 158.9]],
      ["-haloIn1", [160.5, 165.5]],
      ["+haloOut3", [170.3, 167.1]],
      ["+inner2", [244.5, 173.1]],
      ["-haloIn1", [251, 159.1]],
    ],
  },
];

const halfTurn = ({ name, outline }) => ({
  name: `${name}, turned`,
  outline: outline.map(([ref, node]) => [
    ref.replace(/\d$/, (i) => (Number(i) + 3) % 6),
    rotated(node, 180, CENTRE),
  ]),
});

const s = {
  name: "S strand",
  outline: [
    ["-outer1", [143.9, 181.7]],
    ["+inner4", [108, 264.6]],
    ["-haloIn3", [117, 275.2]],
    ["-outer4", [158.8, 177.2]],
    ["+inner1", [193.6, 94]],
    ["-haloIn0", [184.5, 82.2]],
  ],
};

export default {
  id: "knot",
  title: "Six-ring knot",
  logic: "Six equal rings sit on a hexagon whose radius equals the ring radius, so every ring passes through the middle. Each strand that goes under ends on a circle offset from the ring above it, which keeps every gap the same width.",
  view: [0, 28, 301, 301],
  theme: { paper: "#f1eff1", ink: "#2b2b2b", guide: "#d1495b" },
  curves,
  shapes: [s, ...strands, ...strands.map(halfTurn)],
};
