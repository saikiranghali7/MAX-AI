from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any, Dict, List, Optional

from app.agent.llm import call_llm, extract_json_object
from app.db import (
    Conversation,
    MemoryItem,
    Message,
    Preference,
    SessionLocal,
    Task,
    TaskStep,
    utcnow,
)
from app.security.policy import (
    classify_tool_risk,
    emergency_stop,
    get_safety_policy,
    record_audit_log,
    requires_user_approval,
)
from app.tools.registry import TOOL_MAP, execute_tool, format_tools_for_prompt
from app.ws.manager import ws_manager


class ActiveTaskHandle:
    def __init__(self, task_id: str) -> None:
        self.task_id = task_id
        self.cancelled = False
        self.approval_event = asyncio.Event()
        self.approved: Optional[bool] = None


class AgentCoordinator:
    """Orchestrates NLU -> Planning -> Tool Execution -> Verification -> Recovery -> Response."""

    def __init__(self) -> None:
        self._active_handles: Dict[str, ActiveTaskHandle] = {}

    def get_handle(self, task_id: str) -> Optional[ActiveTaskHandle]:
        return self._active_handles.get(task_id)

    def cancel_task(self, task_id: str) -> bool:
        handle = self._active_handles.get(task_id)
        if handle:
            handle.cancelled = True
            handle.approved = False
            handle.approval_event.set()
            return True
        with SessionLocal() as db:
            task = db.query(Task).filter(Task.id == task_id).first()
            if task and task.status in ("pending", "planning", "running", "awaiting_approval"):
                task.status = "cancelled"
                task.completed_at = utcnow()
                db.commit()
                return True
        return False

    def resolve_approval(self, task_id: str, approved: bool) -> bool:
        handle = self._active_handles.get(task_id)
        if handle:
            handle.approved = approved
            handle.approval_event.set()
            return True
        return False

    def cancel_all_active(self) -> int:
        count = 0
        for tid in list(self._active_handles.keys()):
            if self.cancel_task(tid):
                count += 1
        return count


coordinator = AgentCoordinator()


def _retrieve_rag_and_memories(query: str, conversation_id: Optional[str]) -> Dict[str, Any]:
    terms = [w for w in re.sub(r"[^a-z0-9\s]", "", query.lower()).split() if len(w) > 3]
    with SessionLocal() as db:
        memories = db.query(MemoryItem).filter(MemoryItem.is_sensitive == False).order_by(MemoryItem.updated_at.desc()).limit(15).all()  # noqa: E712
        mem_lines = [f"- [{m.category}] {m.key}: {m.content}" for m in memories]

        recent_msgs: List[Dict[str, str]] = []
        rag_snippets: List[str] = []
        if conversation_id:
            all_msgs = (
                db.query(Message)
                .filter(Message.conversation_id == conversation_id)
                .order_by(Message.created_at.asc())
                .all()
            )
            for m in all_msgs[-10:]:
                # Skip stale offline-error banners so an LLM doesn't parrot past key errors
                if m.role == "assistant" and "LLM Provider Unavailable" in (m.content or ""):
                    continue
                recent_msgs.append({"role": m.role, "content": m.content})
            if terms and len(all_msgs) > 4:
                for m in all_msgs[:-4]:
                    cl = m.content.lower()
                    if any(t in cl for t in terms):
                        rag_snippets.append(f"[{m.role}]: {m.content[:260]}")

        pref = db.query(Preference).filter(Preference.key == "model").first()
        active_model = None
        if pref:
            try:
                active_model = json.loads(pref.value_json)
            except Exception:
                pass

    return {
        "memories": mem_lines,
        "history": recent_msgs,
        "rag_snippets": rag_snippets[:6],
        "rag_active": bool(mem_lines or rag_snippets),
        "model": active_model,
    }


