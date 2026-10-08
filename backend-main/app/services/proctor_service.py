import uuid
import logging
import time
import httpx
from typing import Optional, Dict, List
from fastapi import WebSocket, HTTPException
from sqlalchemy import select, and_, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.exam import ExamAttempt, Exam
from app.models.proctor import ProctorSession, ProctorAlert, AlertType, AlertSeverity

logger = logging.getLogger(__name__)

TRUST_DEDUCTIONS = {
    "head_turn_severe": 5.00,
    "head_turn_mild": 2.00,
    "head_down": 2.00,
    "absent": 8.00,
    "absent_extended": 15.00,
    "multiple_face": 10.00,
    "tab_switch": 5.00,
    "fullscreen_exit": 4.00,
    "copy_paste": 3.00,
    "identity_mismatch": 25.00,
}

# Events the browser reports itself; everything else must come from frame analysis
CLIENT_EVENT_SEVERITY = {
    "tab_switch": "high",
    "fullscreen_exit": "medium",
    "copy_paste": "medium",
}
CLIENT_EVENT_COOLDOWN = 3.0
_client_event_last: Dict[str, float] = {}

FLAG_THRESHOLD = 60.00

# In-memory fallback if Redis is unavailable or during tests
_in_memory_trust: Dict[str, float] = {}
# After a failed Redis call, skip Redis for a while instead of failing on every frame
REDIS_RETRY_SECONDS = 30.0
_redis_retry_at = 0.0

def _to_uuid(val):
    """Converts a string or UUID to a uuid.UUID object for SQLite/Postgres compatibility."""
    if isinstance(val, uuid.UUID):
        return val
    try:
        return uuid.UUID(str(val))
    except (ValueError, TypeError):
        return val

class ConnectionManager:
    """Manages real-time WebSocket connections per attempt_id."""
    def __init__(self):
        self.active_connections: Dict[str, List[WebSocket]] = {}

    async def connect(self, attempt_id: str, websocket: WebSocket):
        await websocket.accept()
        if attempt_id not in self.active_connections:
            self.active_connections[attempt_id] = []
        self.active_connections[attempt_id].append(websocket)

    def disconnect(self, attempt_id: str, websocket: WebSocket):
        if attempt_id in self.active_connections:
            if websocket in self.active_connections[attempt_id]:
                self.active_connections[attempt_id].remove(websocket)
            if not self.active_connections[attempt_id]:
                del self.active_connections[attempt_id]

    async def broadcast(self, attempt_id: str, message: dict):
        if attempt_id in self.active_connections:
            for connection in list(self.active_connections[attempt_id]):
                try:
                    await connection.send_json(message)
                except Exception:
                    self.disconnect(attempt_id, connection)

manager = ConnectionManager()


async def init_proctor_session(attempt_id: str, db: AsyncSession, redis_client=None) -> ProctorSession:
    """Initializes proctor session in DB and seeds initial trust score of 100 in Redis."""
    att_uuid = _to_uuid(attempt_id)
    attempt_res = await db.execute(select(ExamAttempt).where(ExamAttempt.id == att_uuid))
    attempt = attempt_res.scalar_one_or_none()
    if not attempt:
        raise HTTPException(status_code=404, detail="Exam attempt not found")

    # Check if session already exists
    sess_res = await db.execute(select(ProctorSession).where(ProctorSession.attempt_id == att_uuid))
    session = sess_res.scalar_one_or_none()
    if not session:
        session = ProctorSession(
            attempt_id=att_uuid,
            initial_trust_score=100.00,
            is_flagged=False
        )
        db.add(session)
        await db.commit()
        await db.refresh(session)

    # A resumed session keeps the score it had; only a new one starts at 100
    start_score = float(session.final_trust_score) if session.final_trust_score is not None else 100.00
    await _store_trust_score(attempt_id, start_score, redis_client)

    return session


async def _store_trust_score(attempt_id: str, score: float, redis_client=None) -> None:
    global _redis_retry_at
    key = f"proctor:trust:{attempt_id}"
    # Memory always mirrors the score so a Redis outage mid-exam cannot reset it
    _in_memory_trust[str(attempt_id)] = score
    if redis_client and time.time() >= _redis_retry_at:
        try:
            await redis_client.set(key, score, ex=86400) # 24 hr TTL
        except Exception as e:
            logger.warning("Redis unavailable, keeping trust scores in memory: %s", e)
            _redis_retry_at = time.time() + REDIS_RETRY_SECONDS


