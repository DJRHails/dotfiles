// Every edge is a multiple of 15 degrees. The cracks are outline edges carried on inward; only the
// mouth and the nose cut are extra, parallel to the muzzle and to the front of the nose.
const SEAM = 6;
const STOP = [238, 128]; // the throat crack starts here and runs down to the base
const JAW = 216;
const JAW_CORNER = [212.81, 222]; // where the jaw, throat and shoulder cracks meet
const WITHERS = [48.6, 316.81];
const THROAT_TURN = [200.49, 268];
const EAR_TIP = [71.75, 182.55];

/** The line of `length` from `start`, at `degrees` anticlockwise from level. */
const edge = (start, degrees, length) => {
  const angle = (degrees * Math.PI) / 180;
  const to = [start[0] + length * Math.cos(angle), start[1] - length * Math.sin(angle)];
  return { from: start, to };
};

export default {
  id: "glass-hound-head",
  title: "Glass hound head",
  logic: "Every edge sits on one of eight angles, all multiples of 15 degrees. The lines of the ear, nape, throat, jaw and shoulder carry on inward as the cracks, and three of them meet at the corner of the jaw. The mouth runs parallel to the muzzle, and every crack is the same width.",
  view: [-21, 48, 460, 400],
  theme: { paper: "#0b1c2c", ink: "#d8f0f5", guide: "#ff8a3d" },
  curves: {
    topline: edge([238, 131], -15, 166),
    nose: edge([394, 172.8], 60, -50),
    nosePane: edge([375, 167.71], 60, -40),
    noseSeam: { parallel: "nosePane", by: -SEAM },
    mouth: edge([238, 159], -15, 156),
    mouthSeam: { parallel: "mouth", by: SEAM },
    jaw: { from: [99, JAW], to: [384, JAW] },
    jawSeam: { parallel: "jaw", by: SEAM },
    skull: edge([238, 112], 165, 70),
    ear: edge(EAR_TIP, 15, 150),
    earSeam: { parallel: "ear", by: SEAM },
    crown: edge(EAR_TIP, 45, 100),
    nape: edge(WITHERS, 60, 200),
    napeSeam: { parallel: "nape", by: SEAM },
    throat: edge(STOP, 75, -280),
    throatSeam: { parallel: "throat", by: -SEAM },
    flare: edge(JAW_CORNER, 30, -200),
    flareSeam: { parallel: "flare", by: -SEAM },
    chest: edge(THROAT_TURN, 120, -120),
    base: edge([40, 340], -15, 180),
  },
  shapes: [
    { name: "ear", outline: [
        ["skull", [162.5, 91.8]],
        ["crown", [71.8, 182.6]],
        ["ear", [136.1, 165.3]],
        ["nape", [176.4, 95.5]],
      ] },
    {
      name: "skull",
      outline: [
        ["skull", [242, 113.1]],
        ["throat", [235.1, 138.8]],
        ["ear", [144.3, 163.1]],
        ["napeSeam", [182.4, 97.1]],
      ],
      holes: [[["line", [194, 136.11]], ["line", [209.56, 120.55]], ["line", [215.25, 130.42]]]],
    },
    { name: "bridge", outline: [
        ["topline", [375, 167.7]],
        ["nosePane", [361, 192]],
        ["mouth", [236, 158.5]],
        ["throatSeam", [243, 132.4]],
      ] },
    { name: "nose", outline: [
        ["topline", [394, 172.8]],
        ["nose", [380, 197]],
        ["mouth", [367, 193.6]],
        ["noseSeam", [381, 169.3]],
      ], tone: 0.42 },
    { name: "jaw", outline: [
        ["mouthSeam", [376.9, 202.4]],
        ["nose", [369.1, 216]],
        ["jaw", [220.6, 216]],
        ["throatSeam", [234.5, 164.3]],
      ], tone: 0.42 },
    { name: "neck", outline: [
        ["earSeam", [233.3, 145.5]],
        ["throat", [214.4, 216]],
        ["jaw", [106.8, 216]],
        ["nape", [131.8, 172.7]],
      ], tone: 0.7 },
    { name: "nape", outline: [["jawSeam", [212.8, 222]], ["flare", [48.6, 316.8]], ["nape", [103.3, 222]]], tone: 0.42 },
    { name: "shoulder", outline: [["flareSeam", [210.6, 230.2]], ["throat", [171.7, 375.3]], ["base", [26.6, 336.4]]], tone: 0.7 },
    { name: "chest", outline: [["throatSeam", [204.7, 275.3]], ["chest", [279, 404.1]], ["base", [177.5, 376.9]]] },
  ],
};
