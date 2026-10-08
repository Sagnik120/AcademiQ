import uuid
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException, status
from pydantic import BaseModel
from typing import Optional
from app.dependencies import get_current_user
from app.models.user import User
from app.services.storage_service import upload_file_bytes

router = APIRouter()

MAX_UPLOAD_BYTES = 200 * 1024 * 1024
ALLOWED_EXTENSIONS = {
    "pdf", "png", "jpg", "jpeg", "webp", "gif", "mp4", "webm", "mov",
    "mp3", "wav", "txt", "md", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "csv", "zip"
}

class UploadResponse(BaseModel):
    url: str
    public_id: str
    filename: str
    size: int
    message: str

@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_asset(
    file: UploadFile = File(...),
    folder: Optional[str] = Form("general"),
    current_user: User = Depends(get_current_user)
):
    """
    Uploads a file (image, PDF document, video) to Cloudinary or local storage fallback.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename missing in upload payload")

    # Generate safe unique filename
    ext = file.filename.split(".")[-1] if "." in file.filename else ""
    safe_name = f"{uuid.uuid4()}.{ext}" if ext else str(uuid.uuid4())

    if ext.lower() not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="This file type is not allowed")

    contents = await file.read()
    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 200 MB")

    result = upload_file_bytes(
        file_bytes=contents,
        filename=safe_name,
        folder=folder or "general"
    )

    return UploadResponse(
        url=result["url"],
        public_id=result["public_id"],
        filename=result["filename"],
        size=result["size"],
        message="Asset uploaded successfully"
    )
