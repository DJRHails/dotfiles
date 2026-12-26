// Radii repeat: three body circles, two head circles, two tail circles, two leg circles.
const BODY = 57.7;
const HEAD = 38.7;
const TAIL = 65.7;
const LEG = 22;

export default {
  id: "fox",
  title: "Leaping fox",
  logic: "Three equal circles stagger along the body, so the back, shoulder and neck share one curvature. The tail is the crescent between two circles, and the hind leg is a pair of parallel lines.",
  view: [5, 165, 320, 310],
  theme: { paper: "#fafafc", ink: "#0c0a0b", guide: "#c4303a" },
  curves: {
    head: { centre: [237.1, 260], r: HEAD },
    earNotch: { centre: [204.1, 230.8], r: HEAD },
    shoulder: { centre: [224.3, 281.6], r: BODY },
    nape: { centre: [212, 278.2], r: BODY },
    ribs: { centre: [183.4, 282.5], r: BODY },
    muzzle: { centre: [276.4, 257.4], r: 25 },
    backSweep: { centre: [115.8, 223.4], r: TAIL },
    tailUnder: { centre: [85.6, 238.3], r: TAIL },
    tailTip: { centre: [78.7, 254.7], r: 48.2 },
    hock: { centre: [73.6, 325.2], r: LEG },
    paw: { centre: [41.5, 377], r: LEG },
    belly: { centre: [219.6, 380.3], r: 85.6 },
    foreleg: { centre: [228.6, 313.4], r: 32.7 },
    hindBack: { from: [23.4, 420], to: [108.9, 299.3] },
    hindFront: { from: [38.3, 420], to: [123.2, 298.7] },
    underline: { tangentTo: ["belly", [72.5, 362]], near: [130, 330] },
    chest: { from: [205, 293], to: [251.6, 270.2] },
    chin: { from: [251.6, 270.2], to: [269.5, 282] },
    snout: { from: [272, 252], to: [300, 278.4] },
  },
  shapes: [
    {
      name: "fox",
      outline: [
        ["+ribs", [201.4, 227.9]],
        ["-shoulder", [177, 248]],
        ["+backSweep", [51, 215.8]],
        ["-tailTip", [62, 300]],
        ["-tailUnder", [107, 302.5]],
        ["hindBack", [94.5, 320.5]],
        ["+hock", [76, 347]],
        ["hindBack", [39, 398.9]],
        ["-paw", [54.7, 394.7]],
        ["hindFront", [84.5, 355]],
        ["underline", [181, 303.8]],
        ["+belly", [260.4, 304.4]],
        ["-foreleg", [230, 280.7]],
        ["chest", [251.6, 270.2]],
        ["chin", [268.8, 281.6]],
        ["-muzzle", [295.6, 273.3]],
        ["snout", [275.7, 255.7]],
        ["-head", [242, 222]],
        ["+earNotch", [242.6, 227.4]],
        ["-nape", [190.4, 224.7]],
      ],
      holes: [[["line", [270.8, 254.7]], ["line", [267.5, 256.4]], ["line", [263.3, 248]]]],
    },
  ],
};
