from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timezone
from typing import Optional

from fastapi import Header, HTTPException, Request, WebSocket, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import Device


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_pairing_code() -> str:
    # 6-digit numeric pairing code for easy mobile entry
    return f"{secrets.randbelow(900000) + 100000}"


def verify_api_token(
    token: Optional[str],
    db: Optional[Session] = None,
    allow_local_bypass: bool = False,
    client_host: Optional[str] = None,
) -> dict:
    settings = get_settings()

    if token:
        if hmac.compare_digest(token, settings.api_token):
            return {"actor": "admin", "device_id": None}

        if db is not None:
            th = hash_token(token)
            dev = db.query(Device).filter(Device.token_hash == th).first()
            if dev and dev.status != "revoked":
                dev.status = "online"
                dev.last_seen = datetime.now(timezone.utc)
                db.commit()
                return {"actor": f"device:{dev.name}", "device_id": dev.id}

    if allow_local_bypass and client_host in ("127.0.0.1", "::1", "localhost", "testclient"):
        return {"actor": "local_web", "device_id": None}

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing MAX AI authentication token.",
    )


def extract_bearer_or_header(
    authorization: Optional[str] = Header(default=None),
    x_max_token: Optional[str] = Header(default=None),
) -> Optional[str]:
    if x_max_token:
        return x_max_token.strip()
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


async def require_auth(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_max_token: Optional[str] = Header(default=None),
) -> dict:
    from app.db import SessionLocal

    token = extract_bearer_or_header(authorization, x_max_token)
    client_host = request.client.host if request.client else None
    with SessionLocal() as db:
        return verify_api_token(
            token=token,
            db=db,
            allow_local_bypass=True,
            client_host=client_host,
        )


def verify_ws_token(websocket: WebSocket, db: Session) -> dict:
    token = websocket.query_params.get("token") or websocket.headers.get("x-max-token")
    client_host = websocket.client.host if websocket.client else None
    return verify_api_token(
        token=token,
        db=db,
        allow_local_bypass=True,
        client_host=client_host,
    )
