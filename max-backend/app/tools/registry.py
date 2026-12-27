from __future__ import annotations

import asyncio
import inspect
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

from app.security.policy import RiskLevel, classify_tool_risk, validate_tool_args
from app.tools import browser_tools, desktop_tools, file_tools, memory_tools, terminal_tools


@dataclass
class ToolSpec:
    name: str
    category: str
    description: str
    parameters: Dict[str, str]
    fn: Callable[..., Any]


TOOLS: List[ToolSpec] = [
    # File management
    ToolSpec(
        name="list_directory",
        category="files",
        description="List files and folders inside a directory (supports shortcuts like 'downloads', 'documents', 'desktop', '~').",
        parameters={"path": "Directory path or shortcut (default 'downloads')", "limit": "Max entries (default 100)"},
        fn=file_tools.list_directory,
    ),
    ToolSpec(
        name="search_files",
        category="files",
        description="Search files recursively by filename query and/or file extension.",
        parameters={"query": "Filename substring", "directory": "Root folder (default '~')", "extension": "Optional extension like '.pdf' or '.py'", "max_results": "Max results (default 40)"},
        fn=file_tools.search_files,
    ),
    ToolSpec(
        name="read_document",
        category="files",
        description="Read text from .txt, .md, .py, .js, .json, .csv, .docx, or .pdf files.",
        parameters={"path": "File path", "max_chars": "Max chars to read (default 12000)"},
        fn=file_tools.read_document,
    ),
    ToolSpec(
        name="create_file",
        category="files",
        description="Create or overwrite a text/code file.",
        parameters={"path": "File path", "content": "File contents", "overwrite": "Boolean (default false)"},
        fn=file_tools.create_file,
    ),
    ToolSpec(
        name="create_folder",
        category="files",
        description="Create a folder (including parent folders).",
        parameters={"path": "Directory path"},
        fn=file_tools.create_folder,
    ),
    ToolSpec(
        name="rename_file",
        category="files",
        description="Rename a file or folder.",
        parameters={"source": "Existing path", "new_name": "New filename"},
        fn=file_tools.rename_file,
    ),
    ToolSpec(
        name="move_file",
        category="files",
        description="Move a file or folder to a destination path.",
        parameters={"source": "Source path", "destination": "Destination path"},
        fn=file_tools.move_file,
    ),
    ToolSpec(
        name="copy_file",
        category="files",
        description="Copy a file or folder to a destination path.",
        parameters={"source": "Source path", "destination": "Destination path"},
        fn=file_tools.copy_file,
    ),
    ToolSpec(
        name="delete_file",
        category="files",
        description="Delete a file or folder (uses Recycle Bin by default; HIGH risk).",
        parameters={"path": "Target path", "permanent": "Boolean (default false)"},
        fn=file_tools.delete_file,
    ),
    ToolSpec(
        name="organize_folder",
        category="files",
        description="Organize a folder (e.g. 'downloads') into Images, Documents, Videos, Audio, Archives, Code, Installers subfolders.",
        parameters={"folder": "Folder path or shortcut (default 'downloads')", "dry_run": "Boolean preview mode (default false)"},
        fn=file_tools.organize_folder,
    ),
    ToolSpec(
        name="find_duplicates",
        category="files",
        description="Find duplicate files inside a directory using SHA-256 checksums.",
        parameters={"directory": "Directory path (default 'downloads')", "min_size_bytes": "Minimum file size (default 1)"},
        fn=file_tools.find_duplicates,
    ),
    # Desktop & OS
    ToolSpec(
        name="open_app",
        category="desktop",
        description="Open a Windows application (e.g. notepad, calculator, chrome, edge, vscode, explorer, powershell, settings, or exe path).",
        parameters={"app_name": "Application name or executable", "args": "Optional CLI argument"},
        fn=desktop_tools.open_app,
    ),
    ToolSpec(
        name="list_windows",
        category="desktop",
        description="List currently open Windows application windows with positions and active status.",
        parameters={},
        fn=desktop_tools.list_windows,
    ),
    ToolSpec(
        name="switch_window",
        category="desktop",
        description="Focus/restore an open window whose title matches a query.",
        parameters={"title_query": "Substring of window title"},
        fn=desktop_tools.switch_window,
    ),
    ToolSpec(
        name="capture_screenshot",
        category="desktop",
        description="Capture a screenshot of the current Windows desktop.",
        parameters={"filename": "Optional output PNG filename"},
        fn=desktop_tools.capture_screenshot,
    ),
    ToolSpec(
        name="read_screen_content",
        category="desktop",
        description="Read active window title, visible UI control text, and capture a desktop screenshot.",
        parameters={},
        fn=desktop_tools.read_screen_content,
    ),
    ToolSpec(
        name="keyboard_action",
        category="desktop",
        description="Type text or press a keyboard hotkey (e.g. ['ctrl', 's']).",
        parameters={"text": "Optional text to type", "hotkey": "Optional list of keys e.g. ['ctrl', 'c']"},
        fn=desktop_tools.keyboard_action,
    ),
    ToolSpec(
        name="mouse_action",
        category="desktop",
        description="Perform mouse click, move, right_click, or scroll.",
        parameters={"action": "click | move | right_click | scroll", "x": "Optional x coord", "y": "Optional y coord", "clicks": "Click/scroll amount"},
        fn=desktop_tools.mouse_action,
    ),
    ToolSpec(
        name="get_system_metrics",
        category="desktop",
        description="Get live CPU, RAM, Disk, Battery, and top running processes.",
        parameters={},
        fn=desktop_tools.get_system_metrics,
    ),
    ToolSpec(
        name="get_app_status",
        category="desktop",
        description="Check if a specific application/process is running and its memory usage.",
        parameters={"name_query": "Process name substring e.g. 'chrome' or 'python'"},
        fn=desktop_tools.get_app_status,
    ),
    ToolSpec(
        name="kill_process",
        category="desktop",
        description="Terminate a running process by PID (HIGH risk).",
        parameters={"pid": "Numeric process ID"},
        fn=desktop_tools.kill_process,
    ),
    # Terminal & dev
    ToolSpec(
        name="run_python_script",
        category="terminal",
        description="Write and execute a Python script (or run an existing script_path) and capture stdout/stderr.",
        parameters={"code": "Python source code to run", "script_path": "Optional existing .py path", "cwd": "Optional working directory"},
        fn=terminal_tools.run_python_script,
    ),
    ToolSpec(
        name="run_terminal",
        category="terminal",
        description="Execute a PowerShell terminal command and capture output/errors (HIGH risk for mutating commands).",
        parameters={"command": "PowerShell command string", "cwd": "Optional working directory", "timeout": "Seconds (default 45)"},
        fn=terminal_tools.run_terminal,
    ),
    ToolSpec(
        name="run_git",
        category="terminal",
        description="Run a Git command (status, log, diff, branch, add, commit, etc.).",
        parameters={"subcommand": "Git subcommand", "args": "Optional list of extra args", "cwd": "Optional repo path"},
        fn=terminal_tools.run_git,
    ),
    ToolSpec(
        name="run_npm",
        category="terminal",
        description="Run an npm command (e.g. 'run lint', 'run build', 'test') in a Node project.",
        parameters={"script_or_args": "npm subcommand/args", "cwd": "Optional project directory"},
        fn=terminal_tools.run_npm,
    ),
    # Browser automation
    ToolSpec(
        name="web_search",
        category="browser",
        description="Search the internet and return structured titles, URLs, and snippets.",
        parameters={"query": "Search query", "max_results": "Max results (default 6)"},
        fn=browser_tools.web_search,
    ),
    ToolSpec(
        name="browser_open",
        category="browser",
        description="Open a website URL, extract readable page text & links, and take a screenshot.",
        parameters={"url": "Website URL", "tab_id": "Optional tab id", "take_screenshot": "Boolean (default true)"},
        fn=browser_tools.browser_open,
    ),
    ToolSpec(
        name="browser_click",
        category="browser",
        description="Click a button or link in the active browser tab via CSS selector or visible text.",
        parameters={"selector": "Optional CSS selector", "text": "Optional visible button/link text", "tab_id": "Optional tab id"},
        fn=browser_tools.browser_click,
    ),
    ToolSpec(
        name="browser_fill",
        category="browser",
        description="Fill a form input field in the active browser tab.",
        parameters={"selector": "CSS selector", "value": "Input text", "press_enter": "Boolean (default false)", "tab_id": "Optional tab id"},
        fn=browser_tools.browser_fill,
    ),
    ToolSpec(
        name="browser_download",
        category="browser",
        description="Download a file from a direct URL into MAX downloads folder.",
        parameters={"url": "File URL", "filename": "Optional filename"},
        fn=browser_tools.browser_download,
    ),
    ToolSpec(
        name="browser_upload",
        category="browser",
        description="Upload a local file to a web file input element (HIGH risk).",
        parameters={"selector": "CSS selector for input[type=file]", "file_path": "Local file path", "tab_id": "Optional tab id"},
        fn=browser_tools.browser_upload,
    ),
    ToolSpec(
        name="browser_tabs",
        category="browser",
        description="List, open new, switch, or close browser tabs.",
        parameters={"action": "list | new | switch | close", "tab_id": "Optional tab id", "url": "Optional URL for new tab"},
        fn=browser_tools.browser_manager.manage_tabs,
    ),
    # Memory
    ToolSpec(
        name="remember_fact",
        category="memory",
        description="Store a persistent non-sensitive user preference or fact in MAX long-term memory.",
        parameters={"key": "Short unique memory key", "content": "Fact or preference text", "category": "general | profile | preference | project"},
        fn=memory_tools.remember_fact,
    ),
    ToolSpec(
        name="recall_memories",
        category="memory",
        description="Retrieve stored persistent user facts/preferences from long-term memory.",
        parameters={"query": "Optional search keyword", "limit": "Max items (default 20)"},
        fn=memory_tools.recall_memories,
    ),
    ToolSpec(
        name="forget_memory",
        category="memory",
        description="Delete a stored memory item by key or ID.",
        parameters={"key_or_id": "Memory key or ID"},
        fn=memory_tools.forget_memory,
    ),
]

