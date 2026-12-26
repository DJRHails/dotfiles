// Radii double: nose 20, head 40, haunch, chest and far ear 80, back and near ear 160.
const GAP = 11;
const NOSE = 20;
const HEAD = 2 * NOSE;
const HAUNCH = 2 * HEAD;
const BACK = 2 * HAUNCH;
const GROUND = 390;
const HIP = [150, GROUND - HAUNCH];
const KNEE = HIP[0] + HAUNCH;
const CROWN = [290, 154];
const NAPE = [255, 145];
const EAR_ROOT = [280, 130];
const EAR_TIP = [206, -18];

export default {
  id: "hare",
  title: "Hare",
  logic: "Radii double from nose to head to haunch to back: 20, 40, 80, 160, and the back circle encloses the haunch circle and touches it. One constant gap runs round the haunch and down the leg, frees the head, and trims the far ear to a crescent.",
  view: [-20, -45, 460, 460],
  theme: { paper: "#f0a63a", ink: "#25123a", guide: "#9c1f3f" },
  curves: {
    ground: { from: [HIP[0], GROUND], to: [KNEE + GAP + HEAD, GROUND] },
    haunch: { centre: HIP, r: HAUNCH },
    haunchCut: { concentric: "haunch", grow: GAP },
    legBack: { from: [KNEE + GAP, HIP[1]], to: [KNEE + GAP, GROUND] },
    shin: { parallel: "legBack", by: -HEAD },
    back: { tangentTo: ["haunch", NAPE], r: BACK, near: [230, 320] },
    head: { centre: CROWN, r: HEAD },
    headCut: { concentric: "head", grow: GAP },
    chest: { tangentTo: ["headCut", "shin"], r: HAUNCH, near: [201, 250] },
    nose: { centre: [CROWN[0] + 46, CROWN[1] + NOSE], r: NOSE },
    brow: { tangentTo: ["head", "nose"], near: [330, 145] },
    jaw: { tangentTo: ["head", "nose"], near: [310, 205] },
    earFront: { through: [EAR_ROOT, EAR_TIP], r: BACK, near: [130, 120] },
    earBack: { through: [EAR_ROOT, EAR_TIP], r: BACK, near: [400, 0] },
    earCut: { concentric: "earBack", grow: GAP },
    farEar: { centre: [267, 38], r: HAUNCH },
    eye: { centre: [304, 152], r: HEAD / 5 },
  },
  shapes: [
    { name: "haunch", outline: [["+haunch", [KNEE, HIP[1]]], ["line", [KNEE, GROUND]], ["ground", [HIP[0], GROUND]]] },
    {
      name: "body",
      outline: [
        ["+back", [245, 152]],
        ["-headCut", [257, 195]],
        ["+chest", [281, 250]],
        ["shin", [281, GROUND]],
        ["ground", [KNEE + GAP, GROUND]],
        ["legBack", [KNEE + GAP, HIP[1]]],
        ["-haunchCut", [62, 280]],
      ],
    },
    {
      name: "head and near ear",
      outline: [
        ["+head", [255, 134]],
        ["+earBack", EAR_TIP],
        ["+earFront", [280, 118]],
        ["+head", [310, 124]],
        ["brow", [350, 166]],
        ["+nose", [334, 193]],
        ["jaw", [275, 197]],
      ],
      holes: ["eye"],
    },
    { name: "far ear", outline: [["+farEar", [180, 0]], ["-earCut", [245, 115]]] },
  ],
};
