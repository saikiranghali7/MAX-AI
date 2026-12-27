"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  FiActivity,
  FiAlertTriangle,
  FiCheckCircle,
  FiClock,
  FiCpu,
  FiShield,
  FiSlash,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import { useUI } from "@/context/UIContext";

const RISK_STYLES = {
  LOW: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  MEDIUM: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  HIGH: "bg-red-500/15 text-red-400 border-red-500/30",
};

export default function AgentActivityPanel() {
  const {
    activityOpen,
    setActivityOpen,
    activeTask,
    pendingApproval,
    resolveApproval,
    cancelTask,
  } = useUI();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const isRunning =
    activeTask &&
    ["planning", "running", "awaiting_approval"].includes(activeTask.status);

  useEffect(() => {
    if (!isRunning) return;
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, [isRunning]);

  if (!activityOpen) return null;

  const steps = activeTask?.steps || [];
  const completedCount = steps.filter((s) => s.status === "completed").length;
  const failedCount = steps.filter((s) => s.status === "failed").length;
  const activeTools = steps
    .filter((s) => s.status === "running" || s.status === "awaiting_approval")
    .map((s) => s.tool_name);

  const elapsedSec = activeTask?.duration_ms
    ? (activeTask.duration_ms / 1000).toFixed(1)
    : activeTask?.startedAtMs
    ? Math.max(0, (nowMs - activeTask.startedAtMs) / 1000).toFixed(1)
    : "0.0";

  return (
    <motion.aside
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: 340, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      className="h-full w-[340px] shrink-0 border-l flex flex-col overflow-hidden"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3.5 border-b"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <FiActivity className="text-blue-400" />
          <h2 className="text-sm font-bold">Agent Activity</h2>
        </div>
        <button
          type="button"
          onClick={() => setActivityOpen(false)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
        >
          <FiX size={15} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!activeTask ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
            <FiCpu className="mx-auto mb-2 text-2xl text-blue-400/70" />
            No active task yet. Send a command to see live NLU parsing, planning, tool execution, and verification!
          </div>
        ) : (
          <>
            {/* Current Task Card */}
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                    activeTask.status === "completed"
                      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                      : activeTask.status === "failed"
                      ? "bg-red-500/15 text-red-400 border-red-500/30"
                      : activeTask.status === "cancelled"
                      ? "bg-slate-500/20 text-slate-300 border-slate-500/30"
                      : "bg-blue-500/15 text-blue-400 border-blue-500/30 animate-pulse"
                  }`}
                >
                  {activeTask.status}
                </span>

                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    RISK_STYLES[activeTask.risk_level || "LOW"]
                  }`}
                >
                  {activeTask.risk_level || "LOW"} RISK
                </span>
              </div>

              <p className="text-xs font-semibold leading-snug">
                {activeTask.user_command}
              </p>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <FiClock size={12} /> {elapsedSec}s
                </span>
                {activeTask.intent && (
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono text-[10px]">
                    intent: {activeTask.intent}
                  </span>
                )}
              </div>

              {isRunning && (
                <button
                  type="button"
                  onClick={() => cancelTask(activeTask.id)}
                  className="w-full mt-1 flex items-center justify-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/30 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/25 transition"
                >
                  <FiSlash size={13} /> Cancel Task
                </button>
              )}
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
                <div className="text-base font-bold text-blue-400">
                  {steps.length}
                </div>
                <div className="text-[10px] text-slate-400">Planned</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
                <div className="text-base font-bold text-emerald-400">
                  {completedCount}
                </div>
                <div className="text-[10px] text-slate-400">Completed</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
                <div className="text-base font-bold text-red-400">
                  {failedCount}
                </div>
                <div className="text-[10px] text-slate-400">Failed</div>
              </div>
            </div>

            {activeTools.length > 0 && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-2.5 text-xs text-blue-300">
                Active tool: <span className="font-mono font-semibold">{activeTools.join(", ")}</span>
              </div>
            )}

            {/* Approval Prompt */}
            {pendingApproval && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                  <FiShield /> Approval Required ({pendingApproval.risk_level})
                </div>
                <p className="text-xs text-slate-200">{pendingApproval.title}</p>
                <pre className="text-[10px] bg-black/30 rounded-lg p-2 overflow-x-auto text-slate-300">
                  {JSON.stringify(
                    { tool: pendingApproval.tool_name, args: pendingApproval.args },
                    null,
                    2
                  )}
                </pre>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => resolveApproval(pendingApproval.task_id, true)}
                    className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 text-xs font-semibold text-white transition"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveApproval(pendingApproval.task_id, false)}
                    className="flex-1 rounded-xl bg-zinc-700 hover:bg-zinc-600 py-1.5 text-xs font-semibold text-white transition"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}

            {/* Steps Timeline */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Execution Steps
              </div>
              {steps.map((st, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {st.status === "completed" ? (
                        <FiCheckCircle className="shrink-0 text-emerald-400" size={14} />
                      ) : st.status === "failed" ? (
                        <FiXCircle className="shrink-0 text-red-400" size={14} />
                      ) : st.status === "awaiting_approval" ? (
                        <FiAlertTriangle className="shrink-0 text-amber-400" size={14} />
                      ) : (
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                            st.status === "running"
                              ? "bg-blue-400 animate-ping"
                              : "bg-slate-600"
                          }`}
                        />
                      )}
                      <span className="text-xs font-semibold truncate">
                        {st.title}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {st.tool_name}
                    </span>
                  </div>

                  {st.observation && (
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {st.observation}
                    </p>
                  )}
                  {st.verified && (
                    <p className="text-[10px] text-emerald-400">
                      ✓ Verified{st.verification ? `: ${st.verification}` : ""}
                    </p>
                  )}
                  {st.error && (
                    <p className="text-[10px] text-red-400">Error: {st.error}</p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </motion.aside>
  );
}
