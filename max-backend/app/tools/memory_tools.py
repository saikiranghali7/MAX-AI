from __future__ import annotations

from typing import Any, Dict, Optional

from app.db import MemoryItem, SessionLocal, utcnow


def remember_fact(key: str, content: str, category: str = "general", is_sensitive: bool = False) -> Dict[str, Any]:
    k = (key or "").strip()
    c = (content or "").strip()
    if not k or not c:
        return {
            "success": False,
            "data": None,
            "summary": "Both key and content are required.",
            "verification": "Memory not saved.",
            "error": "Both key and content are required.",
            "recoverable": False,
        }

    with SessionLocal() as db:
        existing = db.query(MemoryItem).filter(MemoryItem.key == k).first()
        if existing:
            existing.content = c
            existing.category = category
            existing.is_sensitive = is_sensitive
            existing.updated_at = utcnow()
            item = existing
        else:
            item = MemoryItem(key=k, content=c, category=category, is_sensitive=is_sensitive)
            db.add(item)
        db.commit()
        db.refresh(item)
        return {
            "success": True,
            "data": {"id": item.id, "key": item.key, "category": item.category, "content": item.content},
            "summary": f"Saved memory '{item.key}'.",
            "verification": f"Verified memory ID {item.id} persisted in SQLite.",
            "error": None,
            "recoverable": False,
        }


def recall_memories(query: Optional[str] = None, limit: int = 20) -> Dict[str, Any]:
    with SessionLocal() as db:
        q = db.query(MemoryItem).filter(MemoryItem.is_sensitive == False)  # noqa: E712
        items = q.order_by(MemoryItem.updated_at.desc()).all()
        if query:
            ql = query.strip().lower()
            items = [m for m in items if ql in m.key.lower() or ql in m.content.lower() or ql in m.category.lower()]
        items = items[:limit]
        data = [
            {
                "id": m.id,
                "key": m.key,
                "category": m.category,
                "content": m.content,
                "updated_at": m.updated_at.isoformat(),
            }
            for m in items
        ]
        return {
            "success": True,
            "data": {"count": len(data), "memories": data},
            "summary": f"Retrieved {len(data)} stored memory item(s).",
            "verification": "Verified SQLite memory query.",
            "error": None,
            "recoverable": False,
        }


def forget_memory(key_or_id: str) -> Dict[str, Any]:
    target = (key_or_id or "").strip()
    if not target:
        return {
            "success": False,
            "data": None,
            "summary": "Memory key or ID required.",
            "verification": "Nothing deleted.",
            "error": "Memory key or ID required.",
            "recoverable": False,
        }
    with SessionLocal() as db:
        item = (
            db.query(MemoryItem)
            .filter((MemoryItem.id == target) | (MemoryItem.key == target))
            .first()
        )
        if not item:
            return {
                "success": False,
                "data": None,
                "summary": f"No memory found matching '{target}'.",
                "verification": "Record not found.",
                "error": f"No memory found matching '{target}'.",
                "recoverable": False,
            }
        db.delete(item)
        db.commit()
        return {
            "success": True,
            "data": {"deleted": target},
            "summary": f"Deleted memory '{target}'.",
            "verification": "Verified deletion from SQLite.",
            "error": None,
            "recoverable": False,
        }
