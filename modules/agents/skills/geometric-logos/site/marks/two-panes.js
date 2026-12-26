import { shatter } from "../engine/shatter.js";
import hound from "./hound-head.js";

const PANE = 10 * 10 ** (17 / 10);

export default shatter({
  ...hound,
  id: "two-panes",
  title: "Two panes",
  logic: "Two sheets of glass, cut from circles of one size, overlap across the hound's face. One covers the muzzle and the other the ear and neck; only where both agree is the light at full strength.",
  theme: { paper: "#15120c", ink: "#ffd27a", guide: "#5fb8c9" },
  curves: {
    ...hound.curves,
    firstPane: { through: [[535, 222], [577, 352]], r: PANE, near: [80, 440] },
    secondPane: { through: [[356, 304], [338, 455]], r: PANE, near: [840, 440] },
    sinew: { through: [[562, 425], [600, 880]], r: PANE, near: [150, 680] },
  },
}, {
  seam: 11,
  cracks: {
    first: { along: "firstPane", near: [560, 290] },
    second: { along: "secondPane", near: [345, 380] },
    nape: { along: "sinew", near: [640, 620] },
  },
  planes: {
    muzzle: { at: [220, 430], tone: 0.42 },
    face: { at: [500, 350], tone: 1 },
    ear: { at: [640, 250], tone: 0.42 },
    nape: { at: [720, 600], tone: 0.42 },
    throat: { at: [540, 830], tone: 0.3 },
  },
});
