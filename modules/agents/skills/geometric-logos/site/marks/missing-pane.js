import { shatter } from "../engine/shatter.js";
import hound from "./seated-hound.js";

export default shatter({
  ...hound,
  id: "missing-pane",
  title: "One pane missing",
  logic: "The hound looks back over its shoulder at the one pane that is not there. The panes around it are cut from joint to joint, so their edges give the lost one its exact shape; it is still in the construction lines.",
  theme: { paper: "#e9eee9", ink: "#0f3a33", guide: "#e0552f" },
}, {
  seam: 7,
  cracks: {
    collar: { between: [[390, 177], [452, 258]] },
    brow: { between: [[531, 204], [505, 275]] },
    neckBase: { between: [[333, 337], [500, 381]] },
    farElbow: { between: [[355, 560], [428, 540]] },
    elbow: { between: [[428, 540], [488, 606]] },
    breastbone: { between: [[428, 540], [500, 381]] },
    blade: { between: [[488, 606], [585, 433]] },
    withers: { between: [[474, 437], [545, 505]] },
    loin: { between: [[639, 627], [672, 545]] },
    dock: { between: [[698, 676], [717, 717]] },
    tailRoot: { between: [[717, 722], [712, 763]] },
    hock: { between: [[645, 802], [662, 826]] },
  },
  planes: {
    skull: { at: [460, 200], tone: 0.8 },
    muzzle: { at: [560, 265], tone: 1 },
    neck: { at: [390, 290], tone: 0.62 },
    breast: { at: [380, 460], tone: 1 },
    withers: { at: [530, 440], tone: 0.8 },
    shoulder: { at: [485, 520], tone: 0 },
    ribs: { at: [580, 540], tone: 0.62 },
    loin: { at: [675, 610], tone: 1 },
    farForeleg: { at: [385, 700], tone: 0.62 },
    foreleg: { at: [450, 700], tone: 1 },
    haunch: { at: [610, 720], tone: 0.8 },
    foot: { at: [560, 825], tone: 0.5 },
    tail: { at: [600, 885], tone: 0.62 },
  },
});
