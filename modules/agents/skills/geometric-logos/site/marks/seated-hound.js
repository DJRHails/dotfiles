const CRACK = 5;
const RING = 62;
const HAUNCH = 72;
const STRIKE = [185, 225];
export default {
  id: "seated-hound",
  title: "Seated hound",
  logic: "The glass is struck at the shoulder, the centre of the chest circle, so the front of the chest is the first ring and a ring twice as wide cuts the head from the neck. Straight cracks from the same point fan the haunch into long shards. The haunch, crest, throat and tail share one radius, and shards darken with distance from the strike.",
  view: [0, 21, 420, 420],
  theme: { paper: "#cfe3fb", ink: "#12258a", guide: "#c2185b" },
  curves: {
    ground: { from: [100, 400], to: [390, 400] },
    chest: { centre: STRIKE, r: RING },
    nose: { centre: [44, 102], r: 5 },
    dome: { centre: [146, 85], r: 23 },
    bridge: { tangentTo: ["nose", [126, 75]], near: [85, 85] },
    jaw: { tangentTo: ["nose", [138, 112]], near: [90, 112] },
    throat: { tangentTo: ["chest", [140, 112]], r: HAUNCH, near: [75, 148] },
    earTop: { through: [[164, 70], [206, 104]], r: 50, near: [165, 120] },
    earUnder: { through: [[164, 70], [206, 104]], r: 110, near: [230, 0] },
    earGap: { concentric: "earUnder", grow: CRACK },
    crest: { tangentTo: ["dome", [193, 135]], r: HAUNCH, near: [122, 127] },
    rump: { centre: [262, 328], r: HAUNCH },
    rumpGap: { concentric: "rump", grow: CRACK },
    back: { tangentTo: ["rump", [212, 177]], r: 320, near: [10, 430] },
    withers: { tangentTo: ["crest", "back"], r: HAUNCH, near: [262, 130] },
    tailTop: { centre: [396, 330], r: HAUNCH },
    legFront: { from: [130, 260], to: [132, 390] },
    chestGap: { concentric: "chest", grow: CRACK },
    neckRing: { concentric: "chest", r: 2 * RING },
    neckGap: { concentric: "neckRing", grow: CRACK },
    haunchCrack: { from: STRIKE, to: [325, 330] },
    haunchGap: { parallel: "haunchCrack", by: CRACK },
    hipCrack: { from: STRIKE, to: [305, 382] },
    hipGap: { parallel: "hipCrack", by: CRACK },
    thighCrack: { from: STRIKE, to: [262, 400] },
    thighGap: { parallel: "thighCrack", by: CRACK },
  },
  shapes: [
    {
      name: "back", tone: 0.55,
      outline: [
        ["-back", [225.2, 185.4]],
        ["+withers", [206.3, 166.8]],
        ["-chest", [135.4, 187.8]],
        ["haunchCrack", [284.2, 299.4]],
        ["-neckRing", [303.8, 260.5]],
      ],
    },
    {
      name: "chest", tone: 0.55,
      outline: [
        ["-chest", [205.3, 283.6]],
        ["thighGap", [181, 228.2]],
        ["haunchGap", [132.6, 191.9]],
      ],
    },
    {
      name: "brisket", tone: 0.55,
      outline: [
        ["haunchGap", [189.1, 234.3]],
        ["thighCrack", [210, 281.7]],
        ["-chest", [231.4, 266.1]],
      ],
    },
    {
      name: "neck", tone: 0.75,
      outline: [
        ["+withers", [193.4, 126.5]],
        ["-crest", [188.4, 101]],
        ["-neckRing", [139, 110]],
        ["+throat", [143.8, 172.2]],
        ["+chestGap", [202.2, 160.3]],
      ],
    },
    {
      name: "foreleg", tone: 0.75,
      outline: [
        ["+chestGap", [130.1, 263.3]],
        ["legFront", [131.2, 336.7]],
        ["-neckRing", [158.8, 346.2]],
        ["line", [167.6, 289.7]],
      ],
    },
    {
      name: "thigh", tone: 0.75,
      outline: [
        ["-rump", [193.1, 348.7]],
        ["-neckRing", [230.3, 340.4]],
        ["thighGap", [207.3, 288.2]],
        ["+chestGap", [200.8, 290.1]],
      ],
    },
    {
      name: "flank", tone: 0.75,
      outline: [
        ["hipCrack", [260.3, 323.5]],
        ["-neckRing", [281.1, 303.3]],
        ["haunchGap", [235.5, 269.1]],
        ["+chestGap", [225.7, 278.2]],
      ],
    },
    {
      name: "head",
      outline: [
        ["+earGap", [153.5, 63.2]],
        ["-dome", [125.2, 75.2], { round: 20 }],
        ["bridge", [42.7, 97.2]],
        ["-nose", [43.7, 107]],
        ["jaw", [124.1, 111.3]],
        ["+neckGap", [183, 96]],
      ],
      holes: [[["line", [136, 83]], ["line", [131, 88.5]], ["line", [124, 84]]]],
    },
    {
      name: "ear",
      outline: [
        ["+earTop", [206, 104]],
        ["+earUnder", [164, 70]],
      ],
    },
    {
      name: "rump",
      outline: [
        ["-rump", [324.5, 292.3]],
        ["-back", [307.5, 265.6]],
        ["+neckGap", [288.2, 302.4]],
        ["haunchCrack", [333.5, 336.4]],
      ],
    },
    {
      name: "hip",
      outline: [
        ["-rump", [332.6, 342]],
        ["haunchGap", [285.1, 306.3]],
        ["+neckGap", [263.3, 327.5]],
        ["hipCrack", [306.8, 384.4]],
      ],
    },
    {
      name: "haunch",
      outline: [
        ["-rump", [302.8, 387.3]],
        ["hipGap", [221.6, 281.1]],
        ["+chestGap", [212, 286.3]],
        ["thighCrack", [262, 400]],
      ],
    },
    {
      name: "foot",
      outline: [
        ["-rump", [209.1, 376.9]],
        ["line", [182, 390]],
        ["line", [176, 400]],
        ["ground", [256.5, 400]],
        ["thighGap", [232.3, 345]],
        ["+neckGap", [194.7, 353.6]],
      ],
    },
    {
      name: "forepaw",
      outline: [
        ["line", [114, 391]],
        ["line", [108, 400]],
        ["ground", [152, 400]],
        ["line", [152, 390]],
        ["line", [158, 351.2]],
        ["+neckGap", [131.3, 342.3]],
        ["legFront", [131.9, 384]],
      ],
    },
    {
      name: "tail",
      outline: [
        ["-tailTop", [379.1, 400]],
        ["ground", [289.3, 400]],
        ["-rumpGap", [331.3, 361.6]],
      ],
    },
  ],
};
