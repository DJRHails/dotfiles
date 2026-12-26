// Radii run 3 : 4 : 12 (lobes, under-edges, veins).
import { rotated } from "../engine/construct.js";

const UNIT = 18;
const LOBE = 3 * UNIT;
const EDGE = 4 * UNIT;
const VEIN = 12 * UNIT;
const HALF_STEM = 5;
const GAP = 6;

const AXIS = 100;
const NECK = 150; // height at which the veins run upright, into the stem
const EDGE_LIFT = 10;
const RIGHT_VEIN = [AXIS + HALF_STEM + VEIN, NECK];

/** One half of the leaf; `side` is -1 for left and 1 for right. */
const half = (name, side) => ({
  [`${name}Lobe`]: { centre: [AXIS + side * 46, 85], r: LOBE },
  [`${name}Vein`]: { centre: [AXIS + side * (HALF_STEM + VEIN), NECK], r: VEIN },
  [`${name}VeinFar`]: { concentric: `${name}Vein`, grow: -GAP },
  [`${name}Edge`]: { centre: [AXIS + side * (HALF_STEM + GAP + EDGE), NECK - EDGE_LIFT], r: EDGE },
});

const blade = (name, side) => {
  const [onward, back] = side > 0 ? ["+", "-"] : ["-", "+"];
  return {
    name: `${name} blade`,
    outline: [
      [`${onward}${name}VeinFar`, [AXIS + side * 47, 31]],
      [`${onward}${name}Lobe`, [AXIS + side * 98, 69], { round: 4 }],
      [`${back}${name}Edge`, [AXIS + side * 13, NECK - 28], { round: 0.8 }],
    ],
  };
};

export default {
  id: "ginkgo",
  title: "Ginkgo leaf",
  logic: "One half is mirrored: the lobes, under-edges and veins are circles with radii in the ratio 3 : 4 : 12. The stem is the right-hand vein circle carried on downwards beside a second circle with the same centre, so the leaf flows into the stem.",
  view: [-15, 3, 230, 230],
  theme: { paper: "#123c4a", ink: "#ffd34d", guide: "#ff8f7a" },
  curves: {
    ...half("left", -1),
    ...half("right", 1),
    stemBack: { concentric: "rightVein", grow: 2 * HALF_STEM },
    foot: {
      from: rotated([AXIS - 16, NECK], -15, RIGHT_VEIN),
      to: rotated([AXIS + 16, NECK], -15, RIGHT_VEIN),
    },
  },
  shapes: [
    blade("left", -1),
    blade("right", 1),
    {
      name: "middle and stem",
      outline: [
        ["+leftLobe", [AXIS, 57]],
        ["+rightLobe", [140, 32]],
        ["-rightVein", [111, 206]],
        ["foot", [103, 208]],
        ["+stemBack", [96, NECK]],
        ["-leftVein", [60, 32]],
      ],
    },
  ],
};
