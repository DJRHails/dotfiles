// One module, U. Handle and spout are rings one module thick, at 1:2 and 2:3.
const U = 24;
const at = (x, y) => [x * U, y * U];

const ONE = U;
const TWO = 2 * U;
const THREE = 3 * U;
const LID = 5 * U; // 3-4-5: centred four below the lid's edge, it is three wide each side
const GAP = U / 2;

export default {
  id: "teapot",
  title: "Teapot",
  logic: "The pot is six modules wide and five tall. The handle is half a ring with radii of one and two, and the spout is a quarter ring with radii of two and three, so both are one module thick. The lid is an arc of radius five that ends exactly above the sides of the pot.",
  view: [-3.25 * U, -9.25 * U, 13.5 * U, 10.5 * U],
  theme: { paper: "#ffc62e", ink: "#3b1145", guide: "#c01f5c" },
  curves: {
    table: { from: at(0, 0), to: at(6, 0) },
    rim: { parallel: "table", by: -5 * U },
    lidEdge: { parallel: "rim", by: -GAP },
    rightSide: { from: at(6, -5), to: at(6, 0) },
    leftSide: { parallel: "rightSide", by: 6 * U },
    footLeft: { centre: at(2, -2), r: TWO },
    footRight: { centre: at(4, -2), r: TWO },
    handleOuter: { centre: at(0, -3), r: TWO },
    handleInner: { concentric: "handleOuter", r: ONE },
    spoutOuter: { centre: at(6, -5), r: THREE },
    spoutInner: { concentric: "spoutOuter", r: TWO },
    lid: { centre: at(3, -1.5), r: LID },
    knob: { centre: at(3, -7), r: ONE },
  },
  shapes: [
    {
      name: "pot",
      outline: [
        ["rim", at(6, -5)],
        ["rightSide", at(6, -3)],
        ["-spoutInner", at(8, -5)],
        ["rim", at(9, -5)],
        ["+spoutOuter", at(6, -2)],
        ["+footRight", at(4, 0)],
        ["table", at(2, 0)],
        ["+footLeft", at(0.27, -1)],
        ["+handleOuter", at(0, -5)],
      ],
      holes: [[["-handleInner", at(0, -2)], ["leftSide", at(0, -4)]]],
    },
    {
      name: "lid",
      outline: [
        ["+lid", at(2.2, -6.4)],
        ["+knob", at(3.8, -6.4)],
        ["+lid", at(6, -5.5)],
        ["lidEdge", at(0, -5.5)],
      ],
    },
  ],
};