def _heuristic_plan(user_command: str) -> Dict[str, Any]:
    """Deterministic NLU & fallback planner when LLM is unavailable or for instant local recognition."""
    cmd = user_command.strip()
    low = cmd.lower()

    # Check explicit deterministic actions
    if any(k in low for k in ("screenshot", "capture screen", "take a screen")):
        return {
            "intent": "capture_screenshot",
            "entities": {},
            "needs_tools": True,
            "steps": [{"title": "Capture desktop screenshot", "tool_name": "capture_screenshot", "args": {}}],
        }
    if any(k in low for k in ("system metrics", "cpu", "ram", "system status", "system health", "battery")):
        return {
            "intent": "system_monitoring",
            "entities": {},
            "needs_tools": True,
            "steps": [
                {"title": "Read Windows system metrics", "tool_name": "get_system_metrics", "args": {}},
                {"title": "List open windows", "tool_name": "list_windows", "args": {}},
            ],
        }
    if "organize" in low and "download" in low:
        dry = "preview" in low or "dry" in low
        return {
            "intent": "organize_downloads",
            "entities": {"folder": "downloads", "dry_run": dry},
            "needs_tools": True,
            "steps": [{"title": "Organize Downloads folder", "tool_name": "organize_folder", "args": {"folder": "downloads", "dry_run": dry}}],
        }
    if "duplicate" in low:
        folder = "downloads" if "download" in low else ("documents" if "document" in low else "downloads")
        return {
            "intent": "find_duplicates",
            "entities": {"directory": folder},
            "needs_tools": True,
            "steps": [{"title": f"Scan {folder} for duplicates", "tool_name": "find_duplicates", "args": {"directory": folder}}],
        }
    if low.startswith(("open ", "launch ", "start ")):
        target = re.sub(r"^(open|launch|start)\s+", "", cmd, flags=re.IGNORECASE).strip()
        if "." in target and " " not in target:
            url = target if target.startswith("http") else f"https://{target}"
            return {
                "intent": "browser_open",
                "entities": {"url": url},
                "needs_tools": True,
                "steps": [{"title": f"Open website {url}", "tool_name": "browser_open", "args": {"url": url}}],
            }
        return {
            "intent": "open_application",
            "entities": {"app_name": target},
            "needs_tools": True,
            "steps": [{"title": f"Open application {target}", "tool_name": "open_app", "args": {"app_name": target}}],
        }
    if low.startswith(("search ", "google ", "look up ")):
        q = re.sub(r"^(search(\s+for)?|google|look\s+up)\s+", "", cmd, flags=re.IGNORECASE).strip()
        return {
            "intent": "web_search",
            "entities": {"query": q},
            "needs_tools": True,
            "steps": [{"title": f"Search the web for '{q}'", "tool_name": "web_search", "args": {"query": q}}],
        }
    if "git status" in low:
        return {
            "intent": "git_status",
            "entities": {},
            "needs_tools": True,
            "steps": [{"title": "Inspect Git status", "tool_name": "run_git", "args": {"subcommand": "status"}}],
        }
    if "list window" in low or "open window" in low:
        return {
            "intent": "list_windows",
            "entities": {},
            "needs_tools": True,
            "steps": [{"title": "List open desktop windows", "tool_name": "list_windows", "args": {}}],
        }
    if "remember " in low:
        fact = re.sub(r"^.*remember\s+(that\s+)?", "", cmd, flags=re.IGNORECASE).strip()
        key = "_".join(re.sub(r"[^a-z0-9\s]", "", fact.lower()).split()[:4]) or "user_note"
        return {
            "intent": "remember_fact",
            "entities": {"key": key, "content": fact},
            "needs_tools": True,
            "steps": [{"title": "Store persistent memory", "tool_name": "remember_fact", "args": {"key": key, "content": fact}}],
        }

    return {
        "intent": "conversational_qa",
        "entities": {},
        "needs_tools": False,
        "steps": [],
    }


