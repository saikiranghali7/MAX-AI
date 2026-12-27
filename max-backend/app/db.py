from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Generator, Optional

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Session, relationship, sessionmaker

from app.config import get_settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str = "") -> str:
    raw = uuid.uuid4().hex[:16]
    return f"{prefix}_{raw}" if prefix else raw


settings = get_settings()

engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False},
    pool_pre_ping=True,
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


class Conversation(Base):
    __tablename__ = "conversations"

    id = Column(String(64), primary_key=True, default=lambda: new_id("chat"))
    title = Column(String(255), nullable=False, default="New Chat")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    messages = relationship("Message", back_populates="conversation", cascade="all, delete-orphan")


class Message(Base):
    __tablename__ = "messages"

    id = Column(String(64), primary_key=True, default=lambda: new_id("msg"))
    conversation_id = Column(String(64), ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(32), nullable=False)  # user | assistant | system
    content = Column(Text, nullable=False)
    rag_active = Column(Boolean, default=False, nullable=False)
    task_id = Column(String(64), nullable=True, index=True)
    metadata_json = Column(Text, default="{}", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    conversation = relationship("Conversation", back_populates="messages")


class Task(Base):
    __tablename__ = "tasks"

    id = Column(String(64), primary_key=True, default=lambda: new_id("task"))
    conversation_id = Column(String(64), nullable=True, index=True)
    source = Column(String(32), default="web", nullable=False)  # web | mobile | voice | automation
    user_command = Column(Text, nullable=False)
    intent = Column(String(128), nullable=True)
    entities_json = Column(Text, default="{}", nullable=False)
    status = Column(String(32), default="pending", nullable=False, index=True)
    # pending | planning | running | awaiting_approval | completed | failed | cancelled
    plan_json = Column(Text, default="[]", nullable=False)
    current_step = Column(Integer, default=0, nullable=False)
    result_summary = Column(Text, nullable=True)
    error = Column(Text, nullable=True)
    risk_level = Column(String(16), default="LOW", nullable=False)
    requires_approval = Column(Boolean, default=False, nullable=False)
    approval_status = Column(String(32), default="none", nullable=False)  # none | pending | approved | rejected
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    duration_ms = Column(Integer, nullable=True)

    steps = relationship("TaskStep", back_populates="task", cascade="all, delete-orphan", order_by="TaskStep.step_index")


class TaskStep(Base):
    __tablename__ = "task_steps"

    id = Column(String(64), primary_key=True, default=lambda: new_id("step"))
    task_id = Column(String(64), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    step_index = Column(Integer, nullable=False)
    title = Column(String(255), nullable=False)
    tool_name = Column(String(128), nullable=False)
    args_json = Column(Text, default="{}", nullable=False)
    risk_level = Column(String(16), default="LOW", nullable=False)
    status = Column(String(32), default="pending", nullable=False)
    # pending | running | awaiting_approval | completed | failed | skipped | cancelled
    observation = Column(Text, nullable=True)
    result_json = Column(Text, default="{}", nullable=False)
    verified = Column(Boolean, default=False, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    error = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    task = relationship("Task", back_populates="steps")


class MemoryItem(Base):
    __tablename__ = "memories"

    id = Column(String(64), primary_key=True, default=lambda: new_id("mem"))
    category = Column(String(64), default="general", nullable=False)  # profile | preference | fact | project
    key = Column(String(128), nullable=False, index=True)
    content = Column(Text, nullable=False)
    source = Column(String(64), default="user", nullable=False)
    is_sensitive = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Preference(Base):
    __tablename__ = "preferences"

    key = Column(String(128), primary_key=True)
    value_json = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Device(Base):
    __tablename__ = "devices"

    id = Column(String(64), primary_key=True, default=lambda: new_id("dev"))
    name = Column(String(128), nullable=False)
    platform = Column(String(32), nullable=False)  # android | ios | windows | web
    device_type = Column(String(64), default="companion", nullable=False)
    ip_address = Column(String(64), nullable=True)
    token_hash = Column(String(128), nullable=False)
    status = Column(String(32), default="online", nullable=False)
    capabilities_json = Column(Text, default="[]", nullable=False)
    last_seen = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(64), primary_key=True, default=lambda: new_id("aud"))
    timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    actor = Column(String(64), default="system", nullable=False)
    device_id = Column(String(64), nullable=True)
    action = Column(String(128), nullable=False)
    tool_name = Column(String(128), nullable=True)
    risk_level = Column(String(16), default="LOW", nullable=False)
    status = Column(String(32), default="allowed", nullable=False)
    target = Column(Text, nullable=True)
    details_json = Column(Text, default="{}", nullable=False)


class Automation(Base):
    __tablename__ = "automations"

    id = Column(String(64), primary_key=True, default=lambda: new_id("auto"))
    name = Column(String(128), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(64), default="productivity", nullable=False)
    command_template = Column(Text, nullable=False)
    risk_level = Column(String(16), default="LOW", nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    last_run = Column(DateTime(timezone=True), nullable=True)
    run_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


DEFAULT_PREFERENCES: Dict[str, Any] = {
    "theme": "dark",
    "safety_policy": "ask_high",  # ask_high | ask_medium_and_high | read_only
    "model": "llama-3.3-70b-versatile",
    "voice": {
        "auto_tts": True,
        "continuous_mode": False,
        "voice_name": "en-US-AriaNeural",
        "rate": 1.05,
        "pitch": 1.0,
        "vad_sensitivity": 0.6,
        "wake_word": "max",
    },
    "profile": {
        "user_name": "Sai",
        "assistant_name": "MAX AI",
        "persona": "proactive",
        "timezone": "Asia/Kolkata",
    },
}

DEFAULT_AUTOMATIONS = [
    {
        "id": "auto_organize_downloads",
        "name": "Organize Downloads Folder",
        "description": "Scan your Downloads folder and preview/sort files into Documents, Images, Code, Archives, and Media.",
        "category": "files",
        "command_template": "Organize my Downloads folder cleanly by file type (preview first if needed, or move safely).",
        "risk_level": "MEDIUM",
    },
    {
        "id": "auto_find_duplicates",
        "name": "Duplicate File Scanner",
        "description": "Find duplicate files in Downloads or Documents using SHA-256 verification to reclaim disk space.",
        "category": "files",
        "command_template": "Find duplicate files in my Downloads folder and show how much space can be saved.",
        "risk_level": "LOW",
    },
    {
        "id": "auto_system_audit",
        "name": "Windows Health & Process Audit",
        "description": "Inspect CPU, RAM, disk usage, battery, active windows, and top resource-consuming processes.",
        "category": "system",
        "command_template": "Check my Windows system metrics, active windows, and top running processes.",
        "risk_level": "LOW",
    },
    {
        "id": "auto_desktop_screenshot",
        "name": "Capture & Inspect Screen",
        "description": "Take a desktop screenshot and summarize active window state.",
        "category": "desktop",
        "command_template": "Capture a screenshot of my desktop and list the currently open windows.",
        "risk_level": "LOW",
    },
    {
        "id": "auto_web_briefing",
        "name": "Tech & AI News Briefing",
        "description": "Search the web for the latest AI engineering breakthroughs and summarize top headlines.",
        "category": "browser",
        "command_template": "Search the internet for the latest major AI engineering news today and summarize the top 5 findings.",
        "risk_level": "LOW",
    },
    {
        "id": "auto_git_status",
        "name": "Workspace Git Status Check",
        "description": "Inspect git status, current branch, and recent commits in the project repository.",
        "category": "developer",
        "command_template": "Check the git status and last 5 commits of the Assisstant project workspace.",
        "risk_level": "LOW",
    },
]


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        # Seed default preferences if absent
        for k, v in DEFAULT_PREFERENCES.items():
            existing = db.query(Preference).filter(Preference.key == k).first()
            if not existing:
                db.add(Preference(key=k, value_json=json.dumps(v)))

        # Seed default automations if empty
        if db.query(Automation).count() == 0:
            for item in DEFAULT_AUTOMATIONS:
                db.add(Automation(**item))
        db.commit()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
