import base64
import uuid
import logging
import httpx
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, HTTPException, Query
from jose import jwt
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db, get_redis, AsyncSessionLocal
from app.dependencies import get_current_user, require_learner
from app.models.user import User
from app.models.exam import ExamAttempt, AttemptStatus
from app.schemas.proctor import (
    ProctorSessionResponse,
    FrameAnalyzeRequest,
    FrameAnalyzeResponse,
    TrustScoreResponse,
    EndProctorSessionResponse,
    ClientEventRequest,
    IdentityCheckRequest,
    IdentityCheckResponse
)
from app.services.proctor_service import (
    init_proctor_session,
    get_trust_score,
    process_proctor_frame,
    record_client_event,
    end_proctor_session,
    manager,
    FLAG_THRESHOLD
)
from app.services.exam_service import get_learner_exam
from app.services.storage_service import upload_file_bytes, read_file_bytes
from app.routers.users import decode_photo
from app.utils.common import to_uuid
from app.utils.jwt import decode_token

router = APIRouter()
logger = logging.getLogger(__name__)

IDENTITY_TOKEN_MINUTES = 15


async def _own_attempt(attempt_id: str, user: User, db: AsyncSession, active: bool = True) -> ExamAttempt:
    """Proctoring endpoints only ever act on the caller's own attempt."""
    res = await db.execute(
        select(ExamAttempt).where(
            and_(ExamAttempt.id == to_uuid(attempt_id, "Attempt"), ExamAttempt.learner_id == user.id)
        )
    )
    attempt = res.scalar_one_or_none()
    if not attempt:
        raise HTTPException(status_code=404, detail="Exam attempt not found")
    if active and attempt.status != AttemptStatus.in_progress:
        raise HTTPException(status_code=400, detail="Attempt is not in progress")
    return attempt


@router.post("/identity-check", response_model=IdentityCheckResponse)
async def identity_check(
    payload: IdentityCheckRequest,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db)
):
    """
    Confirms the person at the camera is the account holder before a proctored exam starts.
    The live photo is matched against the Face ID photo on the profile. A first-time candidate
    with no photo on file is enrolled with this one, and the educator can compare both later.
    Returns a short-lived token that the start-attempt call must present.
    """
    exam = await get_learner_exam(payload.exam_id, current_user, db)
    raw = decode_photo(payload.image_base64)
    live_b64 = base64.b64encode(raw).decode()
    reference = read_file_bytes(current_user.id_photo_url) if current_user.id_photo_url else None

    status, match, score = "unavailable", False, None
    message = "Face matching is offline. Your photo was saved for your educator to review."
    ml = settings.ML_SERVICE_URL.rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            if reference:
                resp = await client.post(f"{ml}/verify-identity", json={
                    "reference_base64": base64.b64encode(reference).decode(), "live_base64": live_b64
                })
                if resp.status_code == 200:
                    data = resp.json()
                    if data["status"] == "rejected":
                        raise HTTPException(status_code=422, detail=data.get("message") or "Photo not usable. Retake it.")
                    if data["status"] in ("verified", "mismatch"):
                        status, match, score = data["status"], bool(data["match"]), data.get("score")
                        message = data.get("message") or message
                    elif data["status"] == "reference_invalid":
                        reference = None  # fall through to re-enrolment below
            if not reference:
                resp = await client.post(f"{ml}/check-face", json={"image_base64": live_b64})
                if resp.status_code == 200:
                    check = resp.json()
                    if not check.get("usable"):
                        raise HTTPException(status_code=422, detail=check.get("message") or "Photo not usable. Retake it.")
                    status, match = "enrolled", True
                    message = "Photo saved as your Face ID. Future exams will be matched against it."
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Identity check could not reach ML service: %s", e)

    stored = upload_file_bytes(raw, f"{uuid.uuid4()}.jpg", folder=f"identity/{current_user.id}")
    if status == "enrolled":
        current_user.id_photo_url = stored["url"]
        await db.commit()

    token = jwt.encode({
        "type": "identity", "sub": str(current_user.id), "exam_id": exam["id"],
        "status": status, "score": score, "photo_url": stored["url"],
        "exp": datetime.now(timezone.utc) + timedelta(minutes=IDENTITY_TOKEN_MINUTES)
    }, settings.SECRET_KEY, algorithm=settings.ALGORITHM)

    return IdentityCheckResponse(
        status=status, match=match, score=score, message=message,
        photo_url=stored["url"], identity_token=token
    )


