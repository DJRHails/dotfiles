// A planet, one vanishing swoosh, and a wordmark drawn from the same strokes throughout.
const PLANET = 30;
const [CAP, MID, BASE] = [137.5, 142.6, 147.3];
const STROKE = 2.3;
const HALF = STROKE / 2;
const CORNER = { round: 1.9 };

const letter = (name, start, points) => ({
  name,
  lettering: true,
  stroke: STROKE,
  cap: "butt",
  open: true,
  start,
  outline: points.map(([point, options]) => ["line", point, options ?? {}]),
});

// Each letter sits on [left, right] centre lines; terminals run HALF past them.
const S = (name, l, r) => letter(name, [r, CAP], [[[l, CAP], CORNER], [[l, MID], CORNER], [[r, MID], CORNER], [[r, BASE], CORNER], [[l - HALF, BASE]]]);
const P = (name, l, r) => letter(name, [l, BASE + HALF], [[[l, CAP]], [[r, CAP], CORNER], [[r, MID + 0.7], CORNER], [[l, MID + 0.7]]]);
const bar = (name, from, to) => letter(name, from, [[to]]);

const wordmark = [
  S("S", 45.8, 52.7),
  P("P", 58.7, 65.2),
  letter("A", [69.8, BASE + HALF], [[[74.1, CAP], { round: 0.5 }], [[74.8, CAP], { round: 0.5 }], [[79, BASE + HALF]]]),
  bar("A bar", [71.9, 144.7], [78, 144.7]),
  letter("C", [91.4, CAP], [[[84.8, CAP], CORNER], [[84.8, BASE], CORNER], [[91.4, BASE]]]),
  letter("E", [103.9, CAP], [[[96.6, CAP], CORNER], [[96.6, BASE], CORNER], [[103.9, BASE]]]),
  bar("E bar", [96.6, MID], [103.4, MID]),
  S("second S", 109, 115.5),
  bar("H left", [121.5, CAP - HALF], [121.5, BASE + HALF]),
  bar("H bar", [121.5, MID], [128.2, MID]),
  bar("H right", [128.2, CAP - HALF], [128.2, BASE + HALF]),
  bar("I", [134.1, CAP - HALF], [134.1, BASE + HALF]),
  P("last P", 140.4, 147.1),
];

export default {
  id: "spaceship",
  title: "Spaceship",
  logic: "One planet circle is split by a swoosh that narrows to a point. The upper piece rounds back into the planet with a circle about a third its size, and the ship is a small swept dart on the same heading.",
  view: [38, 46, 124, 112],
  theme: { paper: "#fafafa", ink: "#3d3844", guide: "#e4576b" },
  curves: {
    planet: { centre: [96.5, 91], r: PLANET },
    swooshTop: { from: [87.8, 87.8], to: [119.8, 71.9] },
    swooshBase: { from: [63.7, 112.5], to: [131.4, 68.5] },
    bay: { centre: [103.2, 107.7], r: 9.6 },
    hull: { centre: [96.1, 106.1], r: 16.7 },
    keel: { tangentTo: ["bay", [63.7, 112.5]], near: [81.5, 105.5] },
  },
  shapes: [
    {
      name: "upper planet",
      outline: [["-planet", [66.5, 98.3], { round: 11 }], ["swooshTop", [119.8, 71.9]]],
    },
    {
      name: "lower planet",
      outline: [
        ["swooshBase", [131.4, 68.5]],
        ["line", [123.5, 78.1]],
        ["+planet", [102.8, 120.8]],
        ["-hull", [112.8, 107]],
        ["-bay", [100, 98.7]],
        ["keel", [63.7, 112.5]],
      ],
    },
    {
      name: "ship",
      outline: [[143.4, 60.5], [139.4, 66.5], [136.2, 72.9], [134, 67.7], [129.4, 62.2], [135.4, 63.3]].map((p) => ["line", p]),
    },
    ...wordmark,
  ],
};
