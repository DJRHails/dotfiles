// Every circle is a rung of one golden-ratio ladder: 64 x 1.618^n.
const GOLDEN = (1 + Math.sqrt(5)) / 2;
const rung = (n) => 64 * GOLDEN ** n;
const GROUND = 686.5;
const STROKE = 16.6;

export default {
  id: "rhino",
  title: "Line rhino",
  logic: "A single stroke weight follows circles whose radii climb a golden-ratio ladder: 64, 104, 168, 271, 439, 710. Four feet share one ground line.",
  view: [190, 170, 520, 560],
  theme: { paper: "#f1efed", ink: "#070906", guide: "#d6709b" },
  curves: {
    ground: { from: [279, GROUND], to: [614, GROUND] },
    archway: { centre: [391, 687.1], r: rung(0) },
    mouth: { centre: [423, 377], r: rung(0) },
    browHorn: { centre: [493.9, 415], r: rung(0) },
    noseHorn: { centre: [455, 400.4], r: rung(0) },
    hindArch: { centre: [483.7, 738.1], r: rung(1) },
    rump: { centre: [445.5, 686.4], r: rung(2) },
    earBack: { centre: [429.1, 389.6], r: rung(2) },
    earFront: { centre: [401.4, 355.4], r: rung(2) },
    shoulder: { centre: [549.6, 662.3], r: rung(3) },
    hindLeg: { centre: [774.5, 686.3], r: rung(3) },
    forehead: { centre: [509.9, 849.6], r: rung(4) },
    nape: { centre: [556, 944.7], r: rung(4) },
    snout: { centre: [339.5, 1119.5], r: rung(5) },
  },
  shapes: [
    {
      name: "head and neck",
      stroke: STROKE,
      open: true,
      start: [401, 533.4],
      outline: [
        ["+nape", [553, 505.3]],
        ["-earBack", [545.5, 267.5]],
        ["+earFront", [558.4, 415.5]],
        ["-browHorn", [494, 351]],
        ["+noseHorn", [518, 411]],
        ["-forehead", [438, 416.5]],
        ["-snout", [368, 410.3]],
        ["-mouth", [441.5, 438.6]],
      ],
    },
    {
      name: "front legs",
      stroke: STROKE,
      open: true,
      start: [397, 437],
      outline: [
        ["-shoulder", [279, GROUND]],
        ["ground", [327.3, GROUND]],
        ["+archway", [455, GROUND]],
        ["ground", [503, GROUND]],
        ["+hindLeg", [519.5, 593.5]],
      ],
    },
    {
      name: "hind leg and back",
      stroke: STROKE,
      open: true,
      start: [511.5, 638],
      outline: [["+hindArch", [573.8, GROUND]], ["ground", [613.5, GROUND]], ["-rump", [452, 518.5]]],
    },
  ],
};
