from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.engine import run_agent_task
from app.db import Automation, get_db, utcnow
from app.security.auth import require_auth

router = APIRouter(prefix="/api/automations", tags=["automations"])


class AutomationCreate(BaseModel):
    name: str
    description: str
    category: str = "productivity"
    command_template: str
    risk_level: str = "LOW"


@router.get("")
def list_automations(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    rows = db.query(Automation).order_by(Automation.created_at.desc()).all()
    return {
        "automations": [
            {
                "id": a.id,
                "name": a.name,
                "description": a.description,
                "category": a.category,
                "command_template": a.command_template,
                "risk_level": a.risk_level,
                "enabled": a.enabled,
                "last_run": a.last_run.isoformat() if a.last_run else None,
                "run_count": a.run_count,
            }
            for a in rows
        ]
    }


@router.post("")
def create_automation(payload: AutomationCreate, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    if not payload.name.strip() or not payload.command_template.strip():
        raise HTTPException(status_code=400, detail="Name and command_template are required.")
    item = Automation(
        name=payload.name.strip(),
        description=payload.description.strip() or payload.command_template.strip(),
        category=payload.category.strip() or "productivity",
        command_template=payload.command_template.strip(),
        risk_level=payload.risk_level if payload.risk_level in ("LOW", "MEDIUM", "HIGH") else "LOW",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"automation": {"id": item.id, "name": item.name}}


@router.post("/{automation_id}/run")
async def run_automation(automation_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    item = db.query(Automation).filter(Automation.id == automation_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Automation not found.")
    item.last_run = utcnow()
    item.run_count += 1
    cmd = item.command_template
    db.commit()

    res = await run_agent_task(
        user_command=cmd,
        source="automation",
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
    )
    return res


@router.delete("/{automation_id}")
def delete_automation(automation_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    item = db.query(Automation).filter(Automation.id == automation_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Automation not found.")
    db.delete(item)
    db.commit()
    return {"deleted": True, "id": automation_id}
