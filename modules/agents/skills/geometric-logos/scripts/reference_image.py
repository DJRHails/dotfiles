"""Read a reference image for the scripts beside this one (each declares numpy and opencv)."""

from pathlib import Path

import cv2
import numpy as np


def read_reference(path: Path, paper: int = 255) -> np.ndarray:
    """Read an image as BGR, with any transparency laid over a `paper` grey level.

    `cv2.imread` alone drops alpha, which usually turns a transparent ground solid black.
    """
    bgr = cv2.imread(str(path))
    if bgr is None:
        raise SystemExit(f"cannot read image: {path}")
    raw = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if raw.ndim == 2 or raw.shape[2] != 4:
        return bgr
    alpha = raw[..., 3:] / np.iinfo(raw.dtype).max
    return np.rint(bgr * alpha + paper * (1 - alpha)).astype(np.uint8)
