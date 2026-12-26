// The guide circles come in families of equal radius, and every smooth join is a tangency.
const LARGE = 128.4;
const BODY = 100.6;
const RING = 67.9;
const SMALL = 52.3;
const TIGHT = 48.9;

export default {
  id: "seal",
  title: "Seal",
  logic: "One body circle carries the belly, the tail and the back of the flipper. The spine is a single concave arc tangent to both the skull and the rear flipper.",
  view: [0, 160, 335, 300],
  theme: { paper: "#fafafc", ink: "#050505", guide: "#e0202b" },
  curves: {
    body: { centre: [188.9, 302.5], r: BODY },
    skull: { centre: [191.2, 248.9], r: 47.3 },
    jaw: { centre: [211.6, 222.6], r: 36 },
    brow: { centre: [251, 120.6], r: BODY },
    throat: { centre: [250.3, 318.6], r: RING },
    rearFlipper: { centre: [219.5, 461.7], r: 235.9 },
    spine: { tangentTo: ["skull", "rearFlipper"], r: 160.2, near: [37, 110] },
    rearUnderside: { centre: [4.7, 214.3], r: LARGE },
    haunch: { tangentTo: ["body", "rearUnderside"], r: 40.3, near: [48.6, 291.4] },
    bellyNotch: { centre: [92.5, 382.3], r: TIGHT },
    armpit: { centre: [186.1, 354.5], r: TIGHT },
    flipperBack: { centre: [244.6, 353.8], r: BODY },
    flipperHeel: { centre: [72.9, 401.8], r: 77.4 },
    flipperFront: { centre: [56.9, 346.4], r: LARGE },
    flipperGap: { centre: [12.2, 338.4], r: 178.7 },
    tailWell: { centre: [250.5, 278], r: RING },
    tailInner: { centre: [214.9, 331.1], r: SMALL },
    tailOuter: { centre: [242.4, 322.2], r: SMALL },
    tailFork: { centre: [309.9, 250], r: SMALL },
    eye: { centre: [205.1, 221], r: 4.4 },
  },
  shapes: [
    {
      name: "head, back and flippers",
      outline: [
        ["-body", [141.2, 389.4]],
        ["-bellyNotch", [138.1, 361.8]],
        ["+armpit", [147, 326]],
        ["-flipperBack", [148.5, 388]],
        ["+flipperHeel", [146, 432], { round: 4.2 }],
        ["-flipperFront", [185, 338]],
        ["+throat", [220.3, 258.1]],
        ["-jaw", [247.5, 221], { round: 1.6 }],
        ["+brow", [227, 218]],
        ["-skull", [161.6, 211.5]],
        ["+spine", [97.9, 259.2]],
        ["-rearFlipper", [21, 341], { round: 4.4 }],
        ["-rearUnderside", [71.5, 324.2]],
        ["-haunch", [88.5, 298]],
      ],
      holes: ["eye"],
    },
    {
      name: "belly and tail",
      outline: [
        ["-body", [261, 235], { round: 1 }],
        ["-tailFork", [262.8, 274]],
        ["-tailOuter", [213, 279], { round: 2.2 }],
        ["+tailInner", [266.5, 343]],
        ["+tailWell", [189.3, 308]],
        ["+flipperGap", [180.2, 403]],
      ],
    },
  ],
};