TOOL_MAP: Dict[str, ToolSpec] = {t.name: t for t in TOOLS}


def list_tool_catalog() -> List[Dict[str, Any]]:
    catalog = []
    for t in TOOLS:
        risk = classify_tool_risk(t.name, {})
        catalog.append({
            "name": t.name,
            "category": t.category,
            "description": t.description,
            "parameters": t.parameters,
            "base_risk": risk.value,
        })
    return catalog


def format_tools_for_prompt() -> str:
    lines = []
    for t in TOOLS:
        params = ", ".join(f"{k}: {v}" for k, v in t.parameters.items()) or "none"
        lines.append(f"- {t.name} ({t.category}): {t.description} | args: {{{params}}}")
    return "\n".join(lines)


async def execute_tool(tool_name: str, args: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    spec = TOOL_MAP.get(tool_name)
    if not spec:
        return {
            "success": False,
            "data": None,
            "summary": f"Unknown tool: {tool_name}",
            "verification": "Tool lookup failed.",
            "error": f"Unknown tool '{tool_name}'",
            "recoverable": False,
        }

    clean_args = dict(args or {})
    valid, reason = validate_tool_args(tool_name, clean_args)
    if not valid:
        return {
            "success": False,
            "data": None,
            "summary": reason or "Blocked by safety policy.",
            "verification": "Pre-execution security validation blocked this action.",
            "error": reason,
            "recoverable": False,
        }

    # Filter args to only parameters accepted by the underlying function
    sig = inspect.signature(spec.fn)
    accepted = {k: v for k, v in clean_args.items() if k in sig.parameters}

    try:
        if asyncio.iscoroutinefunction(spec.fn):
            result = await spec.fn(**accepted)
        else:
            result = await asyncio.to_thread(spec.fn, **accepted)
        return result
    except TypeError as exc:
        return {
            "success": False,
            "data": None,
            "summary": f"Invalid arguments for {tool_name}: {exc}",
            "verification": "Argument binding failed.",
            "error": str(exc),
            "recoverable": True,
        }
    except Exception as exc:
        return {
            "success": False,
            "data": None,
            "summary": f"Tool {tool_name} raised unexpected error: {exc}",
            "verification": "Execution threw unhandled exception.",
            "error": str(exc),
            "recoverable": True,
        }