@router.post("/sessions/{attempt_id}/start", response_model=ProctorSessionResponse, status_code=201)
async def start_session(
    attempt_id: str,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis)
):
    await _own_attempt(attempt_id, current_user, db)
    session = await init_proctor_session(attempt_id, db, redis)
    return ProctorSessionResponse(
        session_id=str(session.id),
        attempt_id=str(session.attempt_id),
        initial_trust_score=float(session.initial_trust_score),
        final_trust_score=float(session.final_trust_score) if session.final_trust_score is not None else None,
        is_flagged=session.is_flagged,
        total_alerts=session.total_alerts_count,
        started_at=session.started_at
    )

@router.post("/sessions/{attempt_id}/frame", response_model=FrameAnalyzeResponse)
async def analyze_frame(
    attempt_id: str,
    payload: FrameAnalyzeRequest,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis)
):
    await _own_attempt(attempt_id, current_user, db)
    result = await process_proctor_frame(
        attempt_id=attempt_id,
        frame_b64=payload.frame_base64,
        timestamp=payload.timestamp,
        db=db,
        redis_client=redis
    )
    return FrameAnalyzeResponse(**result)

@router.post("/sessions/{attempt_id}/event", response_model=FrameAnalyzeResponse)
async def client_event(
    attempt_id: str,
    payload: ClientEventRequest,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis)
):
    """Tab switches, leaving fullscreen and copy/paste are reported by the exam page itself."""
    await _own_attempt(attempt_id, current_user, db)
    result = await record_client_event(attempt_id, payload.event_type, db, redis)
    return FrameAnalyzeResponse(**result)

@router.get("/sessions/{attempt_id}/trust-score", response_model=TrustScoreResponse)
async def read_trust_score(
    attempt_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis)
):
    from app.models.proctor import ProctorSession
    from app.services.exam_service import get_attempt_for_review
    if current_user.role.value == "learner":
        await _own_attempt(attempt_id, current_user, db, active=False)
    else:
        await get_attempt_for_review(attempt_id, current_user, db)
    sess = (await db.execute(
        select(ProctorSession).where(ProctorSession.attempt_id == to_uuid(attempt_id, "Attempt"))
    )).scalar_one_or_none()
    if sess and sess.final_trust_score is not None:
        score = float(sess.final_trust_score)
    else:
        score = await get_trust_score(attempt_id, redis)
    return TrustScoreResponse(
        attempt_id=attempt_id,
        current_trust_score=score,
        is_flagged=sess.is_flagged if sess else score < FLAG_THRESHOLD,
        total_alerts=sess.total_alerts_count if sess else 0
    )

@router.post("/sessions/{attempt_id}/end", response_model=EndProctorSessionResponse)
async def end_session(
    attempt_id: str,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis)
):
    await _own_attempt(attempt_id, current_user, db, active=False)
    session = await end_proctor_session(attempt_id, db, redis)
    return EndProctorSessionResponse(
        session_id=str(session.id),
        attempt_id=str(session.attempt_id),
        final_trust_score=float(session.final_trust_score) if session.final_trust_score is not None else 100.0,
        is_flagged=session.is_flagged,
        total_alerts=session.total_alerts_count,
        message="Proctor session finalized successfully"
    )

@router.websocket("/ws/{attempt_id}")
async def proctor_websocket(websocket: WebSocket, attempt_id: str, token: Optional[str] = Query(None)):
    # Browsers cannot set headers on a WebSocket, so the access token travels as a query param
    payload = decode_token(token) if token else None
    allowed = False
    if payload and payload.get("type") == "access":
        try:
            async with AsyncSessionLocal() as db:
                attempt = (await db.execute(
                    select(ExamAttempt).where(ExamAttempt.id == uuid.UUID(attempt_id))
                )).scalar_one_or_none()
                allowed = bool(attempt) and (
                    str(attempt.learner_id) == payload.get("sub") or payload.get("role") in ("educator", "admin")
                )
        except Exception:
            allowed = False
    if not allowed:
        await websocket.close(code=4401)
        return

    await manager.connect(attempt_id, websocket)
    try:
        while True:
            # Keep connection alive and listen for ping/heartbeat
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(attempt_id, websocket)
    except Exception as e:
        logger.error("WebSocket error for attempt %s: %s", attempt_id, e)
        manager.disconnect(attempt_id, websocket)
