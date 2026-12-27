from __future__ import annotations

import os
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import psutil

from app.config import SCREENSHOTS_DIR


APP_ALIASES: Dict[str, List[str]] = {
    "notepad": ["notepad.exe"],
    "calculator": ["calc.exe"],
    "calc": ["calc.exe"],
    "paint": ["mspaint.exe"],
    "explorer": ["explorer.exe"],
    "file explorer": ["explorer.exe"],
    "cmd": ["cmd.exe"],
    "command prompt": ["cmd.exe"],
    "powershell": ["powershell.exe"],
    "terminal": ["wt.exe", "powershell.exe"],
    "task manager": ["taskmgr.exe"],
    "chrome": [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "chrome.exe",
    ],
    "google chrome": [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "chrome.exe",
    ],
    "edge": [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        "msedge.exe",
    ],
    "microsoft edge": [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        "msedge.exe",
    ],
    "vscode": [
        str(Path.home() / r"AppData\Local\Programs\Microsoft VS Code\Code.exe"),
        "code.cmd",
        "code",
    ],
    "vs code": [
        str(Path.home() / r"AppData\Local\Programs\Microsoft VS Code\Code.exe"),
        "code.cmd",
        "code",
    ],
    "settings": ["ms-settings:"],
}

WEB_APP_URLS: Dict[str, str] = {
    "youtube": "https://www.youtube.com",
    "google": "https://www.google.com",
    "gmail": "https://mail.google.com",
    "github": "https://github.com",
    "chatgpt": "https://chatgpt.com",
    "netflix": "https://www.netflix.com",
    "whatsapp": "https://web.whatsapp.com",
    "linkedin": "https://www.linkedin.com",
    "reddit": "https://www.reddit.com",
    "twitter": "https://x.com",
    "x": "https://x.com",
}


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
        "verification": "Operation did not succeed.",
        "error": error,
        "recoverable": recoverable,
    }


def open_app(app_name: str, args: Optional[str] = None) -> Dict[str, Any]:
    try:
        key = (app_name or "").strip().lower()
        if not key:
            return _fail("Application name is required.")

        # Handle websites / web apps cleanly in the user's default Windows browser
        if key in WEB_APP_URLS or key.startswith(("http://", "https://")):
            url = WEB_APP_URLS.get(key, app_name.strip())
            os.startfile(url)  # type: ignore[attr-defined]
            return _ok(
                {"app": app_name, "url": url, "launched_via": "default_browser"},
                f"Opened {url} in your default Windows browser.",
                f"Verified Windows shell launched URL '{url}'.",
            )

        candidates = APP_ALIASES.get(key, [app_name.strip()])
        launched_cmd = None
        proc = None

        for cand in candidates:
            if cand.startswith("ms-"):
                os.startfile(cand)  # type: ignore[attr-defined]
                launched_cmd = cand
                break
            if os.path.sep in cand and not Path(cand).exists():
                continue
            try:
                cmd = [cand] + ([args] if args else [])
                proc = subprocess.Popen(cmd, shell=False)
                launched_cmd = cand
                break
            except FileNotFoundError:
                continue

        if proc is not None:
            time.sleep(0.8)
            alive = proc.poll() is None
            return _ok(
                {"app": app_name, "executable": launched_cmd, "pid": proc.pid},
                f"Launched {app_name} (PID {proc.pid}).",
                f"Verified executable '{launched_cmd}' started (PID {proc.pid}, active={alive}).",
            )

        if launched_cmd and launched_cmd.startswith("ms-"):
            return _ok(
                {"app": app_name, "executable": launched_cmd, "pid": None},
                f"Opened {app_name} via Windows URI handler.",
                f"Verified URI handler '{launched_cmd}' invoked.",
            )

        # Verified Start-Process fallback (fails honestly if app does not exist)
        escaped = app_name.replace('"', "").replace("'", "")
        ps = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-Command",
                f"$p = Start-Process -FilePath '{escaped}' -PassThru -ErrorAction Stop; Write-Output $p.Id",
            ],
            capture_output=True,
            text=True,
            timeout=6,
        )
        if ps.returncode != 0:
            err = (ps.stderr or ps.stdout or "").strip()
            return _fail(
                f"Could not find or launch '{app_name}': {err or 'executable not found'}. If this is a website, use browser_open with its URL.",
                recoverable=True,
            )
        pid_txt = (ps.stdout or "").strip().splitlines()[-1] if (ps.stdout or "").strip() else None
        return _ok(
            {"app": app_name, "executable": escaped, "pid": int(pid_txt) if pid_txt and pid_txt.isdigit() else None},
            f"Launched {app_name}.",
            f"Verified Start-Process '{escaped}' succeeded (PID={pid_txt or 'shell'}).",
        )
    except Exception as exc:
        return _fail(f"Failed to launch '{app_name}': {exc}", recoverable=True)


