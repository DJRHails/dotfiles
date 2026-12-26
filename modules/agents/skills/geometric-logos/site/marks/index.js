import fox from "./fox.js";
import greyhound from "./greyhound.js";
import knot from "./knot.js";
import panda from "./panda.js";
import plane from "./plane.js";
import rhino from "./rhino.js";
import seal from "./seal.js";
import spaceship from "./spaceship.js";
import stag from "./stag.js";
import wolf from "./wolf.js";

/** Designed with this skill. */
export const originals = [];
/** Existing logos, redrawn to learn from. */
export const studies = [seal, fox, panda, wolf, spaceship, knot, plane, stag, greyhound, rhino];
export const marks = [...originals, ...studies];
