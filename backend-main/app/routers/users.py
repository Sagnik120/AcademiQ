import base64
import uuid
import logging
import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.auth import (
    UserResponse, ProfileUpdateRequest, ChangePasswordRequest, PhotoRequest, MessageResponse
)
from app.services.auth_service import user_response
from app.services.storage_service import upload_file_bytes
from app.utils.password import hash_password, verify_password

router = APIRouter()
logger = logging.getLogger(__name__)

MAX_PHOTO_BYTES = 5 * 1024 * 1024


def decode_photo(image_base64: str) -> bytes:
    """Decodes a base64 / data-URL JPEG or PNG and rejects anything else."""
    b64 = image_base64.split(",", 1)[1] if "," in image_base64 else image_base64
    try:
        raw = base64.b64decode(b64, validate=False)
    except Exception:
        raise HTTPException(status_code=400, detail="Photo is not valid base64")
    if len(raw) == 0 or len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=400, detail="Photo must be under 5 MB")
    if not (raw[:3] == b"\xff\xd8\xff" or raw[:8] == b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=400, detail="Photo must be a JPEG or PNG image")
    return raw


@router.get("/profile", response_model=UserResponse)
async def get_profile(current_user: User = Depends(get_current_user)):
    return user_response(current_user)


@router.patch("/profile", response_model=UserResponse)
async def update_profile(
    data: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    for field, value in data.model_dump(exclude_unset=True).items():
        if field in ("first_name", "last_name") and value is None:
            continue
        setattr(current_user, field, value)
    await db.commit()
    await db.refresh(current_user)
    return user_response(current_user)


@router.post("/profile/avatar", response_model=UserResponse)
async def upload_avatar(
    data: PhotoRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Stores a profile picture. This is cosmetic; identity checks use the Face ID photo."""
    raw = decode_photo(data.image_base64)
    ext = "png" if raw[:4] == b"\x89PNG" else "jpg"
    stored = upload_file_bytes(raw, f"{uuid.uuid4()}.{ext}", folder="avatars")
    current_user.avatar_url = stored["url"]
    await db.commit()
    await db.refresh(current_user)
    return user_response(current_user)


@router.post("/profile/face-id", response_model=UserResponse)
async def enrol_face_id(
    data: PhotoRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Enrols the reference face photo used to verify the candidate before proctored exams.
    The ML service must confirm the photo shows exactly one clear face.
    """
    raw = decode_photo(data.image_base64)
    url = f"{settings.ML_SERVICE_URL.rstrip('/')}/check-face"
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(url, json={"image_base64": base64.b64encode(raw).decode()}, timeout=20.0)
    except Exception as e:
        logger.error("ML service unreachable at %s: %s", url, e)
        raise HTTPException(status_code=503, detail="Face check service is offline. Try again shortly.")
    if resp.status_code != 200:
        raise HTTPException(status_code=400, detail="That photo could not be read. Try another one.")
    check = resp.json()
    if not check.get("usable"):
        raise HTTPException(status_code=422, detail=check.get("message") or "Photo must show exactly one clear face.")

    ext = "png" if raw[:4] == b"\x89PNG" else "jpg"
    stored = upload_file_bytes(raw, f"{uuid.uuid4()}.{ext}", folder="face-id")
    current_user.id_photo_url = stored["url"]
    await db.commit()
    await db.refresh(current_user)
    return user_response(current_user)


@router.post("/profile/password", response_model=MessageResponse)
async def change_password(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    if not verify_password(data.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = hash_password(data.new_password)
    await db.commit()
    return MessageResponse(message="Password updated")