async def _plan_command(user_command: str, context: Dict[str, Any]) -> Dict[str, Any]:
    """Use LLM NLU + Planner to extract intent, entities, and tool steps; fallback gracefully."""
    tools_desc = format_tools_for_prompt()
    memories_txt = "\n".join(context["memories"]) or "None"
    rag_txt = "\n".join(context["rag_snippets"]) or "None"

    planner_prompt = f"""You are MAX AI's Autonomous Task Planner.
Analyze the user's command, perform NLU (intent & entity extraction), and decide if tools are needed.

Available Tools:
{tools_desc}

Persistent User Memories:
{memories_txt}

Relevant Past Conversation Snippets:
{rag_txt}

Rules:
1. If the user is asking a general knowledge question, coding explanation, or casual conversation that does NOT require interacting with their computer, files, terminal, browser, or memory, set "needs_tools": false and "steps": [].
2. If the user wants you to DO something on their computer, files, apps, web/browser, terminal, git, or memory, set "needs_tools": true and create an ordered list of up to 6 concrete steps using ONLY the exact tool names and parameter names above.
3. Never invent file paths if you don't know them—add a `search_files` or `list_directory` step first.
4. For websites or online services (e.g. YouTube, Gmail, GitHub, Google), use `open_app` with the full `https://...` URL (or `browser_open` when the user wants to read/search/extract/interact with the webpage).
5. Return ONLY valid JSON matching this schema:
{{
  "intent": "short_snake_case_intent",
  "entities": {{"key": "value"}},
  "needs_tools": true,
  "steps": [
    {{"title": "Human readable step title", "tool_name": "exact_tool_name", "args": {{"param": "value"}}}}
  ]
}}"""

    msgs = [{"role": "system", "content": planner_prompt}]
    for h in context["history"][-4:]:
        msgs.append({"role": h["role"], "content": h["content"][:500]})
    msgs.append({"role": "user", "content": user_command})

    res = await call_llm(msgs, model=context.get("model"), temperature=0.1, max_tokens=1000, json_mode=True)
    if res.get("success"):
        parsed = extract_json_object(res["content"])
        if parsed and isinstance(parsed, dict) and "intent" in parsed:
            valid_steps = []
            for st in parsed.get("steps") or []:
                tname = st.get("tool_name")
                if tname in TOOL_MAP:
                    valid_steps.append({
                        "title": str(st.get("title") or tname),
                        "tool_name": tname,
                        "args": st.get("args") if isinstance(st.get("args"), dict) else {},
                    })
            return {
                "intent": str(parsed.get("intent") or "general"),
                "entities": parsed.get("entities") if isinstance(parsed.get("entities"), dict) else {},
                "needs_tools": bool(parsed.get("needs_tools")) and len(valid_steps) > 0,
                "steps": valid_steps,
                "planner": "llm",
            }

    fallback = _heuristic_plan(user_command)
    fallback["planner"] = "heuristic"
    return fallback


