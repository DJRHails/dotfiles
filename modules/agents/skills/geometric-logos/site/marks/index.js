import barnOwl from "./barn-owl.js";
import engine from "./engine.js";
import fox from "./fox.js";
import ginkgo from "./ginkgo.js";
import glassHoundHead from "./glass-hound-head.js";
import glassHoundSitting from "./glass-hound-sitting.js";
import greyhound from "./greyhound.js";
import hare from "./hare.js";
import heron from "./heron.js";
import knot from "./knot.js";
import panda from "./panda.js";
import pineapple from "./pineapple.js";
import plane from "./plane.js";
import rhino from "./rhino.js";
import seal from "./seal.js";
import seatedHound from "./seated-hound.js";
import shatteringHound from "./shattering-hound.js";
import spaceship from "./spaceship.js";
import stag from "./stag.js";
import teapot from "./teapot.js";
import turtle from "./turtle.js";
import wolf from "./wolf.js";

/** Designed with this skill. */
export const originals = [
  shatteringHound, seatedHound, glassHoundSitting, glassHoundHead,
  barnOwl, heron, teapot, hare, turtle, pineapple, engine, ginkgo,
];
/** Existing logos, redrawn to learn from. */
export const studies = [seal, fox, panda, wolf, spaceship, knot, plane, stag, greyhound, rhino];
export const marks = [...originals, ...studies];
