#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "scikit-image>=0.24", "opencv-python-headless>=4.10"]
# ///
"""Explain a logo silhouette as the fewest arcs and lines, preferring known circles.

Traces the sub-pixel outline, then a dynamic program picks breakpoints and a curve per span.
A circle from detect_construction.py costs less than a free arc, so spans snap to the
designer's own geometry. The printed edges use the mark format's [curve, node] notation.

    fit_outline.py seal.png --circles seal.circles.json --overlay seal.fit.png
"""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from skimage import measure

GUIDE_COST, LINE_COST, ARC_COST = 7.0, 10.0, 15.0


def tone_image(rgb: np.ndarray, dark_ink: bool) -> np.ndarray:
    """Mid-range tone: a coloured guide on an edge lands halfway, so the edge stays centred."""
    tone = (rgb.max(axis=2).astype(float) + rgb.min(axis=2)) / 2
    return tone if dark_ink else 255 - tone


def resample(contour: np.ndarray, step: float) -> np.ndarray:
    """Evenly spaced points along a closed contour, as (x, y)."""
    points = contour[:, ::-1]
    length = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))])
    at = np.arange(0, length[-1], step)
    return np.column_stack([np.interp(at, length, points[:, i]) for i in range(2)])


def start_at_corner(points: np.ndarray, reach: int = 6) -> np.ndarray:
    """Rotate the contour so it starts at its sharpest corner, which is always a breakpoint."""
    ahead = np.roll(points, -reach, axis=0) - points
    behind = points - np.roll(points, reach, axis=0)
    turn = np.abs(
        np.arctan2(ahead[:, 0] * behind[:, 1] - ahead[:, 1] * behind[:, 0], (ahead * behind).sum(1))
    )
    return np.roll(points, -int(turn.argmax()), axis=0)


def running(values: np.ndarray) -> np.ndarray:
    return np.concatenate([np.zeros((1, *values.shape[1:])), np.cumsum(values, axis=0)])


class SpanFitter:
    """Scores any span of a contour against a line, a free arc and the known circles."""

    def __init__(self, points: np.ndarray, circles: np.ndarray, sigma: float) -> None:
        self.points, self.circles, self.sigma = points, circles, sigma
        self.origin = points.mean(0)
        x, y = (points - self.origin).T
        z = x * x + y * y
        one = np.ones_like(x)
        self.moments = running(
            np.stack([one, x, y, x * x, x * y, y * y, z, x * z, y * z, z * z], axis=1)
        )
        radial = (
            np.hypot(
                x[:, None] - (circles[:, 0] - self.origin[0]),
                y[:, None] - (circles[:, 1] - self.origin[1]),
            )
            - circles[:, 2]
        )
        self.guide_sse = running(radial**2)

    def costs(self, starts: np.ndarray, stop: int) -> tuple[np.ndarray, np.ndarray]:
        """Best cost and curve index (-1 line, -2 free arc, k circle) for each span."""
        n, sx, sy, sxx, sxy, syy, sz, sxz, syz, szz = (self.moments[stop] - self.moments[starts]).T
        cxx, cyy, cxy = sxx - sx * sx / n, syy - sy * sy / n, sxy - sx * sy / n
        line_sse = (cxx + cyy) / 2 - np.sqrt(((cxx - cyy) / 2) ** 2 + cxy**2)
        cxz, cyz, czz = sxz - sx * sz / n, syz - sy * sz / n, szz - sz * sz / n
        det = np.maximum(cxx * cyy - cxy**2, 1e-9)
        a, b = (cxz * cyy - cyz * cxy) / det, (cyz * cxx - cxz * cxy) / det
        algebraic = np.maximum(czz - a * cxz - b * cyz, 0)
        c = (sz - a * sx - b * sy) / n
        radius2 = np.maximum(c + (a * a + b * b) / 4, 1)
        arc_sse = algebraic / (4 * radius2)
        table = [line_sse / self.sigma**2 + LINE_COST, arc_sse / self.sigma**2 + ARC_COST]
        if len(self.circles):
            guide = (self.guide_sse[stop] - self.guide_sse[starts]) / self.sigma**2 + GUIDE_COST
            k = guide.argmin(1)
            table.append(guide[np.arange(len(k)), k])
        stacked = np.stack(table)
        choice = stacked.argmin(0)
        kind = np.where(choice == 0, -1, -2)
        if len(self.circles):
            kind = np.where(choice == 2, k, kind)
        return stacked.min(0), kind

    def free_arc(self, start: int, stop: int) -> list[float]:
        p = self.points[start:stop]
        design = np.column_stack([2 * p, np.ones(len(p))])
        cx, cy, k = np.linalg.lstsq(design, (p**2).sum(1), rcond=None)[0]
        return [cx, cy, float(np.sqrt(k + cx**2 + cy**2))]


