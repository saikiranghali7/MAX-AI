from __future__ import annotations

import base64
import uuid
from email.parser import BytesParser
from email.policy import default as email_policy
from pathlib import Path
from typing import Tuple

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse

from app.config import SCREENSHOTS_DIR, UPLOADS_DIR
from app.security.auth import require_auth
from app.tools.file_tools import read_document

router = APIRouter(prefix="/api/files", tags=["files"])


async def extract_uploaded_bytes(request: Request, default_filename: str = "upload.bin") -> Tuple[str, bytes]:
    ct = (request.headers.get("content-type") or "").lower()
    raw_body = await request.body()

    if "application/json" in ct:
        import json
        payload = json.loads(raw_body.decode("utf-8"))
        fname = payload.get("filename") or default_filename
        b64 = payload.get("content_base64") or ""
        if "," in b64 and b64.startswith("data:"):
            b64 = b64.split(",", 1)[1]
        return Path(fname).name, base64.b64decode(b64)

    if "multipart/form-data" in ct:
        header_bytes = f"Content-Type: {request.headers.get('content-type')}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8")
        msg = BytesParser(policy=email_policy).parsebytes(header_bytes + raw_body)
        for part in msg.iter_parts():
            disp = part.get_content_disposition()
            if disp == "form-data":
                fname = part.get_filename() or default_filename
                payload_bytes = part.get_payload(decode=True)
                if payload_bytes is not None:
                    return Path(fname).name, payload_bytes
        raise HTTPException(status_code=400, detail="No file part found in multipart upload.")

    fname = request.headers.get("x-filename") or default_filename
    return Path(fname).name, raw_body


@router.post("/upload")
async def upload_file(request: Request, auth: dict = Depends(require_auth)):
    safe_name, raw = await extract_uploaded_bytes(request, default_filename="upload.txt")
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    dest = UPLOADS_DIR / f"{uuid.uuid4().hex[:8]}_{safe_name}"
    dest.write_bytes(raw)

    preview = ""
    doc_res = read_document(str(dest), max_chars=8000)
    if doc_res.get("success") and isinstance(doc_res.get("data"), dict):
        preview = doc_res["data"].get("content", "")

    return {
        "success": True,
        "filename": safe_name,
        "stored_path": str(dest),
        "size_bytes": len(raw),
        "text_preview": preview,
    }


@router.get("/screenshot/{filename}")
def get_screenshot(filename: str):
    safe_name = Path(filename).name
    target = SCREENSHOTS_DIR / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Screenshot not found.")
    return FileResponse(path=str(target), media_type="image/png")
