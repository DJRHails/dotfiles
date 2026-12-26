#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10"]
# ///
"""Recover the construction circles drawn over a logo reference image.

Finds the thin guide lines (red, or any tone that stands out from the artwork), then runs
RANSAC over their pixels: three pixels propose a circle, and the share of its visible
circumference that lands on guide pixels scores it. Survivors are refined by least squares.

    detect_construction.py seal.png --guide chroma --out seal.circles.json
"""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from reference_image import read_reference
from scipy import ndimage

SAMPLES_PER_CIRCLE = 180


def guide_strength(image: np.ndarray, guide: str) -> np.ndarray:
    """Return a per-pixel score for "this is a thin guide line"."""
    rgb = image.astype(float)
    if guide == "chroma":
        return rgb[..., 0] - rgb[..., 1:].mean(axis=2)
    lum = rgb.mean(axis=2).astype(np.float32)
    kernel = np.ones((5, 5), np.uint8)
    bright = cv2.morphologyEx(lum, cv2.MORPH_TOPHAT, kernel)
    dark = cv2.morphologyEx(lum, cv2.MORPH_BLACKHAT, kernel)
    return np.maximum(bright, dark)


def ridge_mask(strength: np.ndarray, threshold: float) -> np.ndarray:
    """Thin the guide response to pixels that are a local maximum across the line."""
    smooth = ndimage.gaussian_filter(strength, 0.6)
    horizontal = (smooth >= np.roll(smooth, 1, 1)) & (smooth >= np.roll(smooth, -1, 1))
    vertical = (smooth >= np.roll(smooth, 1, 0)) & (smooth >= np.roll(smooth, -1, 0))
    return (horizontal | vertical) & (smooth > threshold)


