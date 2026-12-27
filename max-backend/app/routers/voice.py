from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.routers.files import extract_uploaded_bytes
from app.security.auth import require_auth
from app.tools.voice_tools import AUDIO_DIR, EDGE_VOICES, synthesize_speech, transcribe_audio_bytes

router = APIRouter(prefix="/api/voice", tags=["voice"])


class TTSRequest(BaseModel):
    text: str
    voice: str = "en-US-AriaNeural"
    rate: float = 1.05


@router.get("/voices")
def list_voices(auth: dict = Depends(require_auth)):
    return {"voices": EDGE_VOICES}


@router.post("/tts")
async def tts_endpoint(payload: TTSRequest, auth: dict = Depends(require_auth)):
    res = await synthesize_speech(payload.text, voice=payload.voice, rate=payload.rate)
    if not res.get("success"):
        raise HTTPException(status_code=500, detail=res.get("error") or "TTS failed")
    return res


@router.get("/audio/{filename}")
def serve_audio(filename: str):
    safe_name = Path(filename).name
    target = AUDIO_DIR / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Audio file not found.")
    media = "audio/mpeg" if target.suffix == ".mp3" else "audio/wav"
    return FileResponse(path=str(target), media_type=media)


@router.post("/stt")
async def stt_endpoint(request: Request, auth: dict = Depends(require_auth)):
    fname, data = await extract_uploaded_bytes(request, default_filename="audio.webm")
    res = await transcribe_audio_bytes(data, filename=fname)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error") or "STT failed")
    return res
