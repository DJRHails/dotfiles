const step = (n) => 10 * 10 ** (n / 10);
const GAP = 18; // every white line
const HORN_TAPER = step(11) - step(10); // each inner horn circle is this much smaller than its outer one
const FAR_LEG = 32; // width of the far hind leg, from thigh to foot
const APEX = [622, 696];
const GROUND = 980;

export default {
  id: "ibex",
  title: "Ibex on a peak",
  logic: "The outer edges of both horns share one centre and the inner edges share another, so the horns taper alike to points. The shoulder, the rump and the haunch are the same size of circle, and the cut in the rock runs parallel to the near foreleg.",
  view: [-42, 16, 1080, 1080],
  theme: { paper: "#f3ece2", ink: "#3a2a20", guide: "#2f7f8f" },
  curves: {
    // Both horns have their outer edges on one centre and their inner edges on another.
    nearHornOuter: { centre: [462, 333], r: step(13) },
    farHornOuter: { concentric: "nearHornOuter", r: step(11) },
    nearHornInner: { centre: [438, 350], r: step(13) - HORN_TAPER },
    farHornInner: { concentric: "nearHornInner", r: step(10) },

    poll: { from: [576, 250], to: [624, 202] },
    hornBase: { parallel: "poll", by: -GAP },
    earTop: { through: [[518, 278], [580, 252]], r: step(8), near: [560, 312] },
    earGap: { concentric: "earTop", grow: GAP },
    earUnder: { through: [[518, 278], [574, 288]], r: step(8), near: [560, 215] },
    nape: { through: [[574, 280], [554, 350]], r: step(14), near: [330, 250] },

    chest: { centre: [475, 405], r: step(13) },
    farForeFront: { tangentTo: ["chest", APEX], near: [640, 590] },
    shoulder: { centre: [532, 455], r: step(10) },
    shoulderGap: { concentric: "shoulder", grow: GAP },
    nearForeFront: { tangentTo: ["shoulder", [574, 728]], near: [595, 610] },
    foreGap: { parallel: "nearForeFront", by: -GAP },

    rump: { centre: [430, 555], r: step(10) },
    back: { tangentTo: ["rump", [550, 358]], r: step(18), near: [170, -150] },
    tailTop: { through: [[337, 520], [298, 590]], r: step(8), near: [360, 580] },
    tailUnder: { through: [[298, 590], [336, 560]], r: step(6), near: [296, 550] },
    haunch: { centre: [350, 590], r: step(10) },
    haunchGap: { concentric: "haunch", grow: GAP },
    farThigh: { concentric: "haunch", grow: GAP + FAR_LEG },
    nearCannonFront: { from: [421, 660], to: [492, 800] },
    hindGap: { parallel: "nearCannonFront", by: -GAP },
    farCannonFront: { parallel: "nearCannonFront", by: -GAP - FAR_LEG },

    slope: { from: APEX, to: [262, GROUND] },
    cliff: { from: APEX, to: [706, GROUND] },
    ground: { from: [262, GROUND], to: [706, GROUND] },
    facet: { parallel: "nearForeFront", by: -66 },
    facetGap: { parallel: "facet", by: -GAP },
  },
  shapes: [
    {
      name: "near horn",
      outline: [
        ["+nearHornOuter", [607, 196]],
        ["hornBase", [580, 220]],
        ["-nearHornInner", [262, 350]],
      ],
    },
    {
      name: "far horn",
      outline: [
        ["+farHornOuter", [555, 237]],
        ["-earGap", [530, 247]],
        ["-farHornInner", [320, 370]],
      ],
    },
    {
      name: "head, trunk and rock",
      outline: [
        ["poll", [624, 202]],
        ["line", [708, 210]],
        ["line", [733, 230]],
        ["line", [728, 253]],
        ["line", [711, 258]],
        ["line", [700, 312]],
        ["line", [678, 272]],
        ["line", [648, 292]],
        ["+chest", [665, 465]],
        ["farForeFront", APEX],
        ["cliff", [640, 770]],
        ["facet", [590, GROUND]],
        ["ground", [262, GROUND]],
        ["slope", [463, 822]],
        ["line", [366, 668]],
        ["line", [336, 560]],
        ["+tailUnder", [298, 590]],
        ["+tailTop", [337, 520]],
        ["+rump", [390, 463]],
        ["-back", [550, 358]],
        ["+shoulder", [629, 480]],
        ["nearForeFront", [574, 733]],
        ["slope", [590, 720]],
        ["foreGap", [645, 484]],
        ["-shoulderGap", [556, 342]],
        ["-nape", [574, 281]],
        ["+earUnder", [518, 278]],
        ["+earTop", [578, 249]],
      ],
      holes: [
        [
          ["+haunch", [421, 660]],
          ["nearCannonFront", [472, 812]],
          ["slope", [510, 787]],
          ["hindGap", [438, 665]],
          ["-haunchGap", [418, 488]],
          ["line", [430, 530]],
        ],
        [
          ["farCannonFront", [470, 670]],
          ["-farThigh", [496, 572]],
          ["line", [530, 566]],
          ["line", [534, 767]],
        ],
      ],
    },
    {
      name: "facet",
      outline: [
        ["facetGap", [650, 800]],
        ["cliff", [706, GROUND]],
        ["ground", [606, GROUND]],
      ],
    },
  ],
};
