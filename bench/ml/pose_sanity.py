"""
Label-free checks of the head-pose model and the alert rules built on it.

No public head-pose test set with angles is bundled (AFLW2000-3D / BIWI are
large or offline), so this measures what can be measured without labels:

1. False head-turn alert rate on near-frontal faces: LFW faces through the
   real pipeline (Haar crop -> ONNX pose -> thresholds |yaw|>15, |yaw|>30,
   pitch<-20). LFW is mostly frontal, so alerts here are mostly false
   positives (an upper bound: a few LFW faces really are turned).
2. Mirror consistency: flipping a face horizontally should negate yaw and
   roll and keep pitch. Reports how often the sign of yaw flips correctly and
   the mean |yaw(x) + yaw(flip(x))| on clearly turned faces.

Finding: the training notebook regresses AFLW2000 `Pose_Para`, which is in
RADIANS, while alert_classifier.py compares against DEGREE thresholds. Every
metric is therefore reported twice: "as_deployed" (raw output vs the degree
thresholds, what production does today) and "outputs_as_radians" (raw output
converted with np.degrees, i.e. what a one-line unit fix would give).

    python bench/ml/pose_sanity.py
"""
import numpy as np

from _common import load_lfw_pairs, unique_faces, webcam_frame, write_result

import cv2
from app.services.face_detector import detect_faces
from app.services.pose_estimator import estimate_pose


def classify(yaw, pitch):
    """The same thresholds as app/services/alert_classifier.py, without cooldown state."""
    if abs(yaw) > 30:
        return "head_turn_severe"
    if abs(yaw) > 15:
        return "head_turn_mild"
    if pitch < -20:
        return "head_down"
    return None


if __name__ == "__main__":
    pairs, _ = load_lfw_pairs()
    rng = np.random.default_rng(3)
    faces = unique_faces(pairs)

    poses, flips = [], []
    for f in faces:
        crop_full = f[40:210, 40:210]
        count, crop = detect_faces(webcam_frame(np.ascontiguousarray(crop_full), rng))
        if count != 1 or crop is None:
            continue
        y, p, r = estimate_pose(crop)
        yf, pf, rf = estimate_pose(np.ascontiguousarray(crop[:, ::-1]))
        poses.append((y, p, r))
        flips.append((yf, pf, rf))

    raw_poses, raw_flips = np.array(poses), np.array(flips)

    def report(poses, flips):
        labels = [classify(y, p) for y, p, _ in poses]
        n = len(labels)
        rate = lambda name: round(sum(l == name for l in labels) / n, 4)
        turned = np.abs(poses[:, 0]) > 5
        mirror = {"faces_with_abs_yaw_gt_5deg": int(turned.sum())}
        if turned.any():
            mirror["yaw_sign_flips_correctly"] = round(float((np.sign(poses[turned, 0]) == -np.sign(flips[turned, 0])).mean()), 4)
            mirror["mean_abs_yaw_plus_flipped_yaw_deg"] = round(float(np.mean(np.abs(poses[turned, 0] + flips[turned, 0]))), 2)
        return {
            "yaw_deg": {"median_abs": round(float(np.median(np.abs(poses[:, 0]))), 2),
                        "p95_abs": round(float(np.percentile(np.abs(poses[:, 0]), 95)), 2),
                        "max_abs": round(float(np.abs(poses[:, 0]).max()), 2)},
            "pitch_deg": {"median": round(float(np.median(poses[:, 1])), 2),
                          "p05": round(float(np.percentile(poses[:, 1], 5)), 2)},
            "alert_rate_on_frontal_faces": {
                "any_pose_alert": round(sum(l is not None for l in labels) / n, 4),
                "head_turn_mild": rate("head_turn_mild"),
                "head_turn_severe": rate("head_turn_severe"),
                "head_down": rate("head_down"),
            },
            "mirror_consistency": mirror,
        }

    res = {
        "faces_evaluated": len(raw_poses),
        "as_deployed": report(raw_poses, raw_flips),
        "outputs_as_radians": report(np.degrees(raw_poses), np.degrees(raw_flips)),
    }
    import json
    print(json.dumps(res, indent=2))
    write_result("pose_sanity", {"dataset": "LFW test-pair images, centre crop, on a 640x480 canvas", **res})
