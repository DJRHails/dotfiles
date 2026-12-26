#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10", "resvg-py>=0.2"]
# ///
"""Score a rendered mark against its reference image and draw where they differ.

The mark must use the reference's pixel coordinates. Overlap is intersection over union of
the ink; edge error is the distance from each outline to the other, in reference pixels.

    compare.py seal.png seal.svg --overlay seal.diff.png
"""

import argparse
import json
import re
from pathlib import Path

import cv2
import numpy as np
import resvg_py
from reference_image import read_reference
from scipy import ndimage

SCALE = 4
CONSTRUCTION_LAYER = re.compile(
    r"""(?xs)                          # verbose, dot matches newlines
    <g\ class="construction"[^>]*>     # guides or join points, as site/engine/render.js writes them
    .*?                                # neither group nests another <g>
    </g>
    """
)


def ink_of_reference(bgr: np.ndarray, light_ink: bool, level: float) -> np.ndarray:
    tone = (bgr.max(axis=2).astype(np.float32) + bgr.min(axis=2)) / 2
    tone = 255 - tone if light_ink else tone
    big = cv2.resize(tone, None, fx=SCALE, fy=SCALE, interpolation=cv2.INTER_CUBIC)
    return big < level


def without_specks(mask: np.ndarray, area: float) -> np.ndarray:
    """Drop ink islands below `area` px2: crumbs of guide line and JPEG noise, not artwork."""
    labels, count = ndimage.label(mask)
    sizes = ndimage.sum_labels(mask, labels, np.arange(count + 1))
    return (sizes >= area * SCALE**2)[labels] & mask


def ink_of_mark(svg: str, width: int, height: int) -> np.ndarray:
    """Rasterise on the reference grid; pixel centres sit half a pixel off the SVG origin."""
    svg = re.sub(r'viewBox="[^"]*"', f'viewBox="-0.5 -0.5 {width} {height}"', svg, count=1)
    svg = re.sub(r"<rect[^>]*/>", "", svg, count=1)
    svg = CONSTRUCTION_LAYER.sub("", svg)
    svg = re.sub(r'<g opacity="[^"]*">', "<g>", svg)  # a pale `tone` is still ink
    png = resvg_py.svg_to_bytes(svg_string=svg, width=width * SCALE, height=height * SCALE)
    return cv2.imdecode(np.frombuffer(bytes(png), np.uint8), cv2.IMREAD_UNCHANGED)[..., 3] > 127


def edge(mask: np.ndarray) -> np.ndarray:
    return mask & ~ndimage.binary_erosion(mask)


def edge_errors(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    to_a = ndimage.distance_transform_edt(~edge(a))
    to_b = ndimage.distance_transform_edt(~edge(b))
    return np.concatenate([to_b[edge(a)], to_a[edge(b)]]) / SCALE


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("reference", type=Path)
    parser.add_argument("svg", type=Path)
    parser.add_argument("--light-ink", action="store_true")
    parser.add_argument("--level", type=float, default=128)
    parser.add_argument("--crop", type=int, nargs=4, metavar=("X0", "Y0", "X1", "Y1"))
    parser.add_argument(
        "--mask",
        type=int,
        nargs=4,
        action="append",
        default=[],
        metavar=("X0", "Y0", "X1", "Y1"),
        help="ignore a rectangle, repeatable",
    )
    parser.add_argument("--speck", type=float, default=6, help="ignore smaller islands, px2")
    parser.add_argument("--overlay", type=Path, help="black: agree, red: missing, blue: extra")
    parser.add_argument("--min-overlap", type=float, help="exit 1 below this overlap")
    args = parser.parse_args()

    bgr = read_reference(args.reference, paper=0 if args.light_ink else 255)
    height, width = bgr.shape[:2]
    x0, y0, x1, y1 = args.crop or (0, 0, width, height)
    keep = np.zeros((height * SCALE, width * SCALE), bool)
    keep[y0 * SCALE : y1 * SCALE, x0 * SCALE : x1 * SCALE] = True
    for mx0, my0, mx1, my1 in args.mask:
        keep[my0 * SCALE : my1 * SCALE, mx0 * SCALE : mx1 * SCALE] = False

    reference = ink_of_reference(bgr, args.light_ink, args.level) & keep
    reference = without_specks(reference, args.speck)
    mark = ink_of_mark(args.svg.read_text(), width, height) & keep
    if not mark.any() or not reference.any():
        raise SystemExit("nothing to compare: check the coordinates, --level and --light-ink")
    overlap = (reference & mark).sum() / (reference | mark).sum()
    errors = edge_errors(reference, mark)
    size = max(np.ptp(np.nonzero(mark)[0]), np.ptp(np.nonzero(mark)[1])) / SCALE
    print(
        json.dumps(
            {
                "mark": args.svg.stem,
                "overlap": round(float(overlap), 4),
                "edge_mean_px": round(float(errors.mean()), 2),
                "edge_p95_px": round(float(np.percentile(errors, 95)), 2),
                "edge_max_px": round(float(errors.max()), 1),
                "mark_size_px": round(float(size)),
            }
        )
    )
    if args.overlay:
        canvas = np.full((*mark.shape, 3), 255, np.uint8)
        canvas[reference & mark] = (60, 60, 60)
        canvas[reference & ~mark] = (40, 40, 235)
        canvas[mark & ~reference] = (235, 110, 30)
        cv2.imwrite(str(args.overlay), canvas[y0 * SCALE : y1 * SCALE, x0 * SCALE : x1 * SCALE])
    if args.min_overlap and overlap < args.min_overlap:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
