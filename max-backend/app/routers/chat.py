from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.engine import run_agent_task
from app.db import Conversation, Message, get_db, utcnow
from app.security.auth import require_auth

router = APIRouter(prefix="/api", tags=["chat"])


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None
    source: str = "web"
    history: Optional[List[Dict[str, Any]]] = None
    attachment_text: Optional[str] = None
    attachment_name: Optional[str] = None


class ConversationCreate(BaseModel):
    title: str = "New Chat"


class ConversationRename(BaseModel):
    title: str


@router.post("/chat")
async def chat_endpoint(payload: ChatRequest, auth: dict = Depends(require_auth)):
    text = (payload.message or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message is required.")

    full_command = text
    if payload.attachment_text:
        name = payload.attachment_name or "attached_file"
        full_command = f"{text}\n\n[Attached File: {name}]\n{payload.attachment_text[:8000]}"

    result = await run_agent_task(
        user_command=full_command,
        conversation_id=payload.conversation_id,
        source=payload.source,
        actor=auth.get("actor", "user"),
        device_id=auth.get("device_id"),
    )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error") or "Task failed")
    return result


@router.get("/conversations")
def list_conversations(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    convs = db.query(Conversation).order_by(Conversation.updated_at.desc()).all()
    out = []
    for c in convs:
        count = db.query(Message).filter(Message.conversation_id == c.id).count()
        out.append({
            "id": c.id,
            "title": c.title,
            "message_count": count,
            "created_at": c.created_at.isoformat(),
            "updated_at": c.updated_at.isoformat(),
        })
    return {"conversations": out}


@router.post("/conversations")
def create_conversation(payload: ConversationCreate, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    c = Conversation(title=(payload.title or "New Chat").strip() or "New Chat")
    db.add(c)
    db.commit()
    db.refresh(c)
    return {
        "id": c.id,
        "title": c.title,
        "messages": [],
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat(),
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    c = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    msgs = db.query(Message).filter(Message.conversation_id == c.id).order_by(Message.created_at.asc()).all()
    return {
        "id": c.id,
        "title": c.title,
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat(),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "rag_active": m.rag_active,
                "task_id": m.task_id,
                "metadata": json.loads(m.metadata_json or "{}"),
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
    }


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: str, payload: ConversationRename, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    c = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    clean = payload.title.strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Title cannot be empty.")
    c.title = clean
    c.updated_at = utcnow()
    db.commit()
    return {"id": c.id, "title": c.title}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    c = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    db.delete(c)
    db.commit()
    return {"deleted": True, "id": conversation_id}
