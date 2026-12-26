// Every radius is a multiple of 11: caps 4, leaves 5, sides 10, diagonals 30.
import { rotated } from "../engine/construct.js";

const CAP = 44;
const LEAF = 55;
const SIDE = 110;
const DIAGONAL = 330;
const GAP = 6;

const MIDDLE = [100, 162];
const HALF_WIDTH = 50;
const HALF_BAND = 15;
const SLANT = 42;

const CROWN = [100, 128];
const CROWN_RADIUS = 79;
const TURN = 32;

/** A point given as an offset from the middle of the fruit. */
const at = (dx, dy) => [MIDDLE[0] + dx, MIDDLE[1] + dy];

const curves = {
  right: { centre: at(HALF_WIDTH - SIDE, 0), r: SIDE },
  left: { centre: at(SIDE - HALF_WIDTH, 0), r: SIDE },
  top: { tangentTo: ["left", "right"], r: CAP, near: at(0, -25) },
  bottom: { tangentTo: ["left", "right"], r: CAP, near: at(0, 25) },
  collar: { concentric: "top", grow: GAP },
};

// One circle turned to four positions about the middle; each groove is the band between its offsets.
const grooves = { upperLeft: -SLANT, upperRight: SLANT, lowerRight: 180 - SLANT, lowerLeft: SLANT - 180 };
for (const [name, turn] of Object.entries(grooves)) {
  const centre = rotated(at(0, DIAGONAL - HALF_BAND), turn, MIDDLE);
  curves[`${name}In`] = { centre, r: DIAGONAL - GAP / 2 };
  curves[`${name}Out`] = { centre, r: DIAGONAL + GAP / 2 };
}

// Seven equal circles step round the crown. Each leaf is the lens shared by the circles either side.
for (let i = 0; i < 7; i++) {
  const centre = rotated([CROWN[0], CROWN[1] - CROWN_RADIUS], TURN * (i - 3), CROWN);
  curves[`crown${i}`] = { centre, r: LEAF };
}

const leaf = (i) => {
  const near = (dx, dy) => rotated([CROWN[0] + dx, CROWN[1] + dy], TURN * (i - 3), CROWN);
  return {
    name: `leaf ${i}`,
    outline: [
      [`+crown${i + 1}`, near(0, -103)],
      [`+crown${i - 1}`, near(10, -45)],
      ["-collar", near(-10, -45)],
    ],
  };
};

export default {
  id: "pineapple",
  title: "Pineapple",
  logic: "Seven equal circles turn about one point in 32 degree steps, and each leaf is the lens where two of them overlap. The skin is one large circle turned to four positions, cut as grooves of the same width as the gap under the crown.",
  view: [-26, 3, 252, 252],
  theme: { paper: "#ff9fb2", ink: "#0b2e22", guide: "#a3214f" },
  curves,
  shapes: [
    ...[1, 2, 3, 4, 5].map(leaf),
    {
      name: "top",
      outline: [["+top", at(37, -50)], ["-upperLeftOut", at(0, -24)], ["-upperRightOut", at(-37, -50)]],
    },
    {
      name: "upper right",
      outline: [
        ["-upperRightOut", at(4, -20)],
        ["+upperLeftIn", at(40, -45)],
        ["+right", at(46, -31)],
        ["+lowerRightIn", at(22, -4)],
      ],
    },
    {
      name: "right",
      outline: [["+right", at(47, 24)], ["-upperRightOut", at(26, 0)], ["-lowerRightOut", at(47, -24)]],
    },
    {
      name: "lower right",
      outline: [
        ["-lowerRightOut", at(22, 4)],
        ["+upperRightIn", at(46, 31)],
        ["+right", at(40, 45)],
        ["+lowerLeftIn", at(4, 20)],
      ],
    },
    {
      name: "bottom",
      outline: [["+bottom", at(-37, 50)], ["-lowerRightOut", at(0, 24)], ["-lowerLeftOut", at(37, 50)]],
    },
    {
      name: "lower left",
      outline: [
        ["-lowerLeftOut", at(-4, 20)],
        ["+lowerRightIn", at(-40, 45)],
        ["+left", at(-46, 31)],
        ["+upperLeftIn", at(-22, 4)],
      ],
    },
    {
      name: "left",
      outline: [["+left", at(-47, -24)], ["-lowerLeftOut", at(-26, 0)], ["-upperLeftOut", at(-47, 24)]],
    },
    {
      name: "upper left",
      outline: [
        ["-upperLeftOut", at(-22, -4)],
        ["+lowerLeftIn", at(-46, -31)],
        ["+left", at(-40, -45)],
        ["+upperRightIn", at(-4, -20)],
      ],
    },
    {
      name: "middle",
      outline: [
        ["+upperRightIn", at(18, 0)],
        ["+lowerRightIn", at(0, 16)],
        ["+lowerLeftIn", at(-18, 0)],
        ["+upperLeftIn", at(0, -16)],
      ],
    },
  ],
};
