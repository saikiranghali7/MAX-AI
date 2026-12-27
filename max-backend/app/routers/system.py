from __future__ import annotations

import importlib.util
import json
import platform
import socket

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.engine import coordinator
from app.config import get_live_llm_keys, get_settings
from app.db import AuditLog, Task, get_db
from app.security.auth import require_auth
from app.security.policy import emergency_stop, record_audit_log
from app.tools.browser_tools import _find_browser_executable
from app.tools.desktop_tools import get_system_metrics, list_windows
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/system", tags=["system"])


class EmergencyStopRequest(BaseModel):
    reason: str = "User triggered emergency stop"


def _has_module(mod: str) -> bool:
    return importlib.util.find_spec(mod) is not None


def _get_local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "platform": platform.system(),
        "emergency_stop": emergency_stop.is_stopped,
        "emergency_reason": emergency_stop.reason,
        "ws_connections": ws_manager.active_summary(),
    }


@router.get("/integrations")
def integrations_status(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    settings = get_settings()
    live_keys = get_live_llm_keys()
    active_tasks = db.query(Task).filter(Task.status.in_(["planning", "running", "awaiting_approval"])).count()
    return {
        "local_ip": _get_local_ip(),
        "port": settings.port,
        "emergency_stop": emergency_stop.is_stopped,
        "active_tasks": active_tasks,
        "ws_connections": ws_manager.active_summary(),
        "integrations": {
            "llm_groq": {"configured": bool(live_keys["groq_api_key"] or settings.groq_api_key), "default_model": settings.default_model},
            "llm_openai": {"configured": bool(live_keys["openai_api_key"] or settings.openai_api_key)},
            "llm_gemini": {"configured": bool(live_keys["gemini_api_key"] or settings.gemini_api_key)},
            "windows_agent": {
                "os": platform.platform(),
                "pyautogui": _has_module("pyautogui"),
                "pygetwindow": _has_module("pygetwindow"),
                "pywin32": _has_module("win32gui"),
                "mss": _has_module("mss"),
                "psutil": _has_module("psutil"),
            },
            "browser_engine": {
                "playwright_installed": _has_module("playwright"),
                "browser_executable": _find_browser_executable(),
                "http_fallback": True,
            },
            "voice_engine": {
                "edge_tts": _has_module("edge_tts"),
                "pyttsx3": _has_module("pyttsx3"),
                "whisper_api": bool(settings.groq_api_key),
            },
        },
    }


@router.get("/metrics")
def system_metrics(auth: dict = Depends(require_auth)):
    return get_system_metrics()


@router.get("/windows")
def open_windows(auth: dict = Depends(require_auth)):
    return list_windows()


@router.get("/audit")
def audit_logs(limit: int = 100, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    rows = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit).all()
    return {
        "logs": [
            {
                "id": a.id,
                "timestamp": a.timestamp.isoformat(),
                "actor": a.actor,
                "device_id": a.device_id,
                "action": a.action,
                "tool_name": a.tool_name,
                "risk_level": a.risk_level,
                "status": a.status,
                "target": a.target,
                "details": json.loads(a.details_json or "{}"),
            }
            for a in rows
        ]
    }


@router.post("/emergency-stop")
async def trigger_emergency_stop(
    payload: EmergencyStopRequest,
    db: Session = Depends(get_db),
    auth: dict = Depends(require_auth),
):
    emergency_stop.trigger(payload.reason)
    cancelled_count = coordinator.cancel_all_active()
    record_audit_log(
        db,
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
        action="emergency_stop_triggered",
        risk_level="HIGH",
        status="enforced",
        details={"reason": payload.reason, "cancelled_tasks": cancelled_count},
    )
    await ws_manager.broadcast("emergency_stop", {"stopped": True, "reason": payload.reason, "cancelled_tasks": cancelled_count})
    return {"stopped": True, "reason": payload.reason, "cancelled_tasks": cancelled_count}


@router.post("/reset-stop")
async def reset_emergency_stop(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    emergency_stop.reset()
    record_audit_log(
        db,
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
        action="emergency_stop_reset",
        risk_level="MEDIUM",
        status="allowed",
    )
    await ws_manager.broadcast("emergency_stop", {"stopped": False, "reason": None})
    return {"stopped": False}
