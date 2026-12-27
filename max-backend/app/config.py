from __future__ import annotations

import os
import secrets
from pathlib import Path
from functools import lru_cache
from typing import List, Optional

from dotenv import dotenv_values, load_dotenv
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent
FRONTEND_ENV = REPO_ROOT / "max-ai" / ".env.local"
BACKEND_ENV = BASE_DIR / ".env"
DATA_DIR = BASE_DIR / "data"
SCREENSHOTS_DIR = DATA_DIR / "screenshots"
SCRIPTS_DIR = DATA_DIR / "scripts"
UPLOADS_DIR = DATA_DIR / "uploads"
DOWNLOADS_OUT_DIR = DATA_DIR / "downloads"
SECRET_FILE = DATA_DIR / ".max_secret"

# Ensure data directories exist
for _d in (DATA_DIR, SCREENSHOTS_DIR, SCRIPTS_DIR, UPLOADS_DIR, DOWNLOADS_OUT_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# Load environment variables without overwriting already-exported vars
if BACKEND_ENV.exists():
    load_dotenv(BACKEND_ENV, override=False)
if FRONTEND_ENV.exists():
    load_dotenv(FRONTEND_ENV, override=False)


def _load_or_create_api_token() -> str:
    env_token = os.getenv("MAX_API_TOKEN", "").strip()
    if env_token:
        return env_token
    if SECRET_FILE.exists():
        stored = SECRET_FILE.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = f"max_{secrets.token_urlsafe(32)}"
    SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated


class Settings(BaseSettings):
    app_name: str = "MAX AI Backend"
    app_version: str = "2.0.0"
    host: str = os.getenv("MAX_HOST", "0.0.0.0")
    port: int = int(os.getenv("MAX_PORT", "8001"))

    groq_api_key: Optional[str] = os.getenv("GROQ_API_KEY")
    openai_api_key: Optional[str] = os.getenv("OPENAI_API_KEY")
    gemini_api_key: Optional[str] = os.getenv("GEMINI_API_KEY")
    default_model: str = os.getenv("MAX_DEFAULT_MODEL", "llama-3.3-70b-versatile")

    api_token: str = _load_or_create_api_token()
    safety_policy: str = os.getenv("MAX_SAFETY_POLICY", "ask_high")
    database_url: str = f"sqlite:///{(DATA_DIR / 'max_ai.db').as_posix()}"

    allowed_origins: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "*",
    ]

    model_config = {
        "extra": "ignore",
    }


_CACHED_API_TOKEN = _load_or_create_api_token()


def get_live_llm_keys() -> dict[str, Optional[str]]:
    """Read LLM API keys freshly from .env files and environment so key edits take effect without restart."""
    merged: dict[str, str] = {}
    if FRONTEND_ENV.exists():
        for k, v in dotenv_values(FRONTEND_ENV).items():
            if v:
                merged[k] = v.strip().strip('"').strip("'")
    if BACKEND_ENV.exists():
        for k, v in dotenv_values(BACKEND_ENV).items():
            if v:
                merged[k] = v.strip().strip('"').strip("'")
    for key in ("GROQ_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"):
        env_val = os.getenv(key)
        if env_val and key not in merged:
            merged[key] = env_val.strip().strip('"').strip("'")
    return {
        "groq_api_key": merged.get("GROQ_API_KEY") or None,
        "openai_api_key": merged.get("OPENAI_API_KEY") or None,
        "gemini_api_key": merged.get("GEMINI_API_KEY") or None,
    }


@lru_cache()
def get_settings() -> Settings:
    return Settings(api_token=_CACHED_API_TOKEN)