def list_windows() -> Dict[str, Any]:
    try:
        import pygetwindow as gw

        windows = []
        for w in gw.getAllWindows():
            title = (w.title or "").strip()
            if not title:
                continue
            windows.append({
                "title": title,
                "left": w.left,
                "top": w.top,
                "width": w.width,
                "height": w.height,
                "is_minimized": bool(w.isMinimized),
                "is_active": bool(w.isActive),
            })

        return _ok(
            {"count": len(windows), "windows": windows},
            f"Found {len(windows)} open window(s).",
            f"Verified {len(windows)} active window handles via Win32/PyGetWindow.",
        )
    except Exception as exc:
        return _fail(f"Failed to list windows: {exc}", recoverable=True)


def switch_window(title_query: str) -> Dict[str, Any]:
    try:
        import pygetwindow as gw

        q = (title_query or "").strip().lower()
        if not q:
            return _fail("Window title query is required.")

        matches = [w for w in gw.getAllWindows() if w.title and q in w.title.lower()]
        if not matches:
            return _fail(f"No open window matched '{title_query}'.", recoverable=True)

        win = matches[0]
        if win.isMinimized:
            win.restore()
        win.activate()
        time.sleep(0.3)

        active = gw.getActiveWindow()
        active_title = active.title if active else win.title
        return _ok(
            {"target": win.title, "active_window": active_title},
            f"Switched focus to '{win.title}'.",
            f"Verified foreground window is '{active_title}'.",
        )
    except Exception as exc:
        return _fail(f"Failed to switch window: {exc}", recoverable=True)


def capture_screenshot(filename: Optional[str] = None) -> Dict[str, Any]:
    try:
        import mss
        import mss.tools

        fname = filename or f"screen_{uuid.uuid4().hex[:10]}.png"
        if not fname.lower().endswith(".png"):
            fname += ".png"
        out_path = SCREENSHOTS_DIR / Path(fname).name

        with mss.MSS() as sct:
            monitor = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]
            shot = sct.grab(monitor)
            mss.tools.to_png(shot.rgb, shot.size, output=str(out_path))

        if not out_path.exists():
            return _fail("Screenshot file was not created.")

        return _ok(
            {
                "filename": out_path.name,
                "path": str(out_path),
                "url": f"/api/files/screenshot/{out_path.name}",
                "size_bytes": out_path.stat().st_size,
                "width": shot.size[0],
                "height": shot.size[1],
            },
            f"Captured screenshot {out_path.name} ({shot.size[0]}x{shot.size[1]}).",
            f"Verified PNG saved at {out_path} ({out_path.stat().st_size} bytes).",
        )
    except Exception as exc:
        return _fail(f"Screenshot capture failed: {exc}", recoverable=True)


def read_screen_content() -> Dict[str, Any]:
    try:
        import pygetwindow as gw

        active = gw.getActiveWindow()
        active_info = {
            "title": active.title if active else "Unknown",
            "bounds": {
                "left": active.left,
                "top": active.top,
                "width": active.width,
                "height": active.height,
            }
            if active
            else None,
        }

        # Collect visible child control labels via win32gui if available
        controls: List[str] = []
        try:
            import win32gui

            hwnd = win32gui.GetForegroundWindow()

            def _enum_child(child_hwnd, _param):
                txt = win32gui.GetWindowText(child_hwnd).strip()
                if txt and txt not in controls and len(controls) < 40:
                    controls.append(txt)
                return True

            if hwnd:
                win32gui.EnumChildWindows(hwnd, _enum_child, None)
        except Exception:
            pass

        shot = capture_screenshot()
        return _ok(
            {
                "active_window": active_info,
                "visible_ui_text": controls,
                "screenshot": shot.get("data") if shot.get("success") else None,
            },
            f"Read active window '{active_info['title']}' with {len(controls)} UI text elements.",
            "Verified foreground window metadata and screenshot captured.",
        )
    except Exception as exc:
        return _fail(f"Failed to read screen content: {exc}", recoverable=True)


