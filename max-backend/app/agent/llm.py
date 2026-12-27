from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

import httpx

from app.config import get_live_llm_keys, get_settings


GROQ_FALLBACK_MODELS = [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "mixtral-8x7b-32768",
    "openai/gpt-oss-20b",
]


async def call_llm(
    messages: List[Dict[str, str]],
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 2048,
    json_mode: bool = False,
) -> Dict[str, Any]:
    """Call Groq / OpenAI / Gemini LLM with clean fallback and error reporting."""
    settings = get_settings()
    live_keys = get_live_llm_keys()
    groq_key = live_keys["groq_api_key"] or settings.groq_api_key
    openai_key = live_keys["openai_api_key"] or settings.openai_api_key
    gemini_key = live_keys["gemini_api_key"] or settings.gemini_api_key
    preferred = model or settings.default_model

    # 1. Try Groq OpenAI-compatible API
    if groq_key:
        models_to_try = [preferred] + [m for m in GROQ_FALLBACK_MODELS if m != preferred]
        last_err = None
        async with httpx.AsyncClient(timeout=40.0) as client:
            for m in models_to_try:
                payload: Dict[str, Any] = {
                    "model": m,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
                if json_mode:
                    payload["response_format"] = {"type": "json_object"}
                try:
                    resp = await client.post(
                        "https://api.groq.com/openai/v1/chat/completions",
                        headers={
                            "Authorization": f"Bearer {groq_key.strip()}",
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                    if resp.status_code == 400 and json_mode:
                        # Retry without strict response_format if a fallback model doesn't support it
                        payload.pop("response_format", None)
                        resp = await client.post(
                            "https://api.groq.com/openai/v1/chat/completions",
                            headers={
                                "Authorization": f"Bearer {groq_key.strip()}",
                                "Content-Type": "application/json",
                            },
                            json=payload,
                        )
                    if resp.status_code == 401:
                        err_info = resp.json().get("error", {}) if resp.headers.get("content-type", "").startswith("application/json") else {}
                        code = err_info.get("code") or "unauthorized"
                        msg = err_info.get("message") or "Invalid or expired API key"
                        last_err = f"Groq API Key rejected ({code}: {msg}). Update GROQ_API_KEY in max-ai/.env.local or max-backend/.env."
                        break
                    resp.raise_for_status()
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    if content:
                        return {"success": True, "provider": "groq", "model": m, "content": content}
                except httpx.HTTPStatusError as exc:
                    last_err = f"HTTP {exc.response.status_code} from Groq API"
                    continue
                except Exception as exc:
                    last_err = str(exc)
                    continue

        if not openai_key and not gemini_key:
            return {"success": False, "error": f"Groq LLM failed: {last_err}"}

    # 2. Try OpenAI API
    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=40.0) as client:
                payload = {
                    "model": "gpt-4o-mini",
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
                if json_mode:
                    payload["response_format"] = {"type": "json_object"}
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {openai_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
                return {
                    "success": True,
                    "provider": "openai",
                    "model": "gpt-4o-mini",
                    "content": data["choices"][0]["message"]["content"],
                }
        except Exception as exc:
            if not gemini_key:
                return {"success": False, "error": f"OpenAI LLM failed: {exc}"}

    # 3. Try Gemini REST API
    if gemini_key:
        try:
            system_text = "\n".join(m["content"] for m in messages if m["role"] == "system")
            user_parts = [f"{m['role'].upper()}: {m['content']}" for m in messages if m["role"] != "system"]
            prompt = f"{system_text}\n\n" + "\n\n".join(user_parts)
            async with httpx.AsyncClient(timeout=40.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={gemini_key}",
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                )
                resp.raise_for_status()
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                return {"success": True, "provider": "gemini", "model": "gemini-2.0-flash", "content": text}
        except Exception as exc:
            return {"success": False, "error": f"Gemini LLM failed: {exc}"}

    return {
        "success": False,
        "error": "No LLM API key configured (set GROQ_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY).",
    }


def extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group(0))
        except Exception:
            return None
    return None
