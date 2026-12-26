---
name: geometric-logos
description: Design, replicate and edit logos built from circles, arcs and straight lines, with the construction lines as a layer you can show or hide. Use when asked to make a geometric or "golden ratio" style logo, rebuild a logo or animal mark from its construction circles, turn a raster logo into clean arc-based SVG, or show a logo's construction. Includes worked marks (originals and studies of existing logos), a circle detector, an outline fitter, a scorer and an interactive bench (logos.hails.info). Not for illustration, gradients or freehand lettering.
---

# Geometric logos

A mark is a set of named circles and lines, plus outlines that walk along them. The engine works
out the exact crossings and writes SVG arcs, so the construction and the logo cannot drift apart.

The bench at https://logos.hails.info/index.html shows the worked marks: originals designed with
this skill, and studies of existing logos. It toggles the construction lines, ink and join points,
draws the mark as fill or lines, recolours it, replays the build, lets you drag circles, and
exports SVG. Its source is `site/`; run it locally with `python3 -m http.server -d site`.

## Write a mark

One file per mark in `site/marks/`, listed in `site/marks/index.js` under `originals` or `studies`.
Themes are `#rrggbb`. `panda.js` is the best example of repeated radii, `greyhound.js` of
`tangentTo`, `knot.js` of rotation and weaving, `rhino.js` of strokes, `otter.js` of
gaps that draw limbs, and `on-point.js` of a silhouette cut into glass.

```js
const PAW = 20; // one constant per radius family
export default {
  id: "leaf", title: "Leaf", logic: "Why it is built this way, in a sentence or two.",
  view: [0, 0, 100, 100],
  theme: { paper: "#ffffff", ink: "#111111", guide: "#e0202b" },
  curves: {
    left: { centre: [35, 50], r: 30 },
    right: { centre: [65, 50], r: 30 },
  },
  shapes: [{ name: "leaf", outline: [["+left", [50, 76]], ["+right", [50, 24], { round: 2 }]] }],
};
```

**Curves** (define a curve before anything that refers to it):

| definition | meaning |
| --- | --- |
| `{ centre, r }` | circle |
| `{ concentric: "a", r }` or `{ concentric: "a", grow: 6 }` | same centre as `a` |
| `{ tangentTo: ["a", "b"], r, near }` | circle of radius `r` touching both; `near` is its rough centre |
| `{ through: [p, q], r, near }` | circle of radius `r` through two points |
| `{ from, to }` | line |
| `{ tangentTo: ["a", "b"], near }` | line touching both; `near` is its rough midpoint; a point may replace either name |
| `{ parallel: "l", by }` | parallel line |

**Outlines** are lists of `[curve, node, options?]`. `"+a"` follows circle `a` clockwise on
screen, `"-a"` anticlockwise, `"l"` follows line `l`, and `"line"` is a straight segment. The node
is roughly where that edge ends; the engine snaps it to the nearest crossing with the next edge.
`{ round: 3 }` rounds that corner. An outline that is just `"a"` is the whole circle.
A shape may also have `holes: [outline, ...]`, or `stroke`, `open: true`, `start` and `cap` for line art.
`tone` (0 to 1) sets a shape's opacity, for facets that catch the light differently. Shapes that
touch should be one outline, or their shared edges show when the mark is drawn as lines.

Render with `node scripts/render.mjs --guides --nodes --out DIR [mark.js]`, and add `--lines` for
the outline instead of the fill. A warning that two
curves miss each other means a join is wrong, and the script exits 1: use `tangentTo` rather than
nudging numbers.

## Design logic to aim for

- **Few radii.** Measured on professional marks, sizes repeat: the panda's ears and paws are one
  circle, and the fox's back, nape and ribs are another. Name each family as a constant.
- **Tangent joins.** Where a curve should flow, the two circles touch (centre distance equals the
  sum or difference of the radii). Where it should turn sharply, they cross.
- **A scale, if one helps.** The rhino's six sizes are 64 × 1.618ⁿ and the plane's ring is 2:3.
  Don't claim a golden ratio that the numbers don't show.
