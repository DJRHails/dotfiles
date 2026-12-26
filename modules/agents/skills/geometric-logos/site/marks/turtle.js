// Radii are multiples of UNIT: head 1, rear flippers 2 and 2.5, shell 3, front flippers 4 and 5.
const UNIT = 35;
const GAP = 9;
const LEAN = 40;
const [SIN, COS] = [Math.sin((LEAN * Math.PI) / 180), Math.cos((LEAN * Math.PI) / 180)];
/** A point given with the turtle upright, turned to its heading. */
const at = (x, y) => [x * COS - y * SIN, x * SIN + y * COS];

export default {
  id: "turtle",
  title: "Sea turtle",
  logic: "Each pair of flippers is one crescent between two circles, and the rear crescent is the front one at half size. The same arcs carry on across the shell as its seams, with every gap cut by a concentric circle.",
  view: [-174, -143, 311, 311],
  theme: { paper: "#07434a", ink: "#c8f5d4", guide: "#ff8f8a" },
  curves: {
    shellRight: { centre: at(-36, 0), r: 3 * UNIT },
    shellLeft: { centre: at(36, 0), r: 3 * UNIT },
    haloRight: { concentric: "shellRight", grow: GAP },
    haloLeft: { concentric: "shellLeft", grow: GAP },
    headRight: { centre: at(-12, -112), r: UNIT },
    headLeft: { centre: at(12, -112), r: UNIT },
    frontLead: { centre: at(0, 52), r: 4 * UNIT },
    collar: { concentric: "frontLead", grow: GAP },
    frontTrail: { centre: at(0, 162), r: 5 * UNIT },
    frontSeam: { concentric: "frontTrail", grow: -GAP },
    rearLead: { centre: at(0, 118), r: 2 * UNIT },
    rearSeam: { concentric: "rearLead", grow: GAP },
    rearTrail: { centre: at(0, 173), r: 2.5 * UNIT },
  },
  shapes: [
    { name: "head", outline: [["+headLeft", at(0, -145), { round: 10 }], ["+headRight", at(20, -96)], ["-collar", at(-20, -96)]] },
    { name: "front plate", outline: [["+frontLead", at(27, -85)], ["+shellRight", at(69, -2)], ["-frontTrail", at(-69, -2)], ["+shellLeft", at(-27, -85)]] },
    { name: "middle plate", outline: [["+frontSeam", at(68, 8)], ["+shellRight", at(52, 58)], ["-rearSeam", at(-52, 58)], ["+shellLeft", at(-68, 8)]] },
    { name: "rear plate", outline: [["+rearLead", at(46, 66)], ["+shellRight", at(0, 98)], ["+shellLeft", at(-46, 66)]] },
    { name: "right front flipper", outline: [["+frontLead", at(139, 58)], ["-frontTrail", at(78, 5)], ["-haloRight", at(41, -82)]] },
    { name: "left front flipper", outline: [["-frontLead", at(-139, 58)], ["+frontTrail", at(-78, 5)], ["+haloLeft", at(-41, -82)]] },
    { name: "right rear flipper", outline: [["+rearLead", at(69, 121)], ["-rearTrail", at(30, 91)], ["-haloRight", at(54, 73)]] },
    { name: "left rear flipper", outline: [["-rearLead", at(-69, 121)], ["+rearTrail", at(-30, 91)], ["+haloLeft", at(-54, 73)]] },
  ],
};
