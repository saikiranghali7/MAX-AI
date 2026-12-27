from __future__ import annotations

import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import DEFAULT_PREFERENCES, MemoryItem, Preference, get_db, utcnow
from app.security.auth import require_auth

router = APIRouter(prefix="/api", tags=["memory"])


class MemoryCreate(BaseModel):
    key: str
    content: str
    category: str = "general"
    is_sensitive: bool = False


class PreferenceUpdate(BaseModel):
    preferences: Dict[str, Any]


@router.get("/memory")
def list_memories(category: Optional[str] = None, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    q = db.query(MemoryItem)
    if category and category != "all":
        q = q.filter(MemoryItem.category == category)
    items = q.order_by(MemoryItem.updated_at.desc()).all()
    return {
        "memories": [
            {
                "id": m.id,
                "key": m.key,
                "category": m.category,
                "content": m.content,
                "source": m.source,
                "is_sensitive": m.is_sensitive,
                "created_at": m.created_at.isoformat(),
                "updated_at": m.updated_at.isoformat(),
            }
            for m in items
        ]
    }


@router.post("/memory")
def upsert_memory(payload: MemoryCreate, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    k = payload.key.strip()
    c = payload.content.strip()
    if not k or not c:
        raise HTTPException(status_code=400, detail="Key and content are required.")
    existing = db.query(MemoryItem).filter(MemoryItem.key == k).first()
    if existing:
        existing.content = c
        existing.category = payload.category
        existing.is_sensitive = payload.is_sensitive
        existing.updated_at = utcnow()
        item = existing
    else:
        item = MemoryItem(
            key=k,
            content=c,
            category=payload.category,
            is_sensitive=payload.is_sensitive,
            source=auth.get("actor", "user"),
        )
        db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "memory": {
            "id": item.id,
            "key": item.key,
            "category": item.category,
            "content": item.content,
            "updated_at": item.updated_at.isoformat(),
        }
    }


@router.delete("/memory/{memory_id}")
def delete_memory(memory_id: str, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    item = db.query(MemoryItem).filter((MemoryItem.id == memory_id) | (MemoryItem.key == memory_id)).first()
    if not item:
        raise HTTPException(status_code=404, detail="Memory item not found.")
    db.delete(item)
    db.commit()
    return {"deleted": True, "id": memory_id}


@router.get("/preferences")
def get_preferences(db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    prefs = dict(DEFAULT_PREFERENCES)
    for row in db.query(Preference).all():
        try:
            prefs[row.key] = json.loads(row.value_json)
        except Exception:
            pass
    return {"preferences": prefs}


@router.put("/preferences")
def update_preferences(payload: PreferenceUpdate, db: Session = Depends(get_db), auth: dict = Depends(require_auth)):
    for key, val in payload.preferences.items():
        row = db.query(Preference).filter(Preference.key == key).first()
        serialized = json.dumps(val)
        if row:
            row.value_json = serialized
            row.updated_at = utcnow()
        else:
            db.add(Preference(key=key, value_json=serialized))
    db.commit()
    return get_preferences(db=db, auth=auth)
