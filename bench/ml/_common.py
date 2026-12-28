"""
Shared helpers for the ML-service benchmarks.

Nothing here changes service behaviour: the benchmarks import the real
service modules (app.services.*) and time or evaluate them as they are.

Data: the LFW "pairs" test split (1,000 pairs, 500 same-person / 500
different-person), downloaded once by scikit-learn into BENCH_DATA_HOME
(default: ~/scikit_learn_data). It is free and needs no account or API key.
"""
import base64
import json
import os
import platform
import statistics
import sys
import time
from pathlib import Path

import numpy as np

ML_SERVICE_DIR = Path(__file__).resolve().parents[2] / "ml-service"
RESULTS_DIR = Path(__file__).resolve().parents[1] / "results"

# The real service code is imported, never copied
sys.path.insert(0, str(ML_SERVICE_DIR))

# Matches the browser: web/src/components/camera.tsx captures 640x480 JPEG at quality 0.82,
# and web/src/components/exam/use-proctor.ts sends one frame every 2.5 s.
FRAME_W, FRAME_H = 640, 480
JPEG_QUALITY = 82
FRAME_INTERVAL_S = 2.5


def load_lfw_pairs():
    """Returns (pairs uint8 BGR [N,2,250,250,3], is_same bool [N])."""
    from sklearn.datasets import fetch_lfw_pairs

    data_home = os.getenv("BENCH_DATA_HOME")
    lfw = fetch_lfw_pairs(subset="test", color=True, resize=1.0, slice_=None, data_home=data_home)
    pairs = lfw.pairs
    if pairs.max() <= 1.0:
        pairs = pairs * 255.0
    pairs = pairs.astype(np.uint8)[..., ::-1].copy()  # RGB -> BGR, as OpenCV expects
    return pairs, lfw.target.astype(bool)


def unique_faces(pairs, limit=None):
    """All distinct images in the pairs set (each appears once)."""
    faces = [img for pair in pairs for img in pair]
    return faces[:limit] if limit else faces


def webcam_frame(face_bgr, rng=None):
    """
    Places a 250x250 LFW face on a 640x480 canvas, roughly where a candidate
    sits in front of a laptop camera, so detectors see webcam-sized input.
    """
    import cv2

    rng = rng or np.random.default_rng(0)
    canvas = np.full((FRAME_H, FRAME_W, 3), 0, np.uint8)
    canvas[:] = rng.integers(60, 120, size=3, dtype=np.uint8)  # plain wall
    face = cv2.resize(face_bgr, (300, 300))
    y0, x0 = (FRAME_H - 300) // 2, (FRAME_W - 300) // 2
    canvas[y0:y0 + 300, x0:x0 + 300] = face
    return canvas


def to_b64_jpeg(img_bgr, data_url=True):
    import cv2

    ok, buf = cv2.imencode(".jpg", img_bgr, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
    assert ok
    b64 = base64.b64encode(buf.tobytes()).decode()
    return f"data:image/jpeg;base64,{b64}" if data_url else b64


def pct(values, p):
    return float(np.percentile(np.asarray(values, dtype=float), p))


def summarize_ms(samples_s):
    ms = [s * 1000 for s in samples_s]
    return {
        "n": len(ms),
        "mean_ms": round(statistics.fmean(ms), 2),
        "p50_ms": round(pct(ms, 50), 2),
        "p95_ms": round(pct(ms, 95), 2),
        "p99_ms": round(pct(ms, 99), 2),
    }


def timed(fn, *args, **kwargs):
    t0 = time.perf_counter()
    out = fn(*args, **kwargs)
    return out, time.perf_counter() - t0


def environment():
    import cv2
    import onnxruntime

    return {
        "machine": platform.machine(),
        "processor": platform.processor() or platform.machine(),
        "os": f"{platform.system()} {platform.release()}",
        "cpu_count": os.cpu_count(),
        "python": platform.python_version(),
        "opencv": cv2.__version__,
        "onnxruntime": onnxruntime.__version__,
        "execution_provider": "CPUExecutionProvider",
    }


def write_result(name, payload):
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    payload = {"generated_at": time.strftime("%Y-%m-%d %H:%M:%S"), "environment": environment(), **payload}
    path = RESULTS_DIR / f"{name}.json"
    path.write_text(json.dumps(payload, indent=2))
    print(f"\nwrote {path.relative_to(RESULTS_DIR.parent.parent)}")
    return path