- **Constant gaps.** Negative-space cuts are concentric offsets of the curve they run beside.
- **Straight against round.** Limbs, ground and grid stay straight so the arcs read.
- Check it at 24 px with the lines hidden. The construction justifies nothing if the silhouette fails.

## Design an original

Draw first, then construct. Marks assembled from a few circles come out as icons: stiff, with tubes
for necks and wedges for legs. The good ones start as a drawing with gesture, weight and real joints.

1. **Sketch** flat black on white: many ideas, a pose caught mid-action, few details. An image model
   makes a good sketchbook. Ask for a second pass that reduces the best ones to long arcs and
   straight cuts, 2 to 6 shapes and one gap width. Pick hard; most sketches should be dropped.
2. **Construct** a draft: `scripts/construct_sketch.py sketch.png mark.js`. It pulls smooth
   joins tangent to within a few degrees, merges arcs that share a circle, and puts every radius on
   one ladder. If the stray it prints is far above `--tolerance`, an outline has come loose: compare
   the render with the sketch, and enlarge or simplify the sketch if a join is lost. Raise `--sigma`
   and `--tolerance` for fewer, longer arcs, and `--share` when an outer edge should be one circle.
3. **Finish by hand.** The draft has machine faults: short arcs where one sweep belongs, nicks at the
   ends of gaps, fussy feet. Replace runs of arcs, simplify, and name the curves for what they draw.
4. **Compare** it in plain black beside `wolf.js` and `panda.js`. If it looks like the amateur's, go
   back to the sketch, not to the numbers.

**Glass.** `shatter(mark, { cracks, seam, planes })` in `site/engine/shatter.js` cuts a finished
silhouette into shards, keeping its arcs exact. Cracks must follow the form. Glass breaks from
notches, and an animal's notches are its anatomy: run `between` cracks from one landmark to another
(armpit to withers, flank to croup, throat to nape), and let `along` cracks carry the outline's own
circles inward. Each shard is then a plane of the body, which `planes` names and gives a `tone`.
A crack may not run through a hole or across a gap between two limbs.
Put the brightest tones where the mark's idea is. A tone of 0 leaves a pane out, but keeps its
construction lines.

**Meaning.** If the mark stands for something, avoid the obvious emblem (a magnifying glass, a shield).
List ideas with how likely anyone would be to think of each, and work from the unlikely end. The
best can be shown by one change to the animal: a paw held off the ground, a pane left out.

## Replicate a reference

Work in the reference's own pixel coordinates, so scoring needs no alignment.

1. **Recover the circles**, if the image shows them. The default finds red guides only; use
   `--guide tone` for grey or any other colour. Lower `--min-coverage` to about 0.45 when artwork hides much of a circle. The report lists repeated
   radii and tangent pairs, which are the logic to encode. Check any circle with coverage below
   about 0.7 against the overlay before you trust it.
   `scripts/detect_construction.py ref.png --out circles.json --overlay circles.png`
2. **Explain the outline** as arcs and lines, snapping to those circles. Without guides, leave out
   `--circles`; it infers the arcs. Use `--light-ink` for a pale mark on a dark ground.
   `scripts/fit_outline.py ref.png --circles circles.json --overlay fit.png`
3. **Write the mark by hand from that output.** Merge near-equal radii into constants, replace
   near-tangent pairs with `tangentTo`, and drop spans under about 2 px (they are blur).
4. **Score it.** `scripts/compare.py ref.png out/mark.svg --overlay diff.png` draws missing ink red
   and extra ink blue. Look at the picture as well as the number: a thin even fringe is
   antialiasing, but a one-sided fringe means a shifted circle. The ten studies score 0.92 to
   0.99 overlap, the lowest being the smallest references.

`--crop` and `--mask` exclude captions and arrows. Replicas of other people's logos are for study:
say so wherever they are shown, and design something new for real use.

## Publish

`scripts/publish.sh` syncs `site/` to the public bench. Tests: `node --test
tests/geometric-logos.test.mjs` from the dotfiles root.
