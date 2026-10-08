import uuid
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select, and_, or_, desc, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user, require_educator
from app.models.user import User
from app.models.live_session import LiveSession
from app.models.course import Course, Enrollment
from app.schemas.live_session import (
    CreateLiveSessionRequest,
    LiveSessionResponse
)
from app.services.live_session_service import signaling_manager
from app.utils.jwt import decode_token

router = APIRouter()
logger = logging.getLogger(__name__)

def fmt_session(s, names: Optional[dict] = None) -> LiveSessionResponse:
    host, course = (names or {}).get(s.id, (None, None))
    return LiveSessionResponse(
        id=str(s.id),
        course_id=str(s.course_id) if s.course_id else None,
        host_educator_id=str(s.educator_id),
        host_name=host,
        course_title=course,
        title=s.title,
        room_id=s.room_id,
        scheduled_at=s.scheduled_at,
        is_active=bool(s.is_active),
        ended_at=s.ended_at,
        created_at=s.created_at
    )

async def _names(sessions, db: AsyncSession) -> dict:
    """Host and course names for a batch of sessions."""
    if not sessions:
        return {}
    hosts = dict((await db.execute(
        select(User.id, User.first_name + " " + User.last_name).where(User.id.in_({s.educator_id for s in sessions}))
    )).all())
    course_ids = {s.course_id for s in sessions if s.course_id}
    courses = dict((await db.execute(select(Course.id, Course.title).where(Course.id.in_(course_ids)))).all()) if course_ids else {}
    return {s.id: (hosts.get(s.educator_id), courses.get(s.course_id)) for s in sessions}

def _to_uuid(val):
    if isinstance(val, uuid.UUID):
        return val
    try:
        return uuid.UUID(str(val))
    except (ValueError, TypeError):
        return val


@router.post("/sessions", response_model=LiveSessionResponse, status_code=status.HTTP_201_CREATED)
async def create_live_session(
    payload: CreateLiveSessionRequest,
    current_user: User = Depends(require_educator),
    db: AsyncSession = Depends(get_db)
):
    """Educator-only: Schedules or immediately launches a WebRTC live classroom."""
    course_uuid = None
    if payload.course_id:
        course_uuid = _to_uuid(payload.course_id)
        course = (await db.execute(select(Course).where(Course.id == course_uuid))).scalar_one_or_none()
        if not course or (course.educator_id != current_user.id and current_user.role.value != "admin"):
            raise HTTPException(status_code=404, detail="Course not found")
    unique_room = f"room_{uuid.uuid4().hex[:12]}"

    session = LiveSession(
        course_id=course_uuid,
        educator_id=current_user.id,
        title=payload.title,
        room_id=unique_room,
        scheduled_at=payload.scheduled_at,
        started_at=func.now(),
        is_active=True
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)

    names = await _names([session], db)
    return fmt_session(session, names)


@router.get("/sessions", response_model=List[LiveSessionResponse])
async def list_live_sessions(
    course_id: Optional[str] = Query(None),
    active_only: bool = Query(True),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lists scheduled and active live classroom sessions."""
    filters = []
    if course_id:
        filters.append(LiveSession.course_id == _to_uuid(course_id))
    if active_only:
        filters.append(LiveSession.is_active == True)

    # Educators see the rooms they host; learners see rooms for courses they are enrolled in
    role = current_user.role.value
    if role == "educator":
        filters.append(LiveSession.educator_id == current_user.id)
    elif role == "learner":
        enrolled = select(Enrollment.course_id).where(Enrollment.learner_id == current_user.id)
        filters.append(or_(LiveSession.course_id.is_(None), LiveSession.course_id.in_(enrolled)))

    query = select(LiveSession)
    if filters:
        query = query.where(and_(*filters))
    query = query.order_by(desc(LiveSession.created_at)).limit(50)

    result = await db.execute(query)
    sessions = result.scalars().all()
    names = await _names(sessions, db)

    return [
        fmt_session(s, names)
        for s in sessions
    ]


@router.get("/sessions/{room_id}", response_model=LiveSessionResponse)
async def get_live_session(
    room_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Retrieves metadata and status for a specific WebRTC room."""
    result = await db.execute(select(LiveSession).where(LiveSession.room_id == room_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Live classroom session not found")

    names = await _names([session], db)
    return fmt_session(session, names)


@router.patch("/sessions/{room_id}/end", response_model=LiveSessionResponse)
async def end_live_session(
    room_id: str,
    current_user: User = Depends(require_educator),
    db: AsyncSession = Depends(get_db)
):
    """Educator-only: Concludes the live classroom session."""
    result = await db.execute(select(LiveSession).where(LiveSession.room_id == room_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Live classroom session not found")

    if session.educator_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=403, detail="Not authorized to end this session")

    session.is_active = False
    session.ended_at = func.now()
    await db.commit()
    await db.refresh(session)

    names = await _names([session], db)
    return fmt_session(session, names)


@router.websocket("/ws/{room_id}")
async def live_signaling_websocket(
    websocket: WebSocket,
    room_id: str,
    peer_id: Optional[str] = Query(None),
    token: Optional[str] = Query(None)
):
    """
    Real-time WebRTC signaling WebSocket endpoint.
    Transfers SDP offers, answers, ICE candidates, and text chat messages between peers.
    """
    # Browsers cannot set headers on a WebSocket, so the access token travels as a query param
    claims = decode_token(token) if token else None
    if not claims or claims.get("type") != "access":
        await websocket.close(code=4401)
        return

    pid = peer_id or f"peer_{uuid.uuid4().hex[:8]}"
    await signaling_manager.connect(room_id, pid, websocket)

    try:
        while True:
            data = await websocket.receive_json()
            # Forward signaling payload
            await signaling_manager.forward_signal(room_id, pid, data)
    except WebSocketDisconnect:
        await signaling_manager.disconnect(room_id, pid)
    except Exception as e:
        logger.error("WebRTC signaling error for peer %s in room %s: %s", pid, room_id, e)
        await signaling_manager.disconnect(room_id, pid)
