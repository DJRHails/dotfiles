const SEAM = 5;
const STRIKE = [180, 232];
const SLIDE = [0, 8, 20, 40];

const polar = (angle, r, [x, y] = STRIKE) => {
  const t = (angle * Math.PI) / 180;
  return [x + r * Math.cos(t), y + r * Math.sin(t)];
};
const slid = (point, crack, ring) => polar(crack, SLIDE[ring], point);
const along = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
const splinter = (name, crack, ring, tone, corners) => ({
  name,
  tone,
  outline: corners.map((corner) => ["line", slid(corner, crack, ring)]),
});

// Each limb tapers from a joint to a tip, and its rear edge lies on the crack it slides along.
const limb = (name, edge, crack, joint, tip, [split, end]) => {
  const elbow = along(joint, polar(crack, tip), 0.5);
  const piece = (part, ring, tone, corners) => {
    const { outline } = splinter(part, crack, ring, tone, corners);
    outline[0][0] = edge;
    return { name: `${name}-${part}`, tone, outline };
  };
  return [
    piece("thigh", 1, 0.85, [polar(crack, 8), joint, elbow, polar(crack, split)]),
    piece("shank", 2, 0.7, [polar(crack, split), elbow, polar(crack, end)]),
    piece("foot", 3, 0.55, [polar(crack, end), elbow, polar(crack, tip)]),
  ];
};

const NEAR_LEG = 114;
const FAR_LEG = 148;
const TAIL = 192;
const CROUP = 243;
const [CROUP_BACK, CROUP_FRONT] = [polar(222, 60), polar(262, 57)].map((p) => slid(p, CROUP, 1));
const TAIL_TOP = polar(212, 58);

export default {
  id: "shattering-hound",
  title: "Shattering hound",
  logic: "A landing hound, struck at the haunch. Cracks run out from that one point, and every loose shard has slid straight away from it along its own crack: 8 for the first ring, 20 for the second, 40 for the third. The front has not moved, and shards dim ring by ring as they fly.",
  view: [-49, 23, 600, 480],
  theme: { paper: "#0b3b2e", ink: "#dff5e6", guide: "#ff8a5c" },
  curves: {
    chest: { centre: [335, 188], r: 56 },
    dome: { centre: [428, 108], r: 19 },
    nose: { centre: [514, 116], r: 4 },
    bridge: { tangentTo: ["nose", [444, 99]], near: [480, 105] },
    jaw: { tangentTo: ["nose", [428, 131]], near: [470, 125] },
    throat: { tangentTo: ["chest", [426, 131]], r: 60, near: [448, 190] },
    earTop: { through: [[406.5, 97], [366, 111]], r: 40, near: [398, 137] },
    earUnder: { through: [[406.5, 97], [366, 111]], r: 110, near: [358, 2] },
    earGap: { concentric: "earUnder", grow: SEAM },
    back: { tangentTo: ["chest", [140, 205]], r: 190, near: [262, 325] },
    nape: { tangentTo: ["dome", "back"], r: 110, near: [360, 0] },
    belly: { tangentTo: ["chest", [235, 250]], r: 72, near: [285, 305] },
    loinRing: { centre: STRIKE, r: 95 },
    loinGap: { concentric: "loinRing", grow: SEAM },
    loinCrack: { from: STRIKE, to: polar(-14, 200) },
    loinCrackGap: { parallel: "loinCrack", by: SEAM },
    flankCrack: { from: STRIKE, to: polar(66, 100) },
    croupCrack: { from: STRIKE, to: polar(-95, 100) },
    croupTop: { through: [CROUP_BACK, CROUP_FRONT], r: 190, near: [262, 325] },
    nearCrack: { from: STRIKE, to: polar(NEAR_LEG, 230) },
    farCrack: { from: STRIKE, to: polar(FAR_LEG, 230) },
    tailCrack: { from: STRIKE, to: polar(TAIL, 190) },
  },
  shapes: [
    { name: "fore", outline: [
      ["+back", [320, 133]],
      ["-nape", [388, 116]],
      ["-earGap", [410, 106]],
      ["+dome", [443, 97], { round: 14 }],
      ["bridge", [514, 112]],
      ["+nose", [514, 120]],
      ["jaw", [426, 131]],
      ["-throat", [391, 188]],
      ["+chest", [386, 212]],
      ["line", [470, 238]], ["line", [503, 262]], ["line", [466, 251]], ["line", [370, 230]],
      ["line", [424, 302]], ["line", [438, 336]], ["line", [412, 309]],
      ["line", [343, 243.4]],
      ["+chest", [313, 239]],
      ["-belly", [280, 233]],
      ["-loinGap", polar(-13, 100)],
      ["line", polar(-16, 185)],
      ["line", polar(-15.5, 100)],
      ["-loinGap", [255, 150]],
    ], holes: [[["line", [447, 107]], ["line", [437, 106]], ["line", [441, 111]]]] },
    { name: "ear", outline: [["-earTop", [366, 111]], ["-earUnder", [406.5, 97]]] },
    { name: "loin", tone: 1, outline: [["croupCrack", [175, 175]], ["+back", [240, 150]], ["+loinRing", polar(-14, 95)], ["loinCrack", STRIKE]] },
    { name: "flank", tone: 1, outline: [["loinCrackGap", polar(-11, 95)], ["+loinRing", [272, 236]], ["-belly", [215, 280]], ["flankCrack", polar(66, 5)]] },
    ...limb("near", "nearCrack", NEAR_LEG, polar(72, 66), 185, [84, 145]),
    ...limb("far", "farCrack", FAR_LEG, polar(118, 60), 190, [92, 152]),
    { name: "croup", tone: 0.85, outline: [
      ["line", slid(polar(CROUP, 8), CROUP, 1)],
      ["line", CROUP_BACK],
      ["+croupTop", CROUP_FRONT],
    ] },
    splinter("buttock", TAIL, 1, 0.85, [polar(TAIL, 8), polar(166, 50), polar(218, 60)]),
    { name: "tail-root", tone: 0.7, outline: [
      ["line", slid(TAIL_TOP, TAIL, 2)],
      ["line", polar(TAIL, 90 + SLIDE[2])],
      ["tailCrack", polar(TAIL, 48 + SLIDE[2])],
    ] },
    { name: "tail-tip", tone: 0.55, outline: [
      ["line", slid(along(TAIL_TOP, polar(TAIL, 150), 0.12), TAIL, 3)],
      ["line", polar(TAIL, 150 + SLIDE[3])],
      ["tailCrack", polar(TAIL, 90 + SLIDE[3])],
    ] },
  ],
};
