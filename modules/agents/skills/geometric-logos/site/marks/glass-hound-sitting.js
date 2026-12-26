// Every edge is a multiple of 15 degrees, and every crack is an outline edge carried on inward.
const SEAM = 6;
const GROUND = 440;
const ELBOW = [158, 277.2]; // where the foreleg, chest and belly cracks meet
const NEEDLE_FOOT = [251.97, GROUND]; // where the chest and nape cracks meet the ground

/** The point `length` from `start`, at `degrees` anticlockwise from level. */
const ray = ([x, y], degrees, length) => {
  const angle = (degrees * Math.PI) / 180;
  return [x + length * Math.cos(angle), y - length * Math.sin(angle)];
};
const edge = (start, degrees, length) => ({ from: start, to: ray(start, degrees, length) });

export default {
  id: "glass-hound-sitting",
  title: "Sitting glass hound",
  logic: "Every edge sits on one of eight angles, all multiples of 15 degrees. Each crack is an outline edge carried on through the body: the nape runs from the crown to the ground, the chest down past the thigh, the foreleg up through the neck. Light comes from behind, so panes pale at the nape crack.",
  view: [-19, -4, 480, 490],
  theme: { paper: "#ffc23d", ink: "#54001c", guide: "#0b5bd3" },
  curves: {
    ground: { from: [90, GROUND], to: [420, GROUND] },
    topline: edge([26, 92], 15, 100),
    nose: edge([26, 92], -60, 20),
    jaw: { from: [30, 109], to: [115, 109] },
    skull: edge([112, 52.1], 15, 60),
    throat: edge([80, 200], 75, 150),
    throatSeam: { parallel: "throat", by: SEAM },
    ear: edge([112, 70.8], -15, 98),
    earSeam: { parallel: "ear", by: SEAM },
    crown: edge([206, 96], 135, 80),
    nape: edge(NEEDLE_FOOT, 105, 410),
    napeSeam: { parallel: "nape", by: SEAM },
    back: edge([346, GROUND], 120, 350),
    backSeam: { parallel: "back", by: SEAM },
    chest: edge(NEEDLE_FOOT, 120, 330),
    chestSeam: { parallel: "chest", by: -SEAM },
    belly: edge([ELBOW[0] - 36, ELBOW[1] + 36 * Math.tan(Math.PI / 12)], 15, 120),
    bellySeam: { parallel: "belly", by: SEAM },
    shin: { from: [126, 220], to: [126, GROUND] },
    foreleg: { from: [152, GROUND], to: [152, 70] },
    forelegSeam: { parallel: "foreleg", by: SEAM },
    thigh: edge([176, GROUND], 75, 190),
    pawTop: edge([94, GROUND], 15, 40),
    footTop: edge([158, GROUND], 15, 40),
    tail: edge([416, GROUND], 165, 90),
  },
  shapes: [
    { name: "muzzle", outline: [
        ["topline", [115.4, 68.1]],
        ["throat", [104.4, 109]],
        ["jaw", [35.8, 109]],
        ["nose", [26, 92]],
      ] },
    { name: "skull", outline: [
        ["skull", [145.6, 43.1]],
        ["nape", [156.2, 82.6]],
        ["ear", [120.2, 73]],
        ["throatSeam", [126.9, 48.1]],
      ] },
    { name: "ear", outline: [["crown", [206, 96]], ["ear", [162.9, 84.4]], ["napeSeam", [151.4, 41.4]]], tone: 0.52 },
    { name: "throat", outline: [
        ["earSeam", [152, 87.7]],
        ["foreleg", [152, 266.8]],
        ["chest", [94.8, 167.8]],
        ["throatSeam", [118.7, 78.8]],
      ] },
    { name: "shoulder", outline: [["chestSeam", [152, 278.8]], ["belly", [126, 285.8]], ["shin", [126, 233.8]]] },
    { name: "foreleg", outline: [
        ["bellySeam", [152, 285]],
        ["foreleg", [152, 440]],
        ["ground", [94, 440]],
        ["pawTop", [126, 431.4]],
        ["shin", [126, 292]],
      ] },
    { name: "thigh", outline: [
        ["thigh", [197.9, 358.3]],
        ["chestSeam", [245, 440]],
        ["ground", [158, 440]],
        ["footTop", [177.4, 434.8]],
      ] },
    { name: "chest", outline: [["nape", [205, 264.6]], ["belly", [158, 277.2]], ["forelegSeam", [158, 89.3]]], tone: 0.75 },
    { name: "back", outline: [["napeSeam", [182.1, 156.2]], ["back", [239.4, 255.4]], ["belly", [210.8, 263.1]]], tone: 0.52 },
    { name: "flank", outline: [["thigh", [214, 298.2]], ["nape", [252, 440]], ["chest", [200.1, 350.1]]], tone: 0.75 },
    { name: "rump", outline: [
        ["bellySeam", [242.5, 260.8]],
        ["back", [346, 440]],
        ["ground", [258.2, 440]],
        ["napeSeam", [212.3, 268.9]],
      ], tone: 0.52 },
    { name: "tail", outline: [["tail", [416, 440]], ["ground", [352.9, 440]], ["backSeam", [341.4, 420]]], tone: 0.52 },
  ],
};