async def _synthesize_response(
    user_command: str,
    plan_info: Dict[str, Any],
    step_results: List[Dict[str, Any]],
    context: Dict[str, Any],
) -> str:
    memories_txt = "\n".join(context["memories"]) or "None"
    rag_txt = "\n".join(context["rag_snippets"]) or "None"

    if not step_results:
        # Pure conversational / Q&A mode
        sys_prompt = f"""You are MAX AI — an intelligent, helpful, concise, and proactive personal AI assistant.
You can execute real desktop, file, browser, and terminal tasks when asked, and answer technical or everyday questions accurately with clean Markdown formatting.

Persistent User Memories:
{memories_txt}

Relevant Past Conversation Snippets:
{rag_txt}"""
        msgs = [{"role": "system", "content": sys_prompt}]
        for h in context["history"][-8:]:
            msgs.append({"role": h["role"], "content": h["content"]})
        msgs.append({"role": "user", "content": user_command})
        res = await call_llm(msgs, model=context.get("model"), temperature=0.6, max_tokens=2048)
        if res.get("success"):
            return res["content"]

        low = user_command.strip().lower()
        is_greeting = any(
            re.match(rf"^(hi|hey|hello|yo|sup|whats\s*up|wta\s*up|good\s*(morning|afternoon|evening))\b", low)
            for _ in [0]
        )
        prefix = "Hey! I'm **MAX AI**. " if is_greeting else ""
        return (
            f"{prefix}⚠️ **LLM Provider Unavailable:** {res.get('error')}\n\n"
            "Local autonomous commands still work right now—try:\n"
            "- *\"Check my system status\"*\n"
            "- *\"Capture a screenshot\"*\n"
            "- *\"Open Notepad\"* or *\"List open windows\"*\n"
            "- *\"Find duplicate files in Downloads\"*\n"
            "- *\"Search for latest AI news\"*"
        )

    # Tool-grounded response synthesis (never pretend a failed step succeeded)
    observations_block = json.dumps(step_results, indent=2, default=str)[:9000]
    synth_prompt = f"""You are MAX AI reporting the real verified results of an autonomous task.

CRITICAL RULES:
- Base your response STRICTLY on the verified tool observations below.
- Do NOT claim an action succeeded if `success` is false or `status` is cancelled/rejected.
- Clearly state what succeeded, what was verified, any failures/errors with suggested recovery, and key extracted results (like file paths, search links, metrics, or script output).
- Format cleanly in Markdown.

User Command: {user_command}
Extracted Intent: {plan_info.get('intent')}

Executed Steps & Observations:
{observations_block}"""

    res = await call_llm(
        [{"role": "system", "content": synth_prompt}, {"role": "user", "content": "Summarize the completed task results for the user."}],
        model=context.get("model"),
        temperature=0.3,
        max_tokens=1600,
    )
    if res.get("success"):
        return res["content"]

    # Deterministic markdown summary fallback
    lines = [f"### Task Result (`{plan_info.get('intent')}`)\n"]
    for sr in step_results:
        icon = "✅" if sr.get("success") else "❌"
        lines.append(f"- {icon} **{sr.get('title')}** (`{sr.get('tool_name')}`): {sr.get('summary')}")
        if sr.get("verification") and sr.get("success"):
            lines.append(f"  - *Verification:* {sr['verification']}")
        if sr.get("error"):
            lines.append(f"  - *Error:* {sr['error']}")
    return "\n".join(lines)