def _save_snapshot(attempt_id: str, frame_b64: Optional[str]) -> Optional[str]:
    """Keeps the frame that triggered an alert as evidence for the educator's review."""
    if not frame_b64:
        return None
    try:
        import base64
        from app.services.storage_service import upload_file_bytes
        raw = base64.b64decode(frame_b64.split(",", 1)[1] if "," in frame_b64 else frame_b64, validate=True)
        if raw[:3] != b"\xff\xd8\xff" and raw[:8] != b"\x89PNG\r\n\x1a\n":
            return None
        return upload_file_bytes(raw, f"{uuid.uuid4()}.jpg", folder=f"proctor/{attempt_id}")["url"]
    except Exception as e:
        logger.warning("Could not store proctor snapshot: %s", e)
        return None


async def _apply_alert(
    attempt_id: str,
    alert_type: str,
    severity: Optional[str],
    confidence: float,
    ts: float,
    session: Optional[ProctorSession],
    db: AsyncSession,
    redis_client=None,
    frame_b64: Optional[str] = None
) -> float:
    """Deducts trust, logs the alert, flags the session if needed and notifies listeners."""
    att_uuid = _to_uuid(attempt_id)
    current_score = await get_trust_score(attempt_id, redis_client)
    deduction = TRUST_DEDUCTIONS[alert_type]
    new_score = max(0.00, round(current_score - deduction, 2))
    await _store_trust_score(attempt_id, new_score, redis_client)

    alert_record = ProctorAlert(
        session_id=session.id if session else None,
        attempt_id=att_uuid,
        alert_type=alert_type,
        severity=severity or "medium",
        confidence=confidence,
        trust_deduction=deduction,
        snapshot_url=_save_snapshot(str(attempt_id), frame_b64),
        timestamp=ts
    )
    db.add(alert_record)

    newly_flagged = False
    if session:
        session.total_alerts_count = (session.total_alerts_count or 0) + 1
        # Persisted on every alert so the score survives a restart
        session.final_trust_score = new_score
        if new_score < FLAG_THRESHOLD and not session.is_flagged:
            session.is_flagged = True
            newly_flagged = True

    await db.commit()

    if newly_flagged:
        await _notify_flagged(att_uuid, new_score, db)

    await manager.broadcast(attempt_id, {
        "type": "proctor_alert",
        "alert_type": alert_type,
        "severity": severity,
        "trust_score": new_score,
        "is_flagged": session.is_flagged if session else (new_score < FLAG_THRESHOLD),
        "timestamp": ts
    })
    return new_score


async def _notify_flagged(att_uuid, score: float, db: AsyncSession) -> None:
    try:
        from app.services.notification_service import create_notification
        row = (await db.execute(
            select(ExamAttempt, Exam).join(Exam, Exam.id == ExamAttempt.exam_id).where(ExamAttempt.id == att_uuid)
        )).first()
        if not row:
            return
        attempt, exam = row
        attempt.is_flagged = True
        await db.commit()
        await create_notification(
            user_id=exam.educator_id,
            title="Attempt flagged by proctoring",
            message=f"An attempt on \"{exam.title}\" dropped to a trust score of {score:g}.",
            notification_type="attempt_flagged",
            db=db,
            action_url=f"/teach/exams/{exam.id}/attempts/{attempt.id}"
        )
    except Exception as e:
        logger.warning("Flag notification failed: %s", e)


async def get_trust_score(attempt_id: str, redis_client=None) -> float:
    """Fetches the current live trust score from Redis or memory fallback."""
    global _redis_retry_at
    key = f"proctor:trust:{attempt_id}"
    if redis_client and time.time() >= _redis_retry_at:
        try:
            score = await redis_client.get(key)
            if score is not None:
                return float(score)
        except Exception as e:
            logger.warning("Redis unavailable, keeping trust scores in memory: %s", e)
            _redis_retry_at = time.time() + REDIS_RETRY_SECONDS
    return float(_in_memory_trust.get(str(attempt_id), 100.00))


