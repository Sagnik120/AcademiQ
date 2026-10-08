from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from fastapi import HTTPException, status
from app.models.user import User, UserRole
from app.schemas.auth import RegisterRequest, LoginRequest
from app.utils.password import hash_password, verify_password
from app.utils.jwt import create_access_token, create_refresh_token, decode_token
from sqlalchemy import func
import secrets

def user_response(user: User):
    from app.schemas.auth import UserResponse
    return UserResponse(
        id=str(user.id),
        email=user.email,
        first_name=user.first_name,
        last_name=user.last_name,
        role=user.role.value if hasattr(user.role, "value") else user.role,
        is_email_verified=bool(user.is_email_verified),
        avatar_url=user.avatar_url,
        id_photo_url=user.id_photo_url,
        bio=user.bio,
        institution=user.institution,
        created_at=user.created_at
    )

async def register_user(data: RegisterRequest, db: AsyncSession):
    # Check if email already exists
    result = await db.execute(select(User).where(func.lower(User.email) == data.email))
    existing = result.scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered"
        )

    verification_token = secrets.token_urlsafe(32)

    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        role=UserRole(data.role.value),
        first_name=data.first_name,
        last_name=data.last_name,
        email_verification_token=verification_token
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    # TODO: Send verification email via Resend when configured
    print(f"[DEV] Verification token for {user.email}: {verification_token}")

    return user

async def login_user(data: LoginRequest, db: AsyncSession):
    # Emails are matched case-insensitively so "Name@x.com" and "name@x.com" are one account
    result = await db.execute(select(User).where(func.lower(User.email) == data.email))
    user = result.scalars().first()

    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    if not user.is_active or user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive or deleted"
        )

    user.last_login_at = func.now()
    await db.commit()
    await db.refresh(user)

    token_data = {"sub": str(user.id), "role": user.role.value, "email": user.email}
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)

    return user, access_token, refresh_token

async def refresh_tokens(refresh_token: str, db: AsyncSession):
    payload = decode_token(refresh_token)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token"
        )

    # A deactivated or deleted account must not be able to mint new tokens
    result = await db.execute(select(User).where(User.id == payload["sub"]))
    user = result.scalar_one_or_none()
    if not user or not user.is_active or user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive or deleted"
        )

    token_data = {"sub": str(user.id), "role": user.role.value, "email": user.email}
    new_access = create_access_token(token_data)
    new_refresh = create_refresh_token(token_data)
    return new_access, new_refresh
