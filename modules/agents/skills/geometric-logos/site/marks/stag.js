// Four verticals and two horizontals make the frame. Half rings make the antlers.
const [NECK, FORELEG, HIND_INNER, HIND_OUTER] = [117, 134.1, 178.1, 185.2];
const [BACK, BELLY, HOOF] = [463.2, 491.2, 529.2];
const ANTLER = [122, 384.6];
const TINE = [122, 400.3];

const vertical = (x) => ({ from: [x, 340], to: [x, 536] });
const horizontal = (y) => ({ from: [104, y], to: [208, y] });

export default {
  id: "stag",
  title: "Stag",
  logic: "The antlers are two half rings, cut exactly at their centres. Four verticals set the neck and legs, two horizontals set the back and belly, and three circles round the chest, rump and hock.",
  view: [50, 328, 172, 214],
  theme: { paper: "#f8f7f3", ink: "#2c1a24", guide: "#a58f8a" },
  curves: {
    neck: vertical(NECK),
    foreleg: vertical(FORELEG),
    hindInner: vertical(HIND_INNER),
    hindOuter: vertical(HIND_OUTER),
    back: horizontal(BACK),
    belly: horizontal(BELLY),
    antlerOuter: { centre: ANTLER, r: 47.8 },
    antlerInner: { concentric: "antlerOuter", r: 42.8 },
    tineOuter: { centre: TINE, r: 29.4 },
    tineInner: { concentric: "tineOuter", r: 25.4 },
    chest: { centre: [137, 471.2], r: 20 },
    chestGap: { centre: [133.5, 468.5], r: 26.4 },
    rump: { centre: [173.6, 474.8], r: 11.6 },
    hock: { centre: [200.2, 492.2], r: 19.7 },
    withers: { centre: [115.7, 471.7], r: 21.2 },
    farKnee: { centre: [153.2, 508.6], r: 14.4 },
    farForelegBack: { through: [[124.9, HOOF], [131.8, 494.8]], r: 72, near: [196, 528] },
    forelegBack: { through: [[142.7, HOOF], [152.1, BELLY]], r: 72, near: [214, 528] },
    farHindBack: { through: [[162.4, HOOF], [169.2, 507.8]], r: 72, near: [232, 540] },
  },
  shapes: [
    {
      name: "antlers, head and body",
      outline: [
        ["-antlerOuter", [NECK, 432.1]],
        ["neck", [NECK, 474]],
        ["-chest", [FORELEG, 491.4]],
        ["foreleg", [FORELEG, HOOF]],
        ["line", [142.7, HOOF]],
        ["+forelegBack", [152.1, BELLY]],
        ["belly", [164.6, BELLY]],
        ["line", [HIND_INNER, 507.2]],
        ["hindInner", [HIND_INNER, HOOF]],
        ["line", [HIND_OUTER, HOOF]],
        ["hindOuter", [HIND_OUTER, 505.2]],
        ["+hock", [183.6, 482]],
        ["-rump", [174.2, BACK]],
        ["back", [135.3, BACK], { round: 5 }],
        ["-withers", [121.2, 451.2]],
        ["line", [121, 447.4]],
        ["line", [132.4, 451.4], { round: 5 }],
        ["line", [137, 448.8], { round: 5 }],
        ["line", [149.8, 448.4], { round: 2.2 }],
        ["line", [143.4, 440.6], { round: 12 }],
        ["line", [130.2, 431.7]],
        ["-antlerOuter", [169.8, ANTLER[1]]],
        ["line", [164.8, ANTLER[1]]],
        ["+antlerInner", [140.4, 423.3]],
        ["-tineOuter", [151.4, TINE[1]]],
        ["line", [147.4, TINE[1]]],
        ["+tineInner", [96.6, TINE[1]]],
        ["line", [92.6, TINE[1]]],
        ["-tineOuter", [103.6, 423.3]],
        ["+antlerInner", [79.2, ANTLER[1]]],
        ["line", [74.2, ANTLER[1]]],
      ],
    },
    {
      name: "far foreleg",
      outline: [
        ["neck", [NECK, HOOF]],
        ["line", [124.9, HOOF]],
        ["+farForelegBack", [131.8, 494.8]],
        ["+chestGap", [NECK, 489.3]],
      ],
    },
    {
      name: "far hind leg",
      outline: [
        ["line", [160.4, 507.6]],
        ["line", [153.6, HOOF]],
        ["line", [162.4, HOOF]],
        ["+farHindBack", [169.2, 507.8]],
        ["line", [166.5, 502.5]],
        ["-farKnee", [153.7, 494.3]],
      ],
    },
  ],
};
