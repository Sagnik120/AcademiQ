import os
import logging
import urllib.request
from typing import Optional, Tuple, List

import cv2
import numpy as np

logger = logging.getLogger(__name__)

MODEL_DIR = os.path.join(os.path.dirname(__file__), "..", "model")
YUNET_PATH = os.path.join(MODEL_DIR, "face_detection_yunet_2023mar.onnx")
SFACE_PATH = os.path.join(MODEL_DIR, "face_recognition_sface_2021dec.onnx")

_ZOO = "https://github.com/opencv/opencv_zoo/raw/main/models"
_SOURCES = {
    YUNET_PATH: f"{_ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    SFACE_PATH: f"{_ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
}

# SFace cosine-similarity threshold recommended by the OpenCV model zoo
MATCH_THRESHOLD = 0.363

_detector = None
_recognizer = None
_load_failed = False


def _ensure_models() -> bool:
    """Lazily loads YuNet + SFace, downloading the weights on first use."""
    global _detector, _recognizer, _load_failed
    if _detector is not None and _recognizer is not None:
        return True
    if _load_failed:
        return False
    try:
        for path, url in _SOURCES.items():
            if not os.path.exists(path):
                logger.info("Downloading %s", os.path.basename(path))
                urllib.request.urlretrieve(url, path)
        _detector = cv2.FaceDetectorYN.create(YUNET_PATH, "", (320, 320), 0.8, 0.3, 5000)
        _recognizer = cv2.FaceRecognizerSF.create(SFACE_PATH, "")
        return True
    except Exception as e:
        logger.error("Identity models unavailable: %s", e)
        _load_failed = True
        return False


def models_ready() -> bool:
    return _ensure_models()


def _detect(image_bgr: np.ndarray) -> Tuple[np.ndarray, List[np.ndarray]]:
    h, w = image_bgr.shape[:2]
    # Downscale very large uploads so detection stays fast
    scale = 1.0
    if max(h, w) > 960:
        scale = 960.0 / max(h, w)
        image_bgr = cv2.resize(image_bgr, (int(w * scale), int(h * scale)))
        h, w = image_bgr.shape[:2]
    _detector.setInputSize((w, h))
    _, faces = _detector.detect(image_bgr)
    return image_bgr, ([] if faces is None else list(faces))


def analyze_face(image_bgr: np.ndarray) -> Tuple[int, Optional[np.ndarray], Optional[str]]:
    """
    Returns (face_count, embedding, problem).
    `problem` is a human-readable reason the photo cannot be used, or None.
    """
    if not _ensure_models():
        return 0, None, "models_unavailable"

    image_bgr, faces = _detect(image_bgr)
    if len(faces) == 0:
        return 0, None, "No face found. Face the camera in good light."
    if len(faces) > 1:
        return len(faces), None, "More than one face found. Only the candidate may be in frame."

    face = faces[0]
    h, w = image_bgr.shape[:2]
    if face[2] < w * 0.12 or face[3] < h * 0.12:
        return 1, None, "Face is too small. Move closer to the camera."

    aligned = _recognizer.alignCrop(image_bgr, face)
    embedding = _recognizer.feature(aligned)
    return 1, embedding, None


def compare(reference_bgr: np.ndarray, live_bgr: np.ndarray) -> dict:
    """Compares a stored reference photo with a live check-in photo."""
    ref_count, ref_emb, ref_problem = analyze_face(reference_bgr)
    if ref_problem == "models_unavailable":
        return {"status": "unavailable", "match": False, "score": None,
                "face_count": 0, "message": "Face matching model is not available."}

    live_count, live_emb, live_problem = analyze_face(live_bgr)
    if live_problem:
        return {"status": "rejected", "match": False, "score": None,
                "face_count": live_count, "message": live_problem}
    if ref_problem:
        return {"status": "reference_invalid", "match": False, "score": None,
                "face_count": live_count, "message": "The reference photo on file is not usable."}

    score = float(_recognizer.match(ref_emb, live_emb, cv2.FaceRecognizerSF_FR_COSINE))
    match = score >= MATCH_THRESHOLD
    return {
        "status": "verified" if match else "mismatch",
        "match": match,
        "score": round(score, 4),
        "face_count": live_count,
        "message": "Identity confirmed." if match else "The live photo does not match the photo on file.",
    }
