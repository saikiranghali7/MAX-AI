from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any, Dict, List

import httpx

from app.config import DATA_DIR, get_live_llm_keys, get_settings

AUDIO_DIR = DATA_DIR / "audio"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)


EDGE_VOICES: List[Dict[str, str]] = [
    {"id": "en-US-AriaNeural", "label": "Aria (US Female - Natural)", "lang": "en-US"},
    {"id": "en-US-GuyNeural", "label": "Guy (US Male - Warm)", "lang": "en-US"},
    {"id": "en-US-JennyNeural", "label": "Jenny (US Female - Conversational)", "lang": "en-US"},
    {"id": "en-IN-NeerjaNeural", "label": "Neerja (India Female - Natural)", "lang": "en-IN"},
    {"id": "en-IN-PrabhatNeural", "label": "Prabhat (India Male - Clear)", "lang": "en-IN"},
    {"id": "en-GB-SoniaNeural", "label": "Sonia (UK Female - Crisp)", "lang": "en-GB"},
]


async def synthesize_speech(text: str, voice: str = "en-US-AriaNeural", rate: float = 1.0) -> Dict[str, Any]:
    clean = (text or "").strip()
    if not clean:
        return {"success": False, "error": "Text is required for TTS."}

    # Convert multiplier (e.g., 1.15 -> "+15%", 0.9 -> "-10%")
    pct = int(round((rate - 1.0) * 100))
    rate_str = f"{pct:+d}%"
    out_file = AUDIO_DIR / f"tts_{uuid.uuid4().hex[:10]}.mp3"

    try:
        import edge_tts

        comm = edge_tts.Communicate(clean[:3000], voice=voice, rate=rate_str)
        await comm.save(str(out_file))
        if out_file.exists() and out_file.stat().st_size > 0:
            return {
                "success": True,
                "engine": "edge-tts",
                "file_path": str(out_file),
                "filename": out_file.name,
                "url": f"/api/voice/audio/{out_file.name}",
            }
    except Exception as exc:
        edge_err = str(exc)
    else:
        edge_err = "Unknown edge-tts issue"

    # Fallback to offline pyttsx3 WAV
    try:
        import pyttsx3

        wav_file = AUDIO_DIR / f"tts_{uuid.uuid4().hex[:10]}.wav"
        engine = pyttsx3.init()
        engine.save_to_file(clean[:3000], str(wav_file))
        engine.runAndWait()
        if wav_file.exists() and wav_file.stat().st_size > 0:
            return {
                "success": True,
                "engine": "pyttsx3",
                "file_path": str(wav_file),
                "filename": wav_file.name,
                "url": f"/api/voice/audio/{wav_file.name}",
                "fallback_reason": edge_err,
            }
    except Exception as exc2:
        return {"success": False, "error": f"TTS synthesis failed (edge-tts: {edge_err}; pyttsx3: {exc2})"}

    return {"success": False, "error": "No TTS audio produced."}


async def transcribe_audio_bytes(audio_bytes: bytes, filename: str = "audio.webm") -> Dict[str, Any]:
    settings = get_settings()
    groq_key = get_live_llm_keys()["groq_api_key"] or settings.groq_api_key
    if not audio_bytes:
        return {"success": False, "error": "Empty audio payload."}

    if groq_key:
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                files = {"file": (filename, audio_bytes, "audio/webm")}
                data = {"model": "whisper-large-v3-turbo"}
                resp = await client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {groq_key}"},
                    files=files,
                    data=data,
                )
                resp.raise_for_status()
                result = resp.json()
                return {
                    "success": True,
                    "engine": "groq-whisper-large-v3-turbo",
                    "text": result.get("text", "").strip(),
                }
        except Exception as exc:
            return {"success": False, "error": f"Groq Whisper transcription failed: {exc}"}

    return {
        "success": False,
        "error": "Server-side STT requires GROQ_API_KEY (or use browser Web Speech Recognition).",
    }
