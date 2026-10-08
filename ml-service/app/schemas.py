from pydantic import BaseModel
from typing import Optional

class FrameRequest(BaseModel):
    attempt_id: str
    frame_base64: str
    timestamp: float

class FrameAnalysisResponse(BaseModel):
    face_detected: bool
    face_count: int
    alert_type: Optional[str] = None
    severity: Optional[str] = None
    confidence: float
    yaw: Optional[float] = None
    pitch: Optional[float] = None
    roll: Optional[float] = None


class FaceCheckRequest(BaseModel):
    image_base64: str

class FaceCheckResponse(BaseModel):
    usable: bool
    face_count: int
    message: Optional[str] = None

class IdentityVerifyRequest(BaseModel):
    reference_base64: str
    live_base64: str

class IdentityVerifyResponse(BaseModel):
    status: str  # verified | mismatch | rejected | reference_invalid | unavailable
    match: bool
    score: Optional[float] = None
    face_count: int = 0
    message: Optional[str] = None
