from __future__ import annotations

import json
import secrets
import time
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.engine import run_agent_task
from app.db import Device, get_db, utcnow
from app.security.auth import generate_pairing_code, hash_token, require_auth
from app.security.policy import record_audit_log
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/devices", tags=["devices"])

# In-memory short-lived pairing codes: {code: {"expires_at": float, "label": str}}
_ACTIVE_PAIRING_CODES: Dict[str, dict] = {}


class PairingCodeCreate(BaseModel):
    label: str = "Android Companion"


class PairDeviceRequest(BaseModel):
    pairing_code: str
    device_name: str
    platform: str = "android"
    capabilities: List[str] = ["chat", "voice", "tts", "notifications", "calls"]


class DeviceCommandRequest(BaseModel):
    command: str


@router.get("")
def list_devices(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    rows = db.query(Device).order_by(Device.last_seen.desc()).all()
    return {
        "devices": [
            {
                "id": d.id,
                "name": d.name,
                "platform": d.platform,
                "device_type": d.device_type,
                "ip_address": d.ip_address,
                "status": d.status,
                "capabilities": json.loads(d.capabilities_json or "[]"),
                "last_seen": d.last_seen.isoformat(),
                "created_at": d.created_at.isoformat(),
            }
            for d in rows
        ],
        "ws_connections": ws_manager.active_summary(),
    }


@router.post("/pairing-code")
def create_pairing_code(payload: PairingCodeCreate, auth: dict = Depends(require_auth)):
    now = time.time()
    # Prune expired
    for k in [code for code, v in _ACTIVE_PAIRING_CODES.items() if v["expires_at"] < now]:
        _ACTIVE_PAIRING_CODES.pop(k, None)

    code = generate_pairing_code()
    _ACTIVE_PAIRING_CODES[code] = {
        "expires_at": now + 300,  # 5 minutes
        "label": payload.label,
    }
    return {"pairing_code": code, "expires_in_seconds": 300}


@router.post("/pair")
def pair_device(payload: PairDeviceRequest, request: Request, db: Session = Depends(get_db)):
    now = time.time()
    code = (payload.pairing_code or "").strip()
    entry = _ACTIVE_PAIRING_CODES.get(code)
    if not entry or entry["expires_at"] < now:
        _ACTIVE_PAIRING_CODES.pop(code, None)
        raise HTTPException(status_code=401, detail="Invalid or expired pairing code. Generate a new code in the MAX AI Dashboard.")

    _ACTIVE_PAIRING_CODES.pop(code, None)
    raw_token = f"maxdev_{secrets.token_urlsafe(32)}"
    dev = Device(
        name=payload.device_name.strip() or "Android Device",
        platform=payload.platform.strip().lower() or "android",
        device_type="companion",
        ip_address=request.client.host if request.client else None,
        token_hash=hash_token(raw_token),
        status="online",
        capabilities_json=json.dumps(payload.capabilities),
        last_seen=utcnow(),
    )
    db.add(dev)
    db.commit()
    db.refresh(dev)
    record_audit_log(
        db,
        actor=f"device:{dev.name}",
        device_id=dev.id,
        action="device_paired",
        risk_level="MEDIUM",
        status="allowed",
        target=dev.platform,
    )
    return {
        "success": True,
        "device": {
            "id": dev.id,
            "name": dev.name,
            "platform": dev.platform,
            "status": dev.status,
            "capabilities": payload.capabilities,
        },
        "device_token": raw_token,
    }


@router.post("/{device_id}/ping")
async def ping_device(device_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found.")
    await ws_manager.broadcast("mobile_notification", {
        "device_id": device_id,
        "title": "MAX AI Connection Check",
        "body": f"Ping from MAX AI Windows Desktop Agent to {dev.name}!",
    }, target_client_type="mobile")
    return {"success": True, "device_id": device_id, "message": "Notification broadcast to connected mobile clients."}


@router.post("/{device_id}/command")
async def send_device_command(device_id: str, payload: DeviceCommandRequest, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found.")
    res = await run_agent_task(
        user_command=payload.command,
        source="mobile",
        actor=f"device:{dev.name}",
        device_id=dev.id,
    )
    return res


@router.delete("/{device_id}")
def remove_device(device_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found.")
    db.delete(dev)
    db.commit()
    return {"deleted": True, "id": device_id}
