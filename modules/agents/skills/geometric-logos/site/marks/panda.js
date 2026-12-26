// Radii repeat: one big circle for body and back leg, one for the head, one small one for
// both ears and all paws. Where the outline flows, neighbouring arcs turn by 12 degrees or less.
const BODY = 118.7;
const HEAD = 68.7;
const PAW = 19.8;

export default {
  id: "panda",
  title: "Panda",
  logic: "The bear is one circle. Its flowing joins are close to tangent: the head circles roll onto the shoulder, the forearm runs into the paw, and one small radius makes the ears and the paws.",
  view: [35, 145, 310, 310],
  theme: { paper: "#fafafc", ink: "#000000", guide: "#e8502f" },
  curves: {
    body: { centre: [167, 328.4], r: BODY },
    face: { centre: [177.6, 273.6], r: HEAD },
    cheek: { centre: [215.5, 273.7], r: HEAD },
    temple: { centre: [152.9, 260.5], r: 41 },
    muzzle: { centre: [234.1, 306.5], r: 23 },
    chinNotch: { centre: [237.4, 339.5], r: 10.5 },
    nose: { centre: [254.2, 307.8], r: 6.5 },
    nearEar: { centre: [163, 253], r: PAW },
    nearEarCut: { centre: [205.2, 277.5], r: 38.5 },
    farEar: { centre: [197.8, 218.6], r: PAW },
    crown: { centre: [169.8, 189.8], r: PAW },
    shoulder: { centre: [128.3, 336.1], r: 38.7 },
    elbow: { centre: [117.2, 333.5], r: 28 },
    armpit: { centre: [135.2, 391.8], r: 33.3 },
    forearm: { centre: [212.7, 269.9], r: 111.2 },
    paw: { centre: [206.6, 361.6], r: PAW },
    farPaw: { centre: [266, 331.2], r: PAW },
    legTop: { concentric: "forearm", r: BODY },
    thigh: { centre: [138.7, 406.1], r: 36.4 },
    foot: { centre: [242.1, 400.3], r: 15 },
    rumpEdge: { centre: [122.4, 367.9], r: 57.1 },
    rumpTop: { centre: [80.8, 360.5], r: 14.4 },
    rumpSlope: { tangentTo: ["rumpTop", "elbow"], near: [95.3, 352.7] },
    eyeFront: { centre: [218.2, 286.3], r: 18.3 },
    eyeBack: { centre: [234.7, 292.4], r: 18.3 },
  },
  shapes: [
    {
      name: "back and arm",
      outline: [
        ["-body", [64.5, 385]],
        ["line", [67.2, 383.8]],
        ["+rumpEdge", [68, 354]],
        ["+rumpTop", [88.6, 348.4]],
        ["rumpSlope", [102, 357]],
        ["-elbow", [125.5, 360.3]],
        ["+armpit", [153, 364]],
        ["-forearm", [205, 381]],
        ["-paw", [208, 342.2]],
        ["+cheek", [159.7, 313.6]],
        ["-shoulder", [140.6, 299.4]],
        ["+temple", [115, 245]],
        ["+face", [137.6, 217.3]],
        ["line", [133.7, 214.6]],
      ],
    },
    {
      name: "far side",
      outline: [
        ["+face", [245, 280]],
        ["line", [259.6, 299.3]],
        ["line", [247.8, 307]],
        ["-nose", [255.5, 314.1]],
        ["+muzzle", [240, 329.2]],
        ["+chinNotch", [246.8, 334.8]],
        ["-farPaw", [285.6, 331.7]],
        ["-body", [228.3, 227]],
      ],
    },
    {
      name: "near ear",
      outline: [["+nearEarCut", [180.3, 245.5]], ["-nearEar", [166.9, 273.8]]],
    },
    {
      name: "far ear",
      outline: [["+body", [217.9, 220.6]], ["-farEar", [187, 201.2]], ["+crown", [175.1, 209.5]]],
    },
    {
      name: "eye",
      outline: [
        ["-eyeFront", [232, 274], { round: 7 }],
        ["-eyeBack", [221, 304.5], { round: 7 }],
      ],
    },
    {
      name: "leg",
      outline: [
        ["-thigh", [126, 440]],
        ["-body", [252.8, 410.6]],
        ["-foot", [238.8, 385.7]],
        ["+legTop", [156, 374]],
      ],
    },
  ],
};
