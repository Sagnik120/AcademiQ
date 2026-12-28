"""
Accuracy of the proctoring face models on public data (no API key, CPU only).

1. Identity verification (YuNet detect -> SFace embedding -> cosine score),
   exactly as POST /verify-identity runs it, on the 1,000 LFW test pairs.
   Reports accuracy / TAR / FAR at the deployed threshold (0.363), ROC AUC,
   EER and TAR at fixed FAR.
   Two protocols: the full LFW photo (many contain bystanders, which the
   one-face gate rightly rejects) and a 170 px centre crop that removes
   most bystanders, so the models themselves are measured.
2. Face-presence detection on 2,000 centre-cropped, webcam-sized frames:
   how often each detector sees exactly one face. A miss would raise a false
   "absent" alert, a double count a false "multiple_face" alert.

    python bench/ml/identity_eval.py
"""
import numpy as np
from sklearn.metrics import roc_auc_score, roc_curve

from _common import load_lfw_pairs, unique_faces, webcam_frame, write_result

import cv2
from app.services import identity_verifier as iv
from app.services.face_detector import detect_faces


def centre_crop(img, size=170):
    h, w = img.shape[:2]
    y, x = (h - size) // 2, (w - size) // 2
    return np.ascontiguousarray(img[y:y + size, x:x + size])


def verification(pairs, same):
    assert iv.models_ready(), "YuNet/SFace weights missing from ml-service/app/model"
    scores, labels, rejected = [], [], 0
    for (a, b), is_same in zip(pairs, same):
        _, ea, pa = iv.analyze_face(a)
        _, eb, pb = iv.analyze_face(b)
        if pa or pb:
            rejected += 1
            continue
        scores.append(float(iv._recognizer.match(ea, eb, cv2.FaceRecognizerSF_FR_COSINE)))
        labels.append(bool(is_same))

    scores, labels = np.array(scores), np.array(labels)
    thr = iv.MATCH_THRESHOLD
    pred = scores >= thr
    tar = float(pred[labels].mean())
    far = float(pred[~labels].mean())
    acc = float((pred == labels).mean())

    fpr, tpr, roc_thr = roc_curve(labels, scores)
    fnr = 1 - tpr
    i = int(np.nanargmin(np.abs(fnr - fpr)))
    eer = float((fpr[i] + fnr[i]) / 2)

    def tar_at(far_target):
        ok = fpr <= far_target
        return float(tpr[ok].max()) if ok.any() else 0.0

    # The best single threshold on this data, to show how close the deployed one is
    best = max(((float(((scores >= t) == labels).mean()), float(t)) for t in roc_thr[1:]), key=lambda x: x[0])

    return {
        "pairs_total": int(len(same)),
        "pairs_scored": int(len(scores)),
        "pairs_rejected_by_quality_gate": rejected,
        "threshold": thr,
        "accuracy_at_threshold": round(acc, 4),
        "tar_at_threshold": round(tar, 4),
        "far_at_threshold": round(far, 4),
        "roc_auc": round(float(roc_auc_score(labels, scores)), 4),
        "eer": round(eer, 4),
        "tar_at_far_1pct": round(tar_at(0.01), 4),
        "tar_at_far_0_1pct": round(tar_at(0.001), 4),
        "best_threshold_on_this_set": round(best[1], 3),
        "accuracy_at_best_threshold": round(best[0], 4),
        "mean_score_same": round(float(scores[labels].mean()), 4),
        "mean_score_diff": round(float(scores[~labels].mean()), 4),
    }


def detection(faces):
    rng = np.random.default_rng(7)
    frames = [webcam_frame(f, rng) for f in faces]
    haar = np.array([detect_faces(f)[0] for f in frames])
    yunet = np.array([iv.analyze_face(f)[0] for f in frames])

    def rates(counts):
        return {
            "exactly_one_face": round(float((counts == 1).mean()), 4),
            "missed (false 'absent')": round(float((counts == 0).mean()), 4),
            "extra faces (false 'multiple_face')": round(float((counts >= 2).mean()), 4),
        }

    return {"frames": len(frames), "haar_cascade (live proctoring)": rates(haar), "yunet (check-in / identity)": rates(yunet)}


if __name__ == "__main__":
    pairs, same = load_lfw_pairs()
    print(f"LFW test pairs: {len(same)} ({int(same.sum())} same-person)")

    ver_full = verification(pairs, same)
    cropped = np.stack([[centre_crop(a), centre_crop(b)] for a, b in pairs])
    ver = verification(cropped, same)
    for label, res in (("full photo", ver_full), ("centre crop 170px", ver)):
        print(f"\n[{label}]")
        for k, v in res.items():
            print(f"  {k:36s} {v}")

    det = detection([centre_crop(f) for f in unique_faces(pairs)])
    print(f"\nFace presence on {det['frames']} single-person frames")
    for name in ("haar_cascade (live proctoring)", "yunet (check-in / identity)"):
        print(f"  {name}: {det[name]}")

    write_result("identity_eval", {
        "dataset": "LFW pairs, test split (scikit-learn fetch_lfw_pairs), 250x250 colour",
        "identity_verification_centre_crop": ver,
        "identity_verification_full_photo": ver_full,
        "face_presence_detection": det,
    })
