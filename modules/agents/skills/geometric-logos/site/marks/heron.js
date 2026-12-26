// Two radii make every bend: CROOK for the neck, SWEEP for breast, back and crest. The bill and
// the crest are each a point joined by tangents to the two edges of the neck.
const CROOK = 29;
const SWEEP = 5 * CROOK;
const RIBBON = 22;
const LEG = RIBBON / 2;
const GAP = 8;
const BILL = [288, 78];
const CREST = [92, 96];
const HOLLOW = [184, 168]; // the innermost point of the neck's lower bend
const TAIL = [30, 304];
const FOOT = 392;

export default {
  id: "heron",
  title: "Heron",
  logic: "One ribbon of constant width runs from the head round two equal bends and down the breast to the tail, each arc tangent to the next. The breast, back and crest all use a radius five times that of the bends.",
  view: [-31, -7, 380, 440],
  theme: { paper: "#f7c548", ink: "#10313f", guide: "#b3261e" },
  curves: {
    crookIn: { centre: [186, 86], r: CROOK },
    crookOut: { concentric: "crookIn", grow: RIBBON },
    throatIn: { tangentTo: ["crookOut", HOLLOW], r: CROOK, near: [155, 160] },
    throatOut: { concentric: "throatIn", grow: RIBBON },
    breast: { tangentTo: ["throatOut", TAIL], r: SWEEP, near: [60, 130] },
    breastIn: { concentric: "breast", grow: -RIBBON },
    wingUnder: { concentric: "breastIn", grow: -GAP },
    back: { tangentTo: ["throatIn", TAIL], r: SWEEP, near: [150, 310] },
    crest: { tangentTo: ["crookOut", CREST], r: SWEEP, near: [170, 170] },
    crestUnder: { tangentTo: ["crookIn", CREST], r: SWEEP, near: [170, 170] },
    bill: { tangentTo: ["crookOut", BILL], near: [230, 40] },
    billUnder: { tangentTo: ["crookIn", BILL], near: [230, 60] },
    legFront: { from: [148, 200], to: [148, FOOT] },
    legBack: { parallel: "legFront", by: LEG },
    shin: { from: [100, 292], to: [138, 330] },
    shinUnder: { parallel: "shin", by: LEG },
    eye: { centre: [198, 48], r: 4.5 },
  },
  shapes: [
    {
      name: "ribbon",
      outline: [
        ["+crest", [170, 38]],
        ["+crookOut", [195, 38]],
        ["bill", BILL],
        ["billUnder", [180, 60]],
        ["-crookIn", [165, 105]],
        ["+throatOut", [205, 175]],
        ["+breast", [148, 275]],
        ["legFront", [148, FOOT]],
        ["line", [137, FOOT]],
        ["legBack", [137, 350]],
        ["shinUnder", [90, 298]],
        ["+breast", TAIL],
        ["+back", [58, 285]],
        ["-breastIn", [182, 170]],
        ["-throatIn", [165, 130]],
        ["+crookOut", [140, 65]],
        ["-crestUnder", CREST],
      ],
      holes: [[["legBack", [137, 335]], ["shin", [110, 302]], ["-breast", [137, 300]]], "eye"],
    },
    { name: "wing", outline: [["+back", [160, 190]], ["+wingUnder", [62, 265]]] },
  ],
};