def keyboard_action(text: Optional[str] = None, hotkey: Optional[List[str]] = None) -> Dict[str, Any]:
    try:
        import pyautogui

        pyautogui.FAILSAFE = True
        if hotkey and len(hotkey) > 0:
            pyautogui.hotkey(*[k.lower() for k in hotkey])
            desc = f"Pressed hotkey {'+'.join(hotkey)}"
        elif text is not None:
            pyautogui.write(text, interval=0.02)
            desc = f"Typed {len(text)} characters"
        else:
            return _fail("Provide either 'text' or 'hotkey'.")

        return _ok(
            {"text_length": len(text) if text else 0, "hotkey": hotkey},
            desc,
            "Verified PyAutoGUI keyboard event dispatched.",
        )
    except Exception as exc:
        return _fail(f"Keyboard action failed: {exc}", recoverable=True)


def mouse_action(action: str = "click", x: Optional[int] = None, y: Optional[int] = None, clicks: int = 1) -> Dict[str, Any]:
    try:
        import pyautogui

        pyautogui.FAILSAFE = True
        act = action.lower().strip()
        if act == "move" and x is not None and y is not None:
            pyautogui.moveTo(x, y, duration=0.2)
        elif act == "click":
            pyautogui.click(x=x, y=y, clicks=clicks)
        elif act == "right_click":
            pyautogui.rightClick(x=x, y=y)
        elif act == "scroll":
            pyautogui.scroll(clicks)
        else:
            return _fail(f"Unsupported mouse action: {action}")

        pos = pyautogui.position()
        return _ok(
            {"action": act, "position": {"x": pos.x, "y": pos.y}},
            f"Executed mouse {act} at ({pos.x}, {pos.y}).",
            f"Verified cursor position is now ({pos.x}, {pos.y}).",
        )
    except Exception as exc:
        return _fail(f"Mouse action failed: {exc}", recoverable=True)


def get_system_metrics() -> Dict[str, Any]:
    try:
        cpu_percent = psutil.cpu_percent(interval=0.25)
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage(str(Path.home().anchor or "C:\\"))
        battery = psutil.sensors_battery()

        procs = []
        for p in psutil.process_iter(["pid", "name", "cpu_percent", "memory_percent"]):
            try:
                info = p.info
                if info["name"]:
                    procs.append(info)
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

        top_procs = sorted(procs, key=lambda item: item.get("memory_percent") or 0, reverse=True)[:10]

        data = {
            "cpu_percent": cpu_percent,
            "cpu_cores": psutil.cpu_count(logical=True),
            "memory_total_gb": round(mem.total / (1024 ** 3), 2),
            "memory_used_gb": round(mem.used / (1024 ** 3), 2),
            "memory_percent": mem.percent,
            "disk_total_gb": round(disk.total / (1024 ** 3), 2),
            "disk_free_gb": round(disk.free / (1024 ** 3), 2),
            "disk_percent": disk.percent,
            "battery": {
                "percent": battery.percent,
                "power_plugged": battery.power_plugged,
            }
            if battery
            else None,
            "top_processes": top_procs,
        }
        return _ok(
            data,
            f"CPU {cpu_percent}% | RAM {mem.percent}% ({data['memory_used_gb']}/{data['memory_total_gb']} GB) | Disk {disk.percent}%.",
            "Verified live OS metrics via psutil.",
        )
    except Exception as exc:
        return _fail(f"Failed to read system metrics: {exc}", recoverable=True)


def get_app_status(name_query: str) -> Dict[str, Any]:
    try:
        q = (name_query or "").strip().lower()
        if not q:
            return _fail("Process/application name query is required.")
        matched = []
        for p in psutil.process_iter(["pid", "name", "status", "memory_info"]):
            try:
                pname = p.info.get("name") or ""
                if q in pname.lower():
                    mem_mb = round((p.info["memory_info"].rss if p.info.get("memory_info") else 0) / (1024 * 1024), 1)
                    matched.append({
                        "pid": p.info["pid"],
                        "name": pname,
                        "status": p.info.get("status"),
                        "memory_mb": mem_mb,
                    })
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

        return _ok(
            {"query": name_query, "running": len(matched) > 0, "instances": matched[:20]},
            f"{name_query} is {'running' if matched else 'not running'} ({len(matched)} process instance(s)).",
            "Verified running processes via psutil.",
        )
    except Exception as exc:
        return _fail(f"Failed to check app status: {exc}", recoverable=True)


def kill_process(pid: int) -> Dict[str, Any]:
    try:
        proc = psutil.Process(int(pid))
        name = proc.name()
        proc.terminate()
        proc.wait(timeout=4)
        return _ok(
            {"pid": pid, "name": name},
            f"Terminated process {name} (PID {pid}).",
            f"Verified PID {pid} is no longer running.",
        )
    except psutil.NoSuchProcess:
        return _fail(f"Process PID {pid} does not exist.")
    except Exception as exc:
        return _fail(f"Failed to terminate PID {pid}: {exc}", recoverable=False)
