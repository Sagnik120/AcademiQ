import base64
import cv2
import numpy as np
import time
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.schemas import (
    FrameRequest, FrameAnalysisResponse,
    FaceCheckRequest, FaceCheckResponse,
    IdentityVerifyRequest, IdentityVerifyResponse
)
from app.services.face_detector import detect_faces
from app.services.pose_estimator import estimate_pose
from app.services.alert_classifier import get_alert_for_frame
from app.services import identity_verifier

app = FastAPI(title="AcademiQ ML Proctoring Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"status": "ok"}

def _decode_image(b64_str: str) -> np.ndarray:
    # Strip data URL prefix if present (e.g., "data:image/jpeg;base64,")
    if "," in b64_str:
        b64_str = b64_str.split(",")[1]
    np_arr = np.frombuffer(base64.b64decode(b64_str), np.uint8)
    img_bgr = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if img_bgr is None:
        raise ValueError("Invalid image format")
    return img_bgr

@app.post("/check-face", response_model=FaceCheckResponse)
async def check_face(request: FaceCheckRequest):
    """Checks that a photo holds exactly one clear face, so it can serve as an ID reference."""
    try:
        img = _decode_image(request.image_base64)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Face check failed: {str(e)}")
    count, _, problem = identity_verifier.analyze_face(img)
    if problem == "models_unavailable":
        # Fall back to the Haar detector used for proctoring frames
        count, _ = detect_faces(img)
        problem = None if count == 1 else ("No face found." if count == 0 else "More than one face found.")
    return FaceCheckResponse(usable=problem is None, face_count=count, message=problem)

@app.post("/verify-identity", response_model=IdentityVerifyResponse)
async def verify_identity(request: IdentityVerifyRequest):
    """Compares the candidate's live check-in photo with the reference photo on file."""
    try:
        reference = _decode_image(request.reference_base64)
        live = _decode_image(request.live_base64)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Identity verification failed: {str(e)}")
    return IdentityVerifyResponse(**identity_verifier.compare(reference, live))

@app.post("/analyze-frame", response_model=FrameAnalysisResponse)
async def analyze_frame(request: FrameRequest):
    try:
        # 1. Decode base64 image
        # Strip data URL prefix if present (e.g., "data:image/jpeg;base64,")
        b64_str = request.frame_base64
        if "," in b64_str:
            b64_str = b64_str.split(",")[1]
            
        img_bytes = base64.b64decode(b64_str)
        np_arr = np.frombuffer(img_bytes, np.uint8)
        img_bgr = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        
        if img_bgr is None:
            raise ValueError("Invalid image format")
            
        # 2. Detect Faces
        face_count, cropped_face = detect_faces(img_bgr)
        face_detected = (face_count > 0)
        
        # 3. Estimate Pose (Only if exactly 1 face detected)
        yaw, pitch, roll = None, None, None
        confidence = 1.0 # Placeholder for model confidence
        
        if face_count == 1 and cropped_face is not None:
            yaw, pitch, roll = estimate_pose(cropped_face)
            
        # 4. Classify Alert
        # If timestamp not provided, use current server time
        ts = request.timestamp if request.timestamp > 0 else time.time()
        
        alert_type, severity = get_alert_for_frame(
            attempt_id=request.attempt_id,
            face_count=face_count,
            yaw=yaw,
            pitch=pitch,
            current_time=ts
        )
        
        return FrameAnalysisResponse(
            face_detected=face_detected,
            face_count=face_count,
            alert_type=alert_type,
            severity=severity,
            confidence=confidence,
            yaw=yaw,
            pitch=pitch,
            roll=roll
        )
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"Frame analysis failed: {str(e)}")
