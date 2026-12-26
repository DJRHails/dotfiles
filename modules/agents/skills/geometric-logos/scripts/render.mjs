#!/usr/bin/env node
// Render marks to SVG: render.mjs [--guides] [--nodes] [--no-ink] [--lines] [--out DIR] [mark.js ...]
// Exits 1 if a mark fails or has a join that misses, so publish.sh can use it as a gate.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { construct } from "../site/engine/construct.js";
import { LINE_WEIGHT, renderSvg } from "../site/engine/render.js";
import { marks } from "../site/marks/index.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    guides: { type: "boolean", default: false },
    nodes: { type: "boolean", default: false },
    "no-ink": { type: "boolean", default: false },
    lines: { type: "boolean", default: false },
    out: { type: "string", default: "." },
  },
});

const loadMark = async (path) => (await import(pathToFileURL(resolve(path)).href)).default;
const chosen = positionals.length ? await Promise.all(positionals.map(loadMark)) : marks;

mkdirSync(values.out, { recursive: true });
let failed = false;
for (const mark of chosen) {
  const file = resolve(values.out, `${mark.id}.svg`);
  try {
    const built = construct(mark);
    writeFileSync(file, renderSvg(mark, {
      guides: values.guides,
      nodes: values.nodes,
      ink: !values["no-ink"],
      lineWeight: values.lines ? LINE_WEIGHT : 0,
    }));
    const arcs = built.segments.filter((s) => s.curve).length;
    console.log(`${mark.id}: ${Object.keys(built.curves).length} curves, ${arcs} arcs, ${built.segments.length - arcs} lines -> ${file}`);
    for (const warning of built.warnings) console.warn(`  warning: ${warning}`);
    if (built.warnings.length) failed = true;
  } catch (error) {
    failed = true;
    console.error(`${mark.id}: ${error.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
