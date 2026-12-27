from __future__ import annotations

import json
from typing import Any, Dict, List

from fastapi import WebSocket


class ConnectionManager:
    """Manages authenticated WebSocket connections for Web UI and Mobile Companion."""

    def __init__(self) -> None:
        self.connections: List[Dict[str, Any]] = []

    async def connect(self, websocket: WebSocket, client_type: str = "web", device_id: str | None = None) -> None:
        await websocket.accept()
        self.connections.append({
            "ws": websocket,
            "client_type": client_type,
            "device_id": device_id,
        })

    def disconnect(self, websocket: WebSocket) -> None:
        self.connections = [c for c in self.connections if c["ws"] is not websocket]

    async def broadcast(self, event_type: str, payload: Dict[str, Any], target_client_type: str | None = None) -> None:
        message = json.dumps({"event": event_type, "data": payload}, default=str)
        dead: List[WebSocket] = []
        for conn in list(self.connections):
            if target_client_type and conn["client_type"] != target_client_type:
                continue
            try:
                await conn["ws"].send_text(message)
            except Exception:
                dead.append(conn["ws"])
        for ws in dead:
            self.disconnect(ws)

    def active_summary(self) -> Dict[str, int]:
        web_count = sum(1 for c in self.connections if c["client_type"] == "web")
        mobile_count = sum(1 for c in self.connections if c["client_type"] == "mobile")
        return {"total": len(self.connections), "web": web_count, "mobile": mobile_count}


ws_manager = ConnectionManager()
