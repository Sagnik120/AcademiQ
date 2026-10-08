from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.schemas.auth import (
    RegisterRequest, LoginRequest, AuthResponse,
    TokenResponse, RefreshRequest, MessageResponse, UserResponse
)
from app.services.auth_service import register_user, login_user, refresh_tokens, user_response
from app.utils.jwt import create_access_token, create_refresh_token
from app.dependencies import get_current_user
from app.models.user import User

router = APIRouter()

@router.post("/register", response_model=AuthResponse, status_code=201)
async def register(data: RegisterRequest, db: AsyncSession = Depends(get_db)):
    user = await register_user(data, db)
    token_data = {"sub": str(user.id), "role": user.role.value, "email": user.email}
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)
    return AuthResponse(
        user=user_response(user),
        tokens=TokenResponse(access_token=access_token, refresh_token=refresh_token)
    )

@router.post("/login", response_model=AuthResponse)
async def login(data: LoginRequest, db: AsyncSession = Depends(get_db)):
    user, access_token, refresh_token = await login_user(data, db)
    return AuthResponse(
        user=user_response(user),
        tokens=TokenResponse(access_token=access_token, refresh_token=refresh_token)
    )

@router.post("/refresh", response_model=TokenResponse)
async def refresh(data: RefreshRequest, db: AsyncSession = Depends(get_db)):
    access_token, new_refresh = await refresh_tokens(data.refresh_token, db)
    return TokenResponse(access_token=access_token, refresh_token=new_refresh)

@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return user_response(current_user)

@router.post("/logout", response_model=MessageResponse)
async def logout(current_user: User = Depends(get_current_user)):
    # With stateless JWT, logout is handled client-side
    # Redis token blacklist can be added later
    return MessageResponse(message="Logged out successfully")
