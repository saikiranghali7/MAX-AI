from __future__ import annotations

import json
import re
import threading
from enum import Enum
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from sqlalchemy.orm import Session

from app.db import AuditLog, Preference, utcnow


class RiskLevel(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


TOOL_RISK_MAP: Dict[str, RiskLevel] = {
    # File operations
    "search_files": RiskLevel.LOW,
    "list_directory": RiskLevel.LOW,
    "read_document": RiskLevel.LOW,
    "find_duplicates": RiskLevel.LOW,
    "create_file": RiskLevel.MEDIUM,
    "create_folder": RiskLevel.MEDIUM,
    "rename_file": RiskLevel.MEDIUM,
    "move_file": RiskLevel.MEDIUM,
    "copy_file": RiskLevel.MEDIUM,
    "organize_folder": RiskLevel.MEDIUM,
    "delete_file": RiskLevel.HIGH,
    # Desktop & system
    "open_app": RiskLevel.LOW,
    "list_windows": RiskLevel.LOW,
    "switch_window": RiskLevel.LOW,
    "capture_screenshot": RiskLevel.LOW,
    "read_screen_content": RiskLevel.LOW,
    "get_system_metrics": RiskLevel.LOW,
    "get_app_status": RiskLevel.LOW,
    "keyboard_action": RiskLevel.MEDIUM,
    "mouse_action": RiskLevel.MEDIUM,
    "kill_process": RiskLevel.HIGH,
    # Terminal & dev
    "run_python_script": RiskLevel.MEDIUM,
    "run_git": RiskLevel.MEDIUM,
    "run_npm": RiskLevel.HIGH,
    "run_terminal": RiskLevel.HIGH,
    # Browser automation
    "web_search": RiskLevel.LOW,
    "browser_open": RiskLevel.LOW,
    "browser_extract": RiskLevel.LOW,
    "browser_summarize": RiskLevel.LOW,
    "browser_tabs": RiskLevel.LOW,
    "browser_click": RiskLevel.MEDIUM,
    "browser_fill": RiskLevel.MEDIUM,
    "browser_download": RiskLevel.MEDIUM,
    "browser_upload": RiskLevel.HIGH,
    # Memory & mobile
    "remember_fact": RiskLevel.LOW,
    "recall_memories": RiskLevel.LOW,
    "forget_memory": RiskLevel.MEDIUM,
    "mobile_command": RiskLevel.MEDIUM,
}

# Critical Windows directories that must never be deleted/overwritten automatically
PROTECTED_PATH_PREFIXES = (
    "c:\\windows",
    "c:\\program files",
    "c:\\program files (x86)",
    "c:\\programdata",
    "c:\\system volume information",
    "c:\\$recycle.bin",
)

DANGEROUS_COMMAND_PATTERNS = [
    r"\bformat\s+[a-z]:",
    r"\bdel\s+/[sqf]+\s+c:\\",
    r"\brm\s+-rf\s+(/|c:\\|\*)",
    r"\bshutdown\b",
    r"\brestart-computer\b",
    r"\breg\s+delete\b",
    r"\bbcdedit\b",
    r"\bdiskpart\b",
    r"\bcipher\s+/w",
    r"invoke-expression\s*\(",
    r"\biex\s+",
]


class EmergencyStopState:
    """Thread-safe emergency stop flag."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stopped = False
        self._reason: Optional[str] = None

    def trigger(self, reason: str = "User triggered emergency stop") -> None:
        with self._lock:
            self._stopped = True
            self._reason = reason

    def reset(self) -> None:
        with self._lock:
            self._stopped = False
            self._reason = None

    @property
    def is_stopped(self) -> bool:
        with self._lock:
            return self._stopped

    @property
    def reason(self) -> Optional[str]:
        with self._lock:
            return self._reason


emergency_stop = EmergencyStopState()


def get_safety_policy(db: Session) -> str:
    pref = db.query(Preference).filter(Preference.key == "safety_policy").first()
    if pref:
        try:
            val = json.loads(pref.value_json)
            if val in ("ask_high", "ask_medium_and_high", "read_only"):
                return val
        except Exception:
            pass
    return "ask_high"


def classify_tool_risk(tool_name: str, args: Dict[str, Any]) -> RiskLevel:
    base = TOOL_RISK_MAP.get(tool_name, RiskLevel.HIGH)

    # Dynamic escalations
    if tool_name == "run_git":
        sub = str(args.get("subcommand", "")).lower().strip()
        if sub in ("status", "log", "diff", "branch", "show"):
            return RiskLevel.LOW
        if sub in ("push", "reset", "clean", "checkout", "rebase"):
            return RiskLevel.HIGH

    if tool_name == "organize_folder" and args.get("dry_run", False):
        return RiskLevel.LOW

    if tool_name == "browser_fill" and args.get("is_sensitive", False):
        return RiskLevel.HIGH

    if tool_name == "browser_click":
        text_hint = str(args.get("selector", "") + " " + args.get("text", "")).lower()
        if any(k in text_hint for k in ("pay", "checkout", "purchase", "delete", "transfer", "confirm order", "submit payment")):
            return RiskLevel.HIGH

    if tool_name == "run_terminal":
        cmd = str(args.get("command", "")).lower().strip()
        read_only_prefixes = ("dir", "ls", "pwd", "echo", "whoami", "hostname", "python --version", "node --version", "git status", "get-date")
        if any(cmd.startswith(p) for p in read_only_prefixes) and ";" not in cmd and "|" not in cmd and ">" not in cmd:
            return RiskLevel.LOW

    return base


def validate_tool_args(tool_name: str, args: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    if emergency_stop.is_stopped:
        return False, f"Emergency stop is active ({emergency_stop.reason}). Reset emergency stop before running tasks."

    # Check path safety for file tools
    for key in ("path", "source", "destination", "folder", "target_path"):
        val = args.get(key)
        if val and isinstance(val, str):
            norm = str(Path(val).expanduser().resolve()).lower()
            if tool_name in ("delete_file", "move_file", "rename_file", "organize_folder"):
                if any(norm == p or norm.startswith(p + "\\") for p in PROTECTED_PATH_PREFIXES):
                    return False, f"Blocked protected system path operation: {val}"
                if len(norm) <= 3 and norm.endswith("\\"):  # e.g. C:\
                    return False, f"Blocked root drive operation: {val}"

    # Check terminal command safety
    if tool_name == "run_terminal":
        cmd = str(args.get("command", ""))
        for pattern in DANGEROUS_COMMAND_PATTERNS:
            if re.search(pattern, cmd, re.IGNORECASE):
                return False, f"Blocked catastrophic terminal command matching safety pattern: {pattern}"

    return True, None


def requires_user_approval(risk: RiskLevel, policy: str) -> bool:
    if policy == "read_only":
        return risk in (RiskLevel.MEDIUM, RiskLevel.HIGH)
    if policy == "ask_medium_and_high":
        return risk in (RiskLevel.MEDIUM, RiskLevel.HIGH)
    # default ask_high
    return risk == RiskLevel.HIGH


def record_audit_log(
    db: Session,
    actor: str,
    action: str,
    tool_name: Optional[str] = None,
    risk_level: str = "LOW",
    status: str = "allowed",
    target: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    device_id: Optional[str] = None,
) -> AuditLog:
    entry = AuditLog(
        timestamp=utcnow(),
        actor=actor,
        device_id=device_id,
        action=action,
        tool_name=tool_name,
        risk_level=risk_level,
        status=status,
        target=target,
        details_json=json.dumps(details or {}, default=str),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
