const step = (n) => 10 * 10 ** (n / 10);
const GAP = 24; // every white line, and every throat band between them
const CHEST = [462, 182]; // the one centre of the throat pleats
const PLEAT_TIP = [316, 668]; // where the lowest band runs out

// The flukes are drawn in their own frame (u across, v along the tail) and mirrored about it.
const NOTCH = [252, 808];
const [ACROSS, ALONG] = [[0.996, -0.09], [0.09, 0.996]];
const fluke = (u, v) => [0, 1].map((i) => NOTCH[i] + u * ACROSS[i] + v * ALONG[i]);

export default {
  id: "whale",
  title: "Breaching whale",
  logic: "The throat pleats share their centres, so the bands and the white lines between them are one width until they taper towards the tail. The fluke blades are one shape and its mirror image.",
  view: [-16, 24, 1032, 1032],
  theme: { paper: "#e6eef3", ink: "#0f2f4a", guide: "#e2603a" },
  curves: {
    headTop: { centre: [988, 1176], r: step(20) },
    back: { tangentTo: ["headTop", [238, 689]], r: step(16), near: [636, 689] },
    snout: { tangentTo: ["headTop", [893, 209]], r: step(8), near: [846, 251] },

    mouthTop: { centre: [990, 833], r: step(18) },
    mouthBottom: { concentric: "mouthTop", grow: -GAP },
    lip: { from: [868, 282], to: [642, 390] },
    mouthCornerTop: { tangentTo: ["mouthTop", [677, 325]], r: step(9), near: [755, 334] },
    mouthCornerBottom: { concentric: "mouthCornerTop", grow: -GAP },
    cheekTop: { tangentTo: ["mouthCornerTop", [625, 331]], r: step(7), near: [625, 285] },
    cheekBottom: { concentric: "cheekTop", grow: GAP },
    mouthEnd: { tangentTo: ["cheekTop", [612, 353]], near: [640, 338] },
    chin: { centre: [823, 232], r: step(9) },

    bellyEdge: { centre: CHEST, r: step(16) - GAP },
    lowerPleatBottom: { concentric: "bellyEdge", grow: -GAP },
    lowerPleatTop: { concentric: "bellyEdge", grow: -2 * GAP },
    upperPleatBottom: { concentric: "bellyEdge", grow: -3 * GAP },
    upperPleatTop: { concentric: "bellyEdge", grow: -4 * GAP },

    throatEdge: { tangentTo: ["bellyEdge", "chin"], r: step(13), near: [955, 483] },
    lowerThroatBottom: { concentric: "throatEdge", grow: GAP },
    lowerThroatTop: { concentric: "throatEdge", grow: 2 * GAP },

    flankEdge: { tangentTo: ["bellyEdge", PLEAT_TIP], r: step(16), near: [568, 962] },
    lowerFlankBottom: { tangentTo: ["lowerPleatBottom", PLEAT_TIP], r: step(15), near: [530, 890] },
    lowerFlankTop: { concentric: "lowerFlankBottom", grow: GAP },
    tailInner: { tangentTo: ["upperPleatTop", [280, 730]], r: step(15), near: [596, 741] },
    pleatEnds: { concentric: "tailInner", grow: -GAP },

    farFlipperTop: { through: [[228, 212], [533, 312]], r: step(16), near: [270, 600] },
    farFlipperGap: { concentric: "farFlipperTop", grow: GAP },
    farFlipperUnder: { through: [[228, 212], [411, 334]], r: step(17), near: [20, 670] },
    farFlipperUnderGap: { concentric: "farFlipperUnder", grow: -GAP },

    nearFlipperRoot: { concentric: "bellyEdge", grow: GAP },
    nearFlipperBack: { through: [[612, 551], [580, 716]], r: step(14), near: [360, 565] },
    nearFlipperFront: { through: [[702, 500], [580, 716]], r: step(14), near: [451, 510] },

    leftLead: { centre: fluke(-36, 73), r: step(11) },
    rightLead: { centre: fluke(36, 73), r: step(11) },
    leftFlare: { tangentTo: ["back", "leftLead"], r: step(10), near: [110, 670] },
    rightFlare: { tangentTo: ["tailInner", "rightLead"], r: step(10), near: [400, 660] },
    leftTrail: { centre: fluke(-71, 160), r: step(11) },
    rightTrail: { centre: fluke(71, 160), r: step(11) },
    leftLobe: { tangentTo: ["leftTrail", NOTCH], near: fluke(-66, -45), r: step(9) },
    rightLobe: { tangentTo: ["rightTrail", NOTCH], near: fluke(66, -45), r: step(9) },
  },
  shapes: [
    {
      name: "body",
      outline: [
        ["-cheekBottom", [688, 326]],
        ["+mouthCornerBottom", [730, 279]],
        ["+mouthBottom", [902, 227]],
        ["+chin", [862, 301]],
        ["-throatEdge", [789, 373]],
        ["+bellyEdge", [527, 555]],
        ["-flankEdge", PLEAT_TIP],
        ["+lowerFlankBottom", [520, 537]],
        ["-lowerPleatBottom", [773, 363]],
        ["+lowerThroatBottom", [856, 283]],
        ["lip", [801, 299]],
        ["-lowerThroatTop", [757, 353]],
        ["+lowerPleatTop", [515, 519]],
        ["-lowerFlankTop", [354, 584]],
        ["+pleatEnds", [532, 457]],
        ["-upperPleatBottom", [715, 348]],
        ["lip", [663, 366]],
        ["+upperPleatTop", [527, 439]],
        ["-tailInner", [315, 640]],
        ["-rightFlare", [360, 770]],
        ["+rightLead", [401, 869]],
        ["-rightTrail", [327, 837]],
        ["+rightLobe", [252, 807]],
        ["+leftLobe", [192, 848]],
        ["-leftTrail", [97, 895]],
        ["+leftLead", [160, 775]],
        ["-leftFlare", [239, 653]],
        ["+back", [411, 359]],
        ["+farFlipperUnderGap", [452, 425]],
        ["line", [452, 382]],
        ["-farFlipperUnder", [228, 212]],
        ["+farFlipperTop", [570, 368]],
        ["line", [570, 330]],
        ["-farFlipperGap", [533, 286]],
        ["+headTop", [860, 184]],
        ["+snout", [893, 209]],
        ["-mouthTop", [722, 262]],
        ["-mouthCornerTop", [680, 309]],
        ["+cheekTop", [660, 331]],
        ["mouthEnd", [612, 353]],
      ],
    },
    {
      name: "near flipper",
      outline: [
        ["-nearFlipperRoot", [702, 500]],
        ["+nearFlipperFront", [580, 716]],
        ["-nearFlipperBack", [612, 551]],
      ],
    },
  ],
};
