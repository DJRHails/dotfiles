// A 2 x 2 grid of 156-unit squares, circles at 2:3, and a mirror line through the ring centre.
const UNIT = 155.6;
const [LEFT, TOP] = [75.5, 151.4];
const [MIDDLE, RIGHT] = [LEFT + UNIT, LEFT + 2 * UNIT];
const [CENTRE, BOTTOM] = [TOP + UNIT, TOP + 2 * UNIT];
const OUTER = 198.5;
const INNER = (OUTER * 2) / 3;
const [CAPS_TOP, CAPS_BASE] = [423, 447.4];

const vertical = (x) => ({ from: [x, 0], to: [x, 620] });
const horizontal = (y) => ({ from: [0, y], to: [472, y] });
const wing = [214.6, 10.9];
// Mirror in the anti-diagonal through the ring centre, so one wing defines the other.
const mirror = ([x, y]) => [RIGHT - (y - TOP), TOP - (x - RIGHT)];

export default {
  id: "plane",
  title: "Climbing plane",
  logic: "A two-by-two grid fixes every corner. The fuselage is a quarter ring whose inner and outer radii are 2:3, both wings reuse the outer radius, and the whole mark mirrors about its diagonal.",
  view: [0, 0, 472, 560],
  theme: { paper: "#101a24", ink: "#74818b", guide: "#8d9aa3" },
  curves: {
    left: vertical(LEFT),
    middle: vertical(MIDDLE),
    right: vertical(RIGHT),
    top: horizontal(TOP),
    centre: horizontal(CENTRE),
    bottom: horizontal(BOTTOM),
    capsEdge: vertical(124.3),
    capsTop: horizontal(CAPS_TOP),
    capsBase: horizontal(CAPS_BASE),
    ringOuter: { centre: [RIGHT, TOP], r: OUTER },
    ringInner: { concentric: "ringOuter", r: INNER },
    leftWing: { centre: wing, r: OUTER },
    rightWing: { centre: mirror(wing), r: OUTER },
    canopy: { centre: [345.3, 193.1], r: 35.2 },
    canopyTop: { tangentTo: ["canopy", [402.2, 136]], near: [366, 147] },
    canopySide: { tangentTo: ["canopy", [402.2, 136]], near: [391, 172] },
  },
  shapes: [
    {
      name: "fuselage and wings",
      outline: [
        ["top", [RIGHT - INNER, TOP]],
        ["-ringInner", [RIGHT, TOP + INNER]],
        ["right", [RIGHT, BOTTOM]],
        ["+rightWing", [329.3, 342]],
        ["+ringOuter", [196.7, 209]],
        ["+leftWing", [LEFT, TOP]],
      ],
    },
    {
      name: "tailplane",
      outline: [
        ["centre", [MIDDLE, CENTRE]],
        ["middle", [MIDDLE, BOTTOM]],
        ["line", [181.4, 357.4]],
        ["line", [LEFT, CENTRE]],
      ],
    },
    {
      name: "canopy",
      outline: [["-canopy", [378, 205]], ["canopySide", [402.2, 136]], ["canopyTop", [333, 160]]],
    },
    {
      name: "T",
      lettering: true,
      outline: [[94.2, CAPS_TOP], [94.2, 428.7], [87.8, 428.7], [87.8, CAPS_BASE], [81.3, CAPS_BASE], [81.3, 428.7], [LEFT, 428.7], [LEFT, CAPS_TOP]].map((p) => ["line", p]),
    },
    {
      name: "M",
      lettering: true,
      outline: [[96.2, CAPS_TOP], [103.6, CAPS_TOP], [110.3, 436], [117, CAPS_TOP], [124.3, CAPS_TOP], [124.3, CAPS_BASE], [118, CAPS_BASE], [118, 434.5], [112.2, CAPS_BASE], [108.3, CAPS_BASE], [102.6, 434.5], [102.6, CAPS_BASE], [96.2, CAPS_BASE]].map((p) => ["line", p]),
    },
  ],
};
