from __future__ import annotations

import asyncio
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.engine import coordinator, run_agent_task, serialize_task
from app.db import Task, get_db
from app.security.auth import require_auth

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class ApprovalDecision(BaseModel):
    approved: bool


@router.get("")
def list_tasks(status: Optional[str] = None, limit: int = 50, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    q = db.query(Task)
    if status and status != "all":
        q = q.filter(Task.status == status)
    rows = q.order_by(Task.started_at.desc()).limit(limit).all()
    return {"tasks": [serialize_task(db, t.id) for t in rows]}


@router.get("/{task_id}")
def get_task(task_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    data = serialize_task(db, task_id)
    if not data:
        raise HTTPException(status_code=404, detail="Task not found.")
    return {"task": data}


@router.post("/{task_id}/approve")
def approve_task(task_id: str, payload: ApprovalDecision, auth: dict = Depends(require_auth)):
    ok = coordinator.resolve_approval(task_id, payload.approved)
    if not ok:
        raise HTTPException(status_code=404, detail="No active awaiting-approval task found.")
    return {"success": True, "task_id": task_id, "approved": payload.approved}


@router.post("/{task_id}/cancel")
def cancel_task(task_id: str, auth: dict = Depends(require_auth)):
    ok = coordinator.cancel_task(task_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Task is not running or cannot be cancelled.")
    return {"success": True, "task_id": task_id, "status": "cancelled"}


@router.post("/{task_id}/resume")
async def resume_task(task_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    t = db.query(Task).filter(Task.id == task_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Task not found.")
    if t.status in ("running", "planning", "awaiting_approval"):
        raise HTTPException(status_code=400, detail="Task is already active.")
    res = await run_agent_task(
        user_command=t.user_command,
        conversation_id=t.conversation_id,
        source=t.source,
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
        existing_task_id=t.id,
    )
    return res
