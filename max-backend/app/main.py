from __future__ import annotations

import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.agent.engine import run_agent_task
from app.config import get_settings
from app.db import Device, SessionLocal, init_db, utcnow
from app.routers import automations, chat, devices, files, memory, system, tasks, tools, voice
from app.security.auth import verify_ws_token
from app.tools.browser_tools import browser_manager
from app.ws.manager import ws_manager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield
    await browser_manager.close()


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router)
app.include_router(tasks.router)
app.include_router(tools.router)
app.include_router(devices.router)
app.include_router(memory.router)
app.include_router(automations.router)
app.include_router(system.router)
app.include_router(voice.router)
app.include_router(files.router)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    client_type = websocket.query_params.get("client", "web")
    with SessionLocal() as db:
        try:
            auth_info = verify_ws_token(websocket, db)
        except Exception:
            await websocket.close(code=4001)
            return

    device_id = auth_info.get("device_id")
    await ws_manager.connect(websocket, client_type=client_type, device_id=device_id)
    await websocket.send_text(
        json.dumps({"event": "connected", "data": {"actor": auth_info.get("actor"), "client_type": client_type}})
    )

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            msg_type = msg.get("type")
            if msg_type == "ping":
                if device_id:
                    with SessionLocal() as db:
                        dev = db.query(Device).filter(Device.id == device_id).first()
                        if dev:
                            dev.status = "online"
                            dev.last_seen = utcnow()
                            db.commit()
                await websocket.send_text(json.dumps({"event": "pong", "data": {}}))
            elif msg_type == "command" and msg.get("command"):
                await run_agent_task(
                    user_command=str(msg["command"]),
                    conversation_id=msg.get("conversation_id"),
                    source=client_type,
                    actor=auth_info.get("actor", client_type),
                    device_id=device_id,
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
        if device_id:
            with SessionLocal() as db:
                dev = db.query(Device).filter(Device.id == device_id).first()
                if dev:
                    dev.status = "offline"
                    db.commit()
    except Exception:
        ws_manager.disconnect(websocket)