async def process_proctor_frame(
    attempt_id: str,
    frame_b64: str,
    timestamp: Optional[float],
    db: AsyncSession,
    redis_client=None
) -> dict:
    """
    Sends frame to ML service, records alerts, updates Redis trust scores,
    auto-flags if score drops below threshold, and broadcasts over WebSocket.
    """
    ts = timestamp if timestamp and timestamp > 0 else time.time()
    att_uuid = _to_uuid(attempt_id)
    
    # 1. Forward frame to ML service
    url = f"{settings.ML_SERVICE_URL.rstrip('/')}/analyze-frame"
    payload = {
        "frame_base64": frame_b64,
        "attempt_id": str(attempt_id),
        "timestamp": ts
    }

    alert_type = None
    severity = None
    confidence = 1.0
    analysis = {}

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(url, json=payload, timeout=5.0)
            if resp.status_code == 200:
                data = resp.json()
                alert_type = data.get("alert_type")
                severity = data.get("severity")
                confidence = data.get("confidence", 1.0)
                analysis = data if isinstance(data, dict) else {}
            else:
                logger.error("ML service returned status %d: %s", resp.status_code, resp.text)
    except Exception as e:
        logger.error("ML service connection failed at %s: %s", url, e)

    # Fetch proctor session
    sess_res = await db.execute(select(ProctorSession).where(ProctorSession.attempt_id == att_uuid))
    session = sess_res.scalar_one_or_none()

    # 2. Apply deduction if an alert triggered
    if alert_type and alert_type in TRUST_DEDUCTIONS:
        current_score = await _apply_alert(
            attempt_id, alert_type, severity, confidence, ts, session, db, redis_client, frame_b64
        )
    else:
        current_score = await get_trust_score(attempt_id, redis_client)

    is_flagged = session.is_flagged if session else (current_score < FLAG_THRESHOLD)

    return {
        "alert_type": alert_type,
        "severity": severity,
        "confidence": confidence,
        "current_trust_score": current_score,
        "is_flagged": is_flagged,
        "face_count": analysis.get("face_count"),
        "yaw": analysis.get("yaw"),
        "pitch": analysis.get("pitch"),
        "total_alerts": session.total_alerts_count if session else 0
    }


async def record_client_event(
    attempt_id: str,
    event_type: str,
    db: AsyncSession,
    redis_client=None
) -> dict:
    """Records an integrity event reported by the exam page (tab switch, leaving fullscreen, copy/paste)."""
    if event_type not in CLIENT_EVENT_SEVERITY:
        raise HTTPException(status_code=400, detail="Unknown proctoring event")

    att_uuid = _to_uuid(attempt_id)
    sess_res = await db.execute(select(ProctorSession).where(ProctorSession.attempt_id == att_uuid))
    session = sess_res.scalar_one_or_none()

    now = time.time()
    key = f"{attempt_id}:{event_type}"
    if now - _client_event_last.get(key, 0.0) < CLIENT_EVENT_COOLDOWN:
        current_score = await get_trust_score(attempt_id, redis_client)
    else:
        _client_event_last[key] = now
        current_score = await _apply_alert(
            attempt_id, event_type, CLIENT_EVENT_SEVERITY[event_type], 1.0, now, session, db, redis_client
        )

    return {
        "alert_type": event_type,
        "severity": CLIENT_EVENT_SEVERITY[event_type],
        "confidence": 1.0,
        "current_trust_score": current_score,
        "is_flagged": session.is_flagged if session else (current_score < FLAG_THRESHOLD),
        "total_alerts": session.total_alerts_count if session else 0
    }


async def end_proctor_session(attempt_id: str, db: AsyncSession, redis_client=None) -> ProctorSession:
    """Finalizes session, updates final trust score on ExamAttempt and ProctorSession."""
    att_uuid = _to_uuid(attempt_id)
    sess_res = await db.execute(select(ProctorSession).where(ProctorSession.attempt_id == att_uuid))
    session = sess_res.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Proctor session not found")

    final_score = await get_trust_score(attempt_id, redis_client)

    session.final_trust_score = final_score
    if session.ended_at is None:
        session.ended_at = func.now()

    # Sync back to ExamAttempt
    att_res = await db.execute(select(ExamAttempt).where(ExamAttempt.id == att_uuid))
    attempt = att_res.scalar_one_or_none()
    if attempt:
        attempt.final_trust_score = final_score
        if session.is_flagged:
            attempt.is_flagged = True

    await db.commit()
    await db.refresh(session)
    return session
