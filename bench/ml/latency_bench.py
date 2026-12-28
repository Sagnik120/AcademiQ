"""
CPU latency of the proctoring pipeline, stage by stage and end to end.

Input matches what the browser sends: 640x480 JPEG (quality 82) as a
base64 data URL. Each stage calls the real service function. The end-to-end
number goes through FastAPI (in-process TestClient), so it includes request
parsing, base64/JPEG decode, detection, ONNX inference, alert rules and
response serialisation.

Runs RUNS x FRAMES and reports the median across runs of each percentile.

    python bench/ml/latency_bench.py            # 3 runs x 300 frames
    RUNS=5 FRAMES=500 python bench/ml/latency_bench.py
"""
import os
import statistics
import time

import numpy as np

from _common import (FRAME_INTERVAL_S, load_lfw_pairs, summarize_ms, timed, to_b64_jpeg,
                     unique_faces, webcam_frame, write_result, ML_SERVICE_DIR)

import cv2
from fastapi.testclient import TestClient

from app.main import app, _decode_image
from app.services import identity_verifier as iv
from app.services.alert_classifier import get_alert_for_frame
from app.services.face_detector import detect_faces
from app.services.pose_estimator import estimate_pose, session as pose_session

RUNS = int(os.getenv("RUNS", 3))
FRAMES = int(os.getenv("FRAMES", 300))
WARMUP = 20


def centre_crop(img, size=170):
    h, w = img.shape[:2]
    y, x = (h - size) // 2, (w - size) // 2
    return np.ascontiguousarray(img[y:y + size, x:x + size])


def one_run(frames_b64, frames_bgr, client, run_idx):
    stages = {k: [] for k in ("decode", "haar_detect", "head_pose_onnx", "alert_rules",
                              "analyze_frame_e2e", "yunet_detect", "sface_embed")}
    for i, (b64, bgr) in enumerate(zip(frames_b64, frames_bgr)):
        img, t = timed(_decode_image, b64)
        stages["decode"].append(t)

        (count, crop), t = timed(detect_faces, img)
        stages["haar_detect"].append(t)

        if crop is not None:
            _, t = timed(estimate_pose, crop)
            stages["head_pose_onnx"].append(t)

        _, t = timed(get_alert_for_frame, f"bench-{run_idx}", count, 0.0, 0.0, time.time())
        stages["alert_rules"].append(t)

        t0 = time.perf_counter()
        r = client.post("/analyze-frame", json={"attempt_id": f"bench-{run_idx}-{i}",
                                                 "frame_base64": b64, "timestamp": 0})
        stages["analyze_frame_e2e"].append(time.perf_counter() - t0)
        assert r.status_code == 200, r.text

        # Identity check-in models (used once per exam start, not per frame)
        iv._detector.setInputSize((img.shape[1], img.shape[0]))
        (_, faces), t = timed(iv._detector.detect, img)
        stages["yunet_detect"].append(t)
        if faces is not None and len(faces) >= 1:
            aligned = iv._recognizer.alignCrop(img, faces[0])
            _, t = timed(iv._recognizer.feature, aligned)
            stages["sface_embed"].append(t)
    return {k: summarize_ms(v) for k, v in stages.items() if v}


def median_of_runs(runs):
    out = {}
    for stage in runs[0]:
        out[stage] = {m: round(statistics.median(r[stage][m] for r in runs), 2)
                      for m in ("mean_ms", "p50_ms", "p95_ms", "p99_ms")}
        out[stage]["n_per_run"] = runs[0][stage]["n"]
    return out


def raw_onnx_batch():
    """Pure model cost, input already preprocessed: batch 1 vs batch 8."""
    name = pose_session.get_inputs()[0].name
    res = {}
    for bs in (1, 8):
        x = np.random.rand(bs, 3, 224, 224).astype(np.float32)
        for _ in range(10):
            pose_session.run(None, {name: x})
        ts = []
        for _ in range(100):
            t0 = time.perf_counter()
            pose_session.run(None, {name: x})
            ts.append(time.perf_counter() - t0)
        s = summarize_ms(ts)
        s["per_image_p50_ms"] = round(s["p50_ms"] / bs, 2)
        res[f"batch_{bs}"] = s
    return res


def model_sizes():
    d = ML_SERVICE_DIR / "app" / "model"
    mb = lambda *names: round(sum((d / n).stat().st_size for n in names) / 1e6, 2)
    return {
        "head_pose (onnx + external weights)": mb("best_head_pose.onnx", "best_head_pose.onnx.data"),
        "yunet": mb("face_detection_yunet_2023mar.onnx"),
        "sface": mb("face_recognition_sface_2021dec.onnx"),
    }


if __name__ == "__main__":
    assert pose_session is not None, "head-pose ONNX model failed to load"
    assert iv.models_ready(), "YuNet/SFace failed to load"
    pairs, _ = load_lfw_pairs()
    rng = np.random.default_rng(42)
    faces = unique_faces(pairs)
    picks = rng.choice(len(faces), size=FRAMES, replace=False)
    frames_bgr = [webcam_frame(centre_crop(faces[i]), rng) for i in picks]
    frames_b64 = [to_b64_jpeg(f) for f in frames_bgr]
    avg_kb = round(np.mean([len(b) for b in frames_b64]) / 1024, 1)

    client = TestClient(app)
    for b64 in frames_b64[:WARMUP]:
        client.post("/analyze-frame", json={"attempt_id": "warmup", "frame_base64": b64, "timestamp": 0})

    runs = []
    for r in range(RUNS):
        t0 = time.perf_counter()
        runs.append(one_run(frames_b64, frames_bgr, client, r))
        print(f"run {r + 1}/{RUNS} done in {time.perf_counter() - t0:.1f}s")

    stages = median_of_runs(runs)
    e2e_p50 = stages["analyze_frame_e2e"]["p50_ms"]
    e2e_p95 = stages["analyze_frame_e2e"]["p95_ms"]
    fps_one_core = round(1000.0 / stages["analyze_frame_e2e"]["mean_ms"], 1)
    capacity = {
        "frames_per_second_single_worker": fps_one_core,
        "frame_interval_s (browser)": FRAME_INTERVAL_S,
        "concurrent_candidates_per_worker": int(fps_one_core * FRAME_INTERVAL_S),
        "realtime_budget_used_pct (p95 / interval)": round(e2e_p95 / (FRAME_INTERVAL_S * 1000) * 100, 2),
    }

    print(f"\nframes: {FRAMES} x {RUNS} runs, avg payload {avg_kb} KB (base64)")
    print(f"{'stage':22s} {'p50':>8s} {'p95':>8s} {'p99':>8s}  (ms, median of runs)")
    for k, v in stages.items():
        print(f"{k:22s} {v['p50_ms']:8.2f} {v['p95_ms']:8.2f} {v['p99_ms']:8.2f}")
    onnx = raw_onnx_batch()
    print("\nraw ONNX head-pose:", {k: (v['p50_ms'], v['per_image_p50_ms']) for k, v in onnx.items()})
    print("capacity:", capacity)

    write_result("latency_bench", {
        "setup": {"runs": RUNS, "frames_per_run": FRAMES, "warmup_frames": WARMUP,
                  "frame": "640x480 JPEG q82, base64 data URL (same as the browser)",
                  "avg_payload_kb": avg_kb, "aggregation": "median across runs of each percentile"},
        "stages_ms": stages,
        "raw_onnx_head_pose": onnx,
        "capacity_estimate": capacity,
        "model_sizes_mb": model_sizes(),
    })
