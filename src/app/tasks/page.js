"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  FiCheckCircle,
  FiChevronDown,
  FiChevronRight,
  FiClock,
  FiPlay,
  FiRefreshCw,
  FiSlash,
  FiXCircle,
} from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import Loader from "@/components/Common/Loader";
import { maxBackend } from "@/services/backend";

const FILTERS = ["all", "completed", "running", "awaiting_approval", "failed", "cancelled"];

export default function TasksPage() {
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  const loadTasks = useCallback(async (selectedFilter) => {
    try {
      const res = await maxBackend.listTasks(selectedFilter, 60);
      setTasks(res.tasks || []);
    } catch (err) {
      toast.error(err.message || "Could not load tasks (is backend running?)");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    maxBackend
      .listTasks(filter, 60)
      .then((res) => {
        if (active) setTasks(res.tasks || []);
      })
      .catch(() => {
        if (active) setTasks([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  const handleResume = async (taskId) => {
    try {
      toast.loading("Resuming task...", { id: "resume" });
      await maxBackend.resumeTask(taskId);
      toast.success("Task re-executed", { id: "resume" });
      loadTasks(filter);
    } catch (err) {
      toast.error(err.message || "Failed to resume", { id: "resume" });
    }
  };

  const handleCancel = async (taskId) => {
    try {
      await maxBackend.cancelTask(taskId);
      toast.success("Task cancelled");
      loadTasks(filter);
    } catch (err) {
      toast.error(err.message || "Could not cancel");
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Task History</h1>
              <p className="text-sm text-slate-400">
                Inspect autonomous execution plans, tool observations, verifications, and resume interrupted tasks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadTasks(filter)}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold hover:bg-white/10 transition"
            >
              <FiRefreshCw size={14} /> Refresh
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setFilter(f);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize border transition ${
                  filter === f
                    ? "bg-blue-600 text-white border-blue-500"
                    : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                }`}
              >
                {f.replace("_", " ")}
              </button>
            ))}
          </div>

          {loading ? (
            <Loader label="Loading task history..." />
          ) : tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm text-slate-400">
              No tasks found for this filter. Run a command from the Home Dashboard to see execution traces here.
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => {
                const expanded = expandedId === task.id;
                const isRunning = ["planning", "running", "awaiting_approval"].includes(
                  task.status
                );
                return (
                  <div
                    key={task.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expanded ? null : task.id)
                        }
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        {expanded ? <FiChevronDown /> : <FiChevronRight />}
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">
                            {task.user_command}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-400">
                            <span className="font-mono text-[11px]">
                              {task.intent || "general"}
                            </span>
                            <span>•</span>
                            <span>{task.source}</span>
                            <span>•</span>
                            <span>{task.steps?.length || 0} steps</span>
                            {task.duration_ms != null && (
                              <>
                                <span>•</span>
                                <span className="flex items-center gap-1">
                                  <FiClock size={11} />{" "}
                                  {(task.duration_ms / 1000).toFixed(1)}s
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                            task.status === "completed"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : task.status === "failed"
                              ? "bg-red-500/15 text-red-400"
                              : task.status === "cancelled"
                              ? "bg-zinc-600/30 text-zinc-300"
                              : "bg-blue-500/20 text-blue-300"
                          }`}
                        >
                          {task.status}
                        </span>

                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => handleCancel(task.id)}
                            className="flex items-center gap-1 rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                          >
                            <FiSlash size={12} /> Cancel
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleResume(task.id)}
                            className="flex items-center gap-1 rounded-xl bg-white/5 border border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
                          >
                            <FiPlay size={12} /> Re-run
                          </button>
                        )}
                      </div>
                    </div>

                    {expanded && (
                      <div className="border-t border-white/10 bg-black/20 p-4 space-y-3">
                        {task.error && (
                          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
                            Error: {task.error}
                          </div>
                        )}
                        {(task.steps || []).map((st, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-2 font-semibold">
                                {st.verified ? (
                                  <FiCheckCircle className="text-emerald-400" />
                                ) : (
                                  <FiXCircle className="text-red-400" />
                                )}
                                {idx + 1}. {st.title}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400">
                                {st.tool_name} ({st.risk_level})
                              </span>
                            </div>
                            {st.observation && (
                              <p className="text-slate-300">{st.observation}</p>
                            )}
                            {st.error && (
                              <p className="text-red-400">Error: {st.error}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
