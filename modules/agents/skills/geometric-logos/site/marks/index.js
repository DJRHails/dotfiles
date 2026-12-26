import fox from "./fox.js";
import greyhound from "./greyhound.js";
import hare from "./hare.js";
import horse from "./horse.js";
import ibex from "./ibex.js";
import knot from "./knot.js";
import missingPane from "./missing-pane.js";
import onPoint from "./on-point.js";
import otter from "./otter.js";
import panda from "./panda.js";
import plane from "./plane.js";
import raven from "./raven.js";
import rhino from "./rhino.js";
import seal from "./seal.js";
import secondAccount from "./second-account.js";
import spaceship from "./spaceship.js";
import stag from "./stag.js";
import twoPanes from "./two-panes.js";
import whale from "./whale.js";
import wolf from "./wolf.js";

/** Designed with this skill. The glass hounds are cut from three plain hounds, which are not listed. */
export const originals = [
  twoPanes, onPoint, missingPane, secondAccount,
  otter, horse, raven, whale, hare, ibex,
];
/** Existing logos, redrawn to learn from. */
export const studies = [seal, fox, panda, wolf, spaceship, knot, plane, stag, greyhound, rhino];
export const marks = [...originals, ...studies];