async def run_agent_task(
    user_command: str,
    conversation_id: Optional[str] = None,
    source: str = "web",
    actor: str = "user",
    device_id: Optional[str] = None,
    existing_task_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute the full autonomous agent pipeline and return task + assistant response."""
    t_start = time.monotonic()

    if emergency_stop.is_stopped:
        return {
            "success": False,
            "error": f"Emergency stop is active ({emergency_stop.reason}). Reset emergency stop in System Monitoring or Dashboard to continue.",
            "reply": f"🛑 **Emergency Stop is active** ({emergency_stop.reason}). Please reset the Emergency Stop lock before running commands.",
            "task": None,
        }

    # Ensure conversation exists if provided or create one
    with SessionLocal() as db:
        conv = None
        if conversation_id:
            conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if conv is None:
            clean_title = " ".join(user_command.split())
            title = clean_title[:42] + ("..." if len(clean_title) > 42 else "")
            conv = Conversation(title=title or "New Chat")
            db.add(conv)
            db.commit()
            db.refresh(conv)
        conversation_id = conv.id

        # Save user message (unless resuming an existing task)
        if not existing_task_id:
            if conv.title == "New Chat":
                clean_title = " ".join(user_command.split())
                conv.title = clean_title[:42] + ("..." if len(clean_title) > 42 else "")
            db.add(Message(conversation_id=conversation_id, role="user", content=user_command))
            conv.updated_at = utcnow()
            db.commit()

        # Create Task record
        if existing_task_id:
            task = db.query(Task).filter(Task.id == existing_task_id).first()
            if not task:
                return {"success": False, "error": "Task not found."}
            task.status = "planning"
            task.error = None
            db.commit()
        else:
            task = Task(
                conversation_id=conversation_id,
                source=source,
                user_command=user_command,
                status="planning",
            )
            db.add(task)
            db.commit()
            db.refresh(task)

        task_id = task.id

    handle = ActiveTaskHandle(task_id)
    coordinator._active_handles[task_id] = handle

    try:
        await ws_manager.broadcast("task_created", {"task_id": task_id, "user_command": user_command, "source": source, "status": "planning"})

        # 1. Context & RAG + NLU + Planning
        context = _retrieve_rag_and_memories(user_command, conversation_id)
        plan_info = await _plan_command(user_command, context)

        await ws_manager.broadcast("nlu_parsed", {
            "task_id": task_id,
            "intent": plan_info.get("intent"),
            "entities": plan_info.get("entities"),
            "needs_tools": plan_info.get("needs_tools"),
        })

        steps_spec = plan_info.get("steps") or []
        highest_risk = "LOW"
        for st in steps_spec:
            r = classify_tool_risk(st["tool_name"], st.get("args", {})).value
            if r == "HIGH":
                highest_risk = "HIGH"
            elif r == "MEDIUM" and highest_risk == "LOW":
                highest_risk = "MEDIUM"

        with SessionLocal() as db:
            task = db.query(Task).filter(Task.id == task_id).first()
            if not task:
                return {"success": False, "error": "Task vanished."}
            task.intent = plan_info.get("intent")
            task.entities_json = json.dumps(plan_info.get("entities", {}))
            task.plan_json = json.dumps(steps_spec)
            task.risk_level = highest_risk
            task.status = "running" if steps_spec else "completed"
            db.commit()

            # Clear old steps on resume
            if existing_task_id:
                db.query(TaskStep).filter(TaskStep.task_id == task_id).delete()
                db.commit()

            for idx, st in enumerate(steps_spec):
                step_risk = classify_tool_risk(st["tool_name"], st.get("args", {})).value
                db.add(TaskStep(
                    task_id=task_id,
                    step_index=idx,
                    title=st["title"],
                    tool_name=st["tool_name"],
                    args_json=json.dumps(st.get("args", {})),
                    risk_level=step_risk,
                    status="pending",
                ))
            db.commit()

        await ws_manager.broadcast("plan_created", {
            "task_id": task_id,
            "intent": plan_info.get("intent"),
            "risk_level": highest_risk,
            "steps": steps_spec,
        })

        step_results: List[Dict[str, Any]] = []
        overall_failed = False

        # 2. Sequential Execution + Observation + Verification + Retry + Approval Gate
        for idx, st in enumerate(steps_spec):
            if handle.cancelled or emergency_stop.is_stopped:
                with SessionLocal() as db:
                    task = db.query(Task).filter(Task.id == task_id).first()
                    if task:
                        task.status = "cancelled"
                        task.completed_at = utcnow()
                        db.commit()
                await ws_manager.broadcast("task_cancelled", {"task_id": task_id})
                break

            tool_name = st["tool_name"]
            args = st.get("args", {})
            step_risk = classify_tool_risk(tool_name, args)

            with SessionLocal() as db:
                policy = get_safety_policy(db)
                need_approval = requires_user_approval(step_risk, policy)
                step_row = (
                    db.query(TaskStep)
                    .filter(TaskStep.task_id == task_id, TaskStep.step_index == idx)
                    .first()
                )
                task = db.query(Task).filter(Task.id == task_id).first()
                if task:
                    task.current_step = idx
                if step_row:
                    step_row.started_at = utcnow()
                    step_row.status = "awaiting_approval" if need_approval else "running"
                if need_approval and task:
                    task.status = "awaiting_approval"
                    task.requires_approval = True
                    task.approval_status = "pending"
                db.commit()

            # Approval Gate
            if need_approval:
                handle.approval_event.clear()
                handle.approved = None
                await ws_manager.broadcast("approval_required", {
                    "task_id": task_id,
                    "step_index": idx,
                    "title": st["title"],
                    "tool_name": tool_name,
                    "args": args,
                    "risk_level": step_risk.value,
                })
                try:
                    await asyncio.wait_for(handle.approval_event.wait(), timeout=120.0)
                except asyncio.TimeoutError:
                    handle.approved = False

                if not handle.approved or handle.cancelled:
                    reason = "Approval rejected or timed out." if not handle.cancelled else "Task cancelled."
                    with SessionLocal() as db:
                        step_row = db.query(TaskStep).filter(TaskStep.task_id == task_id, TaskStep.step_index == idx).first()
                        task = db.query(Task).filter(Task.id == task_id).first()
                        if step_row:
                            step_row.status = "cancelled"
                            step_row.error = reason
                            step_row.completed_at = utcnow()
                        if task:
                            task.approval_status = "rejected"
                            task.status = "cancelled"
                            task.error = reason
                            task.completed_at = utcnow()
                        record_audit_log(db, actor=actor, device_id=device_id, action="approval_rejected", tool_name=tool_name, risk_level=step_risk.value, status="blocked", target=json.dumps(args))
                        db.commit()
                    step_results.append({"step_index": idx, "title": st["title"], "tool_name": tool_name, "success": False, "summary": reason, "error": reason})
                    overall_failed = True
                    break

                with SessionLocal() as db:
                    task = db.query(Task).filter(Task.id == task_id).first()
                    step_row = db.query(TaskStep).filter(TaskStep.task_id == task_id, TaskStep.step_index == idx).first()
                    if task:
                        task.status = "running"
                        task.approval_status = "approved"
                    if step_row:
                        step_row.status = "running"
                    record_audit_log(db, actor=actor, device_id=device_id, action="approval_granted", tool_name=tool_name, risk_level=step_risk.value, status="allowed", target=json.dumps(args))
                    db.commit()

            await ws_manager.broadcast("step_started", {
                "task_id": task_id,
                "step_index": idx,
                "title": st["title"],
                "tool_name": tool_name,
                "risk_level": step_risk.value,
            })

            # Execute with retry for recoverable errors
            attempts = 0
            tool_out: Dict[str, Any] = {}
            while attempts < 2:
                attempts += 1
                tool_out = await execute_tool(tool_name, args)
                if tool_out.get("success") or not tool_out.get("recoverable"):
                    break
                await ws_manager.broadcast("step_retried", {
                    "task_id": task_id,
                    "step_index": idx,
                    "attempt": attempts + 1,
                    "reason": tool_out.get("error"),
                })
                await asyncio.sleep(0.8)

            step_ok = bool(tool_out.get("success"))
            with SessionLocal() as db:
                step_row = db.query(TaskStep).filter(TaskStep.task_id == task_id, TaskStep.step_index == idx).first()
                if step_row:
                    step_row.status = "completed" if step_ok else "failed"
                    step_row.observation = tool_out.get("summary")
                    step_row.result_json = json.dumps(tool_out.get("data"), default=str)[:30000]
                    step_row.verified = step_ok
                    step_row.attempts = attempts
                    step_row.error = tool_out.get("error")
                    step_row.completed_at = utcnow()
                record_audit_log(
                    db,
                    actor=actor,
                    device_id=device_id,
                    action=f"tool:{tool_name}",
                    tool_name=tool_name,
                    risk_level=step_risk.value,
                    status="succeeded" if step_ok else "failed",
                    target=str(args)[:300],
                    details={"verification": tool_out.get("verification"), "error": tool_out.get("error")},
                )
                db.commit()

            await ws_manager.broadcast("step_observation", {
                "task_id": task_id,
                "step_index": idx,
                "title": st["title"],
                "tool_name": tool_name,
                "success": step_ok,
                "summary": tool_out.get("summary"),
                "verification": tool_out.get("verification"),
                "data": tool_out.get("data"),
                "error": tool_out.get("error"),
            })

            step_results.append({
                "step_index": idx,
                "title": st["title"],
                "tool_name": tool_name,
                "risk_level": step_risk.value,
                "attempts": attempts,
                **tool_out,
            })

            if not step_ok:
                overall_failed = True

        # 3. Synthesize final user response
        reply = await _synthesize_response(user_command, plan_info, step_results, context)
        duration_ms = int((time.monotonic() - t_start) * 1000)

        final_status = "cancelled" if handle.cancelled else ("failed" if overall_failed and not any(s.get("success") for s in step_results) else "completed")
        with SessionLocal() as db:
            task = db.query(Task).filter(Task.id == task_id).first()
            if task:
                if task.status != "cancelled":
                    task.status = final_status
                task.result_summary = reply[:4000]
                task.duration_ms = duration_ms
                task.completed_at = utcnow()
                if overall_failed:
                    errs = [s.get("error") for s in step_results if s.get("error")]
                    task.error = "; ".join(errs)[:1000] if errs else None

            msg = Message(
                conversation_id=conversation_id,
                role="assistant",
                content=reply,
                rag_active=context["rag_active"],
                task_id=task_id,
                metadata_json=json.dumps({
                    "intent": plan_info.get("intent"),
                    "risk_level": highest_risk,
                    "duration_ms": duration_ms,
                    "steps": [
                        {
                            "title": s.get("title"),
                            "tool_name": s.get("tool_name"),
                            "success": s.get("success"),
                            "summary": s.get("summary"),
                            "verification": s.get("verification"),
                            "data": s.get("data"),
                            "error": s.get("error"),
                        }
                        for s in step_results
                    ],
                }, default=str),
            )
            db.add(msg)
            conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
            if conv:
                conv.updated_at = utcnow()
            db.commit()

            task_payload = serialize_task(db, task_id)

        await ws_manager.broadcast("task_completed" if final_status == "completed" else "task_failed", {
            "task_id": task_id,
            "status": final_status,
            "duration_ms": duration_ms,
            "reply": reply,
            "task": task_payload,
        })

        return {
            "success": True,
            "conversation_id": conversation_id,
            "reply": reply,
            "rag_active": context["rag_active"],
            "task": task_payload,
        }
    finally:
        coordinator._active_handles.pop(task_id, None)


def serialize_task(db, task_id: str) -> Optional[Dict[str, Any]]:
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        return None
    steps = db.query(TaskStep).filter(TaskStep.task_id == task_id).order_by(TaskStep.step_index.asc()).all()
    return {
        "id": task.id,
        "conversation_id": task.conversation_id,
        "source": task.source,
        "user_command": task.user_command,
        "intent": task.intent,
        "entities": json.loads(task.entities_json or "{}"),
        "status": task.status,
        "current_step": task.current_step,
        "result_summary": task.result_summary,
        "error": task.error,
        "risk_level": task.risk_level,
        "requires_approval": task.requires_approval,
        "approval_status": task.approval_status,
        "started_at": task.started_at.isoformat() if task.started_at else None,
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
        "duration_ms": task.duration_ms,
        "steps": [
            {
                "id": s.id,
                "step_index": s.step_index,
                "title": s.title,
                "tool_name": s.tool_name,
                "args": json.loads(s.args_json or "{}"),
                "risk_level": s.risk_level,
                "status": s.status,
                "observation": s.observation,
                "result": json.loads(s.result_json or "{}") if s.result_json else None,
                "verified": s.verified,
                "attempts": s.attempts,
                "error": s.error,
                "started_at": s.started_at.isoformat() if s.started_at else None,
                "completed_at": s.completed_at.isoformat() if s.completed_at else None,
            }
            for s in steps
        ],
    }
