// Radii climb one ladder, 46 x 1.5^n. Everything else is an offset of those circles by one gap.
const GAP = 11;
const rung = (n) => 46 * 1.5 ** n;
const EYE = rung(-3);
const LOBE = rung(0);
const HEAD = rung(2);
const BREAST = rung(3);
const WING = rung(4);
const AXIS = 200;
const BROW = 146;
// Lobes sit so that the hood is exactly one gap wide at its thinnest.
const SPREAD = 34;
const RISE = Math.sqrt((HEAD - LOBE - 2 * GAP) ** 2 - SPREAD ** 2);
const CHIN = [AXIS, 217];

export default {
  id: "barn-owl",
  title: "Barn owl",
  logic: "Two overlapping circles make the heart-shaped face, and the lens where they overlap is cut out as the beak. Every radius is 46 times a power of 1.5, and every gap is the same width because it is an offset of the curve beside it.",
  view: [-41, 4, 484, 484],
  theme: { paper: "#1c2350", ink: "#f6d9a0", guide: "#5fa8d8" },
  curves: {
    head: { centre: [AXIS, BROW], r: HEAD },
    lobeL: { centre: [AXIS - SPREAD, BROW - RISE], r: LOBE },
    lobeR: { centre: [AXIS + SPREAD, BROW - RISE], r: LOBE },
    cheekL: { tangentTo: ["lobeL", CHIN], r: BREAST, near: [245, 70] },
    cheekR: { tangentTo: ["lobeR", CHIN], r: BREAST, near: [155, 70] },
    lobeCutL: { concentric: "lobeL", grow: GAP },
    lobeCutR: { concentric: "lobeR", grow: GAP },
    cheekCutL: { concentric: "cheekL", grow: GAP },
    cheekCutR: { concentric: "cheekR", grow: GAP },
    eyeL: { concentric: "lobeL", r: EYE },
    eyeR: { concentric: "lobeR", r: EYE },
    collar: { concentric: "head", grow: GAP },
    breast: { centre: [252, 266], r: BREAST },
    back: { centre: [72, 302], r: WING },
    wing: { centre: [412, 280], r: WING },
    wingCut: { concentric: "wing", grow: GAP },
  },
  shapes: [
    {
      name: "hood",
      outline: "head",
      holes: [
        [
          ["+lobeCutL", [200, 82]],
          ["+lobeCutR", [280, 169]],
          ["+cheekCutR", [200, 228]],
          ["+cheekCutL", [120, 169]],
        ],
      ],
    },
    {
      name: "face",
      outline: [
        ["+lobeL", [200, 104]],
        ["-lobeR", [200, 167]],
        ["-lobeL", [200, 104]],
        ["+lobeR", [271, 163]],
        ["+cheekR", CHIN],
        ["+cheekL", [129, 163]],
      ],
      holes: ["eyeL", "eyeR"],
    },
    { name: "breast", outline: [["-collar", [190, 260]], ["-wingCut", [209, 415]], ["+breast", [110, 220]]] },
    { name: "wing", outline: [["-collar", [285, 215]], ["+back", [265, 460]], ["+wing", [200, 260]]] },
  ],
};
