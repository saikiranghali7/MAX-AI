from __future__ import annotations

import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import REPO_ROOT, SCRIPTS_DIR
from app.security.policy import emergency_stop


def _ok(data: Any, summary: str, verification: str) -> Dict[str, Any]:
    return {
        "success": True,
        "data": data,
        "summary": summary,
        "verification": verification,
        "error": None,
        "recoverable": False,
    }


def _fail(error: str, recoverable: bool = False, data: Any = None) -> Dict[str, Any]:
    return {
        "success": False,
        "data": data,
        "summary": error,
        "verification": "Command execution did not succeed.",
        "error": error,
        "recoverable": recoverable,
    }


def _run_subprocess(cmd: List[str], cwd: Optional[str] = None, timeout: int = 45) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active; command execution aborted.")

    work_dir = Path(cwd).expanduser().resolve() if cwd else REPO_ROOT
    if not work_dir.exists():
        return _fail(f"Working directory does not exist: {work_dir}")

    try:
        proc = subprocess.run(
            cmd,
            cwd=str(work_dir),
            capture_output=True,
            text=True,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
        )
        stdout = (proc.stdout or "")[-12000:]
        stderr = (proc.stderr or "")[-6000:]
        payload = {
            "command": " ".join(cmd),
            "cwd": str(work_dir),
            "exit_code": proc.returncode,
            "stdout": stdout,
            "stderr": stderr,
        }
        if proc.returncode != 0:
            err_msg = stderr.strip() or stdout.strip() or f"Process exited with code {proc.returncode}"
            return _fail(
                f"Command failed (exit {proc.returncode}): {err_msg[:500]}",
                recoverable=False,
                data=payload,
            )

        return _ok(
            payload,
            f"Command succeeded (exit 0) in {work_dir}.",
            f"Verified exit code 0; captured {len(stdout)} chars stdout.",
        )
    except subprocess.TimeoutExpired:
        return _fail(f"Command timed out after {timeout}s.", recoverable=True)
    except Exception as exc:
        return _fail(f"Subprocess execution error: {exc}", recoverable=False)


def run_terminal(command: str, cwd: Optional[str] = None, timeout: int = 45) -> Dict[str, Any]:
    if not command or not command.strip():
        return _fail("Terminal command cannot be empty.")
    return _run_subprocess(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
        cwd=cwd,
        timeout=timeout,
    )


def run_python_script(
    code: Optional[str] = None,
    script_path: Optional[str] = None,
    cwd: Optional[str] = None,
    timeout: int = 45,
) -> Dict[str, Any]:
    if script_path:
        target = Path(script_path).expanduser().resolve()
        if not target.exists():
            return _fail(f"Python script not found: {target}")
    elif code:
        target = SCRIPTS_DIR / f"max_script_{uuid.uuid4().hex[:8]}.py"
        target.write_text(code, encoding="utf-8")
    else:
        return _fail("Provide either 'code' or 'script_path'.")

    res = _run_subprocess([sys.executable, str(target)], cwd=cwd, timeout=timeout)
    if isinstance(res.get("data"), dict):
        res["data"]["script_path"] = str(target)
    return res


def run_git(subcommand: str = "status", args: Optional[List[str]] = None, cwd: Optional[str] = None) -> Dict[str, Any]:
    sub = (subcommand or "status").strip()
    allowed_subs = {"status", "log", "diff", "branch", "show", "add", "commit", "pull", "fetch", "checkout", "stash"}
    if sub not in allowed_subs:
        return _fail(f"Unsupported git subcommand '{sub}'. Allowed: {sorted(allowed_subs)}")

    cmd = ["git", sub]
    if sub == "log" and not args:
        cmd.extend(["-n", "5", "--oneline"])
    elif args:
        cmd.extend([str(a) for a in args])

    return _run_subprocess(cmd, cwd=cwd or str(REPO_ROOT), timeout=30)


def run_npm(script_or_args: str = "run lint", cwd: Optional[str] = None, timeout: int = 90) -> Dict[str, Any]:
    parts = [p for p in (script_or_args or "").strip().split() if p]
    if not parts:
        return _fail("npm arguments are required.")
    npm_exe = "npm.cmd" if sys.platform == "win32" else "npm"
    default_cwd = str(REPO_ROOT / "max-ai")
    return _run_subprocess([npm_exe, *parts], cwd=cwd or default_cwd, timeout=timeout)