def explain(points: np.ndarray, circles: np.ndarray, sigma: float, trim: int) -> list[dict]:
    """Dynamic program over breakpoints; `trim` points at each end are blurred, so ignored."""
    fitter = SpanFitter(points, circles, sigma)
    nodes = np.arange(0, len(points) + 1, 2)
    best = np.full(len(nodes), np.inf)
    best[0] = 0
    back = np.zeros((len(nodes), 2), int)
    shortest = trim + 2
    for j in range(shortest, len(nodes)):
        i = np.arange(0, j - shortest + 1)
        cost, kind = fitter.costs(nodes[i] + trim, nodes[j] - trim)
        total = best[i] + cost
        pick = int(total.argmin())
        best[j], back[j] = total[pick], (pick, kind[pick])
    spans, j = [], len(nodes) - 1
    while j > 0:
        i, kind = back[j]
        spans.append(describe(fitter, points, circles, nodes[i], nodes[j], int(kind), trim))
        j = i
    return spans[::-1]


def describe(fitter, points, circles, start, stop, kind, trim) -> dict:
    node = [round(float(v), 1) for v in points[stop % len(points)]]
    if kind == -1:
        return {"curve": "line", "to": node}
    circle = circles[kind] if kind >= 0 else fitter.free_arc(start + trim, stop - trim)
    radial = points[[start, (start + stop) // 2, stop - 1]] - circle[:2]
    turn = np.cross(np.append(radial[0], 0), np.append(radial[1], 0))[2]
    sign = "+" if turn > 0 else "-"
    name = f"{sign}guide{kind}" if kind >= 0 else f"{sign}arc"
    return {"curve": name, "circle": [round(float(v), 2) for v in circle], "to": node}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("image", type=Path)
    parser.add_argument("--circles", type=Path)
    parser.add_argument("--light-ink", action="store_true", help="light mark on a dark ground")
    parser.add_argument("--level", type=float, default=128)
    parser.add_argument("--sigma", type=float, default=0.45, help="edge noise in pixels")
    parser.add_argument("--min-area", type=float, default=12)
    parser.add_argument("--crop", type=int, nargs=4, metavar=("X0", "Y0", "X1", "Y1"))
    parser.add_argument(
        "--mask",
        type=int,
        nargs=4,
        action="append",
        default=[],
        metavar=("X0", "Y0", "X1", "Y1"),
        help="blank a rectangle, repeatable",
    )
    parser.add_argument("--overlay", type=Path)
    args = parser.parse_args()

    bgr = cv2.imread(str(args.image))
    if bgr is None:
        raise SystemExit(f"cannot read image: {args.image}")
    tone = tone_image(bgr[..., ::-1], not args.light_ink)
    if args.crop:
        x0, y0, x1, y1 = args.crop
        kept = np.full_like(tone, 255)
        kept[y0:y1, x0:x1] = tone[y0:y1, x0:x1]
        tone = kept
    for x0, y0, x1, y1 in args.mask:
        tone[y0:y1, x0:x1] = 255
    known = json.loads(args.circles.read_text()) if args.circles else []
    circles = np.array([k["circle"] for k in known], float).reshape(-1, 3)

    scale = 4
    canvas = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    for contour in measure.find_contours(np.pad(tone, 1, constant_values=255), args.level):
        contour = contour - 1
        area = 0.5 * np.sum(contour[:-1, 1] * contour[1:, 0] - contour[1:, 1] * contour[:-1, 0])
        if abs(area) < args.min_area:
            continue
        points = start_at_corner(resample(contour, 0.5))
        spans = explain(points, circles, args.sigma, trim=3)
        print(f"\n# area {area:.0f}, starts at {np.round(points[0], 1).tolist()}")
        for span in spans:
            print(f"  {span['curve']:<10} -> {span['to']}  {span.get('circle', '')}")
            x, y = (round((v + 0.5) * scale) for v in span["to"])
            cv2.circle(canvas, (x, y), 5, (255, 120, 0), -1, cv2.LINE_AA)
            label = span["curve"].replace("guide", "g")
            cv2.putText(canvas, label, (x + 6, y), 0, 0.5, (0, 140, 255), 1, cv2.LINE_AA)
    if args.overlay:
        cv2.imwrite(str(args.overlay), canvas)


if __name__ == "__main__":
    main()
