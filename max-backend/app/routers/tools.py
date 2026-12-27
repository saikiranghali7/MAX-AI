from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.security.auth import require_auth
from app.security.policy import (
    classify_tool_risk,
    get_safety_policy,
    record_audit_log,
    requires_user_approval,
)
from app.tools.registry import TOOL_MAP, execute_tool, list_tool_catalog

router = APIRouter(prefix="/api/tools", tags=["tools"])


class ToolExecuteRequest(BaseModel):
    tool_name: str
    args: Dict[str, Any] = {}
    confirmed: bool = False


@router.get("")
def get_tools(auth: dict = Depends(require_auth)):
    return {"tools": list_tool_catalog()}


@router.post("/execute")
async def execute_tool_endpoint(
    payload: ToolExecuteRequest,
    db: Session = Depends(get_db),
    auth: dict = Depends(require_auth),
):
    if payload.tool_name not in TOOL_MAP:
        raise HTTPException(status_code=404, detail=f"Tool '{payload.tool_name}' not found.")

    risk = classify_tool_risk(payload.tool_name, payload.args)
    policy = get_safety_policy(db)
    if requires_user_approval(risk, policy) and not payload.confirmed:
        record_audit_log(
            db,
            actor=auth.get("actor", "user"),
            device_id=auth.get("device_id"),
            action="direct_tool_blocked",
            tool_name=payload.tool_name,
            risk_level=risk.value,
            status="confirmation_required",
            target=str(payload.args)[:300],
        )
        return {
            "success": False,
            "confirmation_required": True,
            "risk_level": risk.value,
            "message": f"Explicit confirmation required for {risk.value}-risk tool '{payload.tool_name}'.",
        }

    result = await execute_tool(payload.tool_name, payload.args)
    record_audit_log(
        db,
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
        action="direct_tool_execute",
        tool_name=payload.tool_name,
        risk_level=risk.value,
        status="succeeded" if result.get("success") else "failed",
        target=str(payload.args)[:300],
        details={"verification": result.get("verification"), "error": result.get("error")},
    )
    return {"risk_level": risk.value, **result}
