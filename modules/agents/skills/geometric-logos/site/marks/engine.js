// One module, U. Every position and radius is a whole or half number of modules.
const U = 24;
const at = (x, y) => [x * U, y * U];

const SMALL = U; // front wheels and the two cuts that flare the funnel
const DRIVING = 2 * U;
const BOILER = 3 * U;
const GAP = U / 2;

export default {
  id: "engine",
  title: "Steam engine",
  logic: "Everything sits on a grid of one module. The small wheels and the flare of the funnel have a radius of one, the driving wheel two, and the boiler is three deep with a semicircular nose. The gaps around the wheels are half a module.",
  view: [-1.25 * U, -9.75 * U, 12 * U, 11 * U],
  theme: { paper: "#1238a0", ink: "#dff1ff", guide: "#ff8a66" },
  curves: {
    cabBack: { from: at(0, -8.5), to: at(0, 0) },
    cabFront: { parallel: "cabBack", by: -3.5 * U },
    underside: { from: at(0, -2.5), to: at(9, -2.5) },
    boilerTop: { parallel: "underside", by: -BOILER },
    lip: { parallel: "boilerTop", by: -2 * U },
    stemFront: { parallel: "cabBack", by: -8 * U },
    roof: { parallel: "lip", by: -U },
    drivingWheel: { centre: at(2, -2), r: DRIVING },
    arch: { concentric: "drivingWheel", grow: GAP },
    middleWheel: { centre: at(5.5, -1), r: SMALL },
    frontWheel: { centre: at(8, -1), r: SMALL },
    nose: { centre: at(8, -4), r: BOILER / 2 },
    flareBack: { centre: at(6, -6.5), r: SMALL },
    flareFront: { centre: at(9, -6.5), r: SMALL },
  },
  shapes: [
    {
      name: "body",
      outline: [
        ["cabBack", at(0, -8.5)],
        ["roof", at(3.5, -8.5)],
        ["cabFront", at(3.5, -5.5)],
        ["boilerTop", at(7, -5.5)],
        ["line", at(7, -6.5)],
        ["-flareBack", at(6, -7.5)],
        ["line", at(6, -8)],
        ["line", at(9, -8)],
        ["line", at(9, -7.5)],
        ["-flareFront", at(8, -6.5)],
        ["stemFront", at(8, -5.5)],
        ["+nose", at(8, -2.5)],
        ["underside", at(4.45, -2.5)],
        ["-arch", at(0, -3.5)],
      ],
      holes: [[["lip", at(2.5, -7.5)], ["line", at(2.5, -6)], ["line", at(1, -6)], ["line", at(1, -7.5)]]],
    },
    { name: "driving wheel", outline: "drivingWheel" },
    { name: "middle wheel", outline: "middleWheel" },
    { name: "front wheel", outline: "frontWheel" },
  ],
};
