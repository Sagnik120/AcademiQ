import os
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import DBAPIError
from app.config import settings
from app.database import engine
from app.db_bootstrap import sync_schema
from app.routers import (
    auth, users, courses, questions, exams,
    proctoring, genai, storage, admin, notifications, live_sessions
)

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await sync_schema(engine)
    except Exception as e:
        logger.error("Schema sync failed: %s", e)
    yield

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list({
        settings.FRONTEND_URL,
        "http://localhost:3000", "http://127.0.0.1:3000",
        "http://localhost:5500", "http://127.0.0.1:5500",
    }),
    # In development the frontend may run on any local port (Next moves to 3001 when 3000 is taken)
    # or be opened through the machine's LAN address
    allow_origin_regex=(
        r"^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+):\d+$"
        if settings.APP_ENV == "development" else None
    ),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(DBAPIError)
async def database_error_handler(request: Request, exc: DBAPIError):
    # Without this the browser sees a bare 500 with no CORS headers and reports a network error
    logger.error("Database error on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again."})

app.include_router(auth.router, prefix="/api/v1/auth", tags=["Auth"])
app.include_router(users.router, prefix="/api/v1/users", tags=["Users"])
app.include_router(courses.router, prefix="/api/v1/courses", tags=["Courses"])
app.include_router(questions.router, prefix="/api/v1/educator/questions", tags=["Question Bank"])
app.include_router(exams.router, prefix="/api/v1", tags=["Exams"])
app.include_router(proctoring.router, prefix="/api/v1/proctor", tags=["Proctoring"])
app.include_router(genai.router, prefix="/api/v1/genai", tags=["AI Generation"])
app.include_router(storage.router, prefix="/api/v1/storage", tags=["Storage"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["Admin"])
app.include_router(notifications.router, prefix="/api/v1/notifications", tags=["Notifications"])
app.include_router(live_sessions.router, prefix="/api/v1/live", tags=["Live Sessions & WebRTC"])

# Files stored by the local-disk fallback of the storage service
_uploads_dir = os.path.join(os.getcwd(), "uploads")
os.makedirs(_uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=_uploads_dir), name="uploads")

@app.get("/")
async def root():
    return {"message": "PrepEz API is running", "docs": "/api/docs"}

@app.get("/health")
async def health():
    return {"status": "ok"}