def circles_through(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Circumcircles (cx, cy, r) of three arrays of points."""
    ab, ac = b - a, c - a
    cross = 2 * (ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0])
    cross = np.where(np.abs(cross) < 1e-6, np.nan, cross)
    ab2, ac2 = (ab**2).sum(1), (ac**2).sum(1)
    ux = (ac[:, 1] * ab2 - ab[:, 1] * ac2) / cross
    uy = (ab[:, 0] * ac2 - ac[:, 0] * ab2) / cross
    return np.column_stack([a[:, 0] + ux, a[:, 1] + uy, np.hypot(ux, uy)])


def coverage(circles: np.ndarray, distance: np.ndarray, tol: float) -> tuple[np.ndarray, ...]:
    """Share of each circle's in-image circumference on a guide, and that visible share."""
    height, width = distance.shape
    angle = np.linspace(0, 2 * np.pi, SAMPLES_PER_CIRCLE, endpoint=False)
    x = np.rint(circles[:, :1] + circles[:, 2:] * np.cos(angle)).astype(int)
    y = np.rint(circles[:, 1:2] + circles[:, 2:] * np.sin(angle)).astype(int)
    inside = (x >= 0) & (x < width) & (y >= 0) & (y < height)
    hit = distance[y.clip(0, height - 1), x.clip(0, width - 1)] <= tol
    visible = inside.sum(1)
    return (hit & inside).sum(1) / np.maximum(visible, 1), visible / SAMPLES_PER_CIRCLE


def refine(circle: np.ndarray, points: np.ndarray, weights: np.ndarray) -> np.ndarray:
    """Weighted least-squares refit, tightening the inlier band each round."""
    for band in (2.0, 1.5, 1.0, 1.0):
        radial = np.hypot(*(points - circle[:2]).T) - circle[2]
        near = np.abs(radial) < band
        if near.sum() < 12:
            return circle
        p, w = points[near], np.sqrt(weights[near])
        design = np.column_stack([2 * p, np.ones(len(p))]) * w[:, None]
        cx, cy, k = np.linalg.lstsq(design, (p**2).sum(1) * w, rcond=None)[0]
        circle = np.array([cx, cy, np.sqrt(k + cx**2 + cy**2)])
    return circle


def detect(strength: np.ndarray, args: argparse.Namespace) -> list[dict]:
    """Greedy RANSAC: take the best circle, retire its pixels, repeat."""
    mask = ridge_mask(strength, args.threshold)
    distance = ndimage.distance_transform_edt(~mask)
    ys, xs = np.nonzero(mask)
    points = np.column_stack([xs, ys]).astype(float)
    weights = strength[ys, xs]
    free = np.ones(len(points), bool)
    rng = np.random.default_rng(0)
    found: list[dict] = []
    misses = 0
    while misses < 3 and len(found) < args.max_circles and free.sum() > 30:
        pool = points[free]
        pick = rng.integers(0, len(pool), (args.trials, 3))
        circles = circles_through(*(pool[pick[:, i]] for i in range(3)))
        ok = np.isfinite(circles).all(1)
        ok &= (circles[:, 2] > args.min_radius) & (circles[:, 2] < args.max_radius)
        circles = circles[ok]
        if not len(circles):
            misses += 1
            continue
        cover, visible = coverage(circles, distance, 1.0)
        cover[visible < 0.12] = 0
        # Prefer long arcs: a short arc reaches high coverage by luck.
        score = cover * np.minimum(1, visible * circles[:, 2] / 12)
        best = refine(circles[int(score.argmax())], points, weights)
        cover, visible = coverage(best[None], distance, 1.0)
        duplicate = any(np.abs(np.array(f["circle"]) - best).max() < 1.5 for f in found)
        retired = np.abs(np.hypot(*(points - best[:2]).T) - best[2]) < 1.2
        if cover[0] < args.min_coverage or duplicate:
            misses += 1
            continue
        free &= ~retired
        found.append(
            {
                "circle": [round(float(v), 2) for v in best],
                "coverage": round(float(cover[0]), 2),
                "visible": round(float(visible[0]), 2),
            }
        )
    return found


def relations(circles: np.ndarray, slack: float) -> list[str]:
    """Name the design logic: repeated radii, concentric pairs and tangent pairs."""
    notes = []
    order = np.argsort(circles[:, 2])
    families = np.split(order, np.nonzero(np.diff(circles[order, 2]) > slack)[0] + 1)
    for family in families:
        mean = circles[family, 2].mean()
        notes.append(f"radius {mean:.1f} x{len(family)}: {sorted(family.tolist())}")
    for i, a in enumerate(circles):
        for j, b in enumerate(circles[:i]):
            gap = np.hypot(*(a[:2] - b[:2]))
            if gap < slack:
                notes.append(f"{j} and {i} are concentric")
            elif abs(gap - a[2] - b[2]) < slack:
                notes.append(f"{j} and {i} touch from outside")
            elif abs(gap - abs(a[2] - b[2])) < slack:
                notes.append(f"{j} and {i} touch from inside")
    return notes


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("image", type=Path)
    parser.add_argument(
        "--guide",
        choices=["chroma", "tone"],
        default="chroma",
        help="chroma: red guides only; tone: any other colour, or grey",
    )
    parser.add_argument("--threshold", type=float, default=35)
    parser.add_argument("--crop", type=int, nargs=4, metavar=("X0", "Y0", "X1", "Y1"))
    parser.add_argument("--min-radius", type=float, default=6)
    parser.add_argument("--max-radius", type=float, default=600)
    parser.add_argument("--min-coverage", type=float, default=0.6)
    parser.add_argument("--max-circles", type=int, default=40)
    parser.add_argument("--trials", type=int, default=150_000)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--overlay", type=Path, help="write a 3x image with the circles drawn")
    args = parser.parse_args()

    bgr = read_reference(args.image)
    strength = guide_strength(bgr[..., ::-1], args.guide)
    if args.crop:
        x0, y0, x1, y1 = args.crop
        keep = np.zeros_like(strength)
        keep[y0:y1, x0:x1] = 1
        strength = strength * keep
    found = detect(strength, args)
    if not found:
        raise SystemExit(
            "no guide circles found: try --guide tone if the guides are not red, "
            "or lower --threshold or --min-coverage"
        )
    for i, item in enumerate(found):
        print(i, item["circle"], "coverage", item["coverage"], "visible", item["visible"])
    circles = np.array([item["circle"] for item in found])
    print("\n".join(relations(circles, slack=0.5)))
    if args.out:
        args.out.write_text(json.dumps(found, indent=1))
    if args.overlay:
        canvas = cv2.resize(bgr, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        for i, item in enumerate(found):
            cx, cy, r = ((v + 0.5) * 3 for v in item["circle"])
            colour = tuple(int(v) for v in np.random.default_rng(i).integers(60, 230, 3))
            cv2.circle(canvas, (round(cx), round(cy)), round(r - 1.5), colour, 2, cv2.LINE_AA)
            cv2.putText(canvas, str(i), (round(cx), round(cy)), 0, 0.7, colour, 2)
        cv2.imwrite(str(args.overlay), canvas)


if __name__ == "__main__":
    main()
