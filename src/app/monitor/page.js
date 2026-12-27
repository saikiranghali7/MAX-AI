"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  FiActivity,
  FiCamera,
  FiExternalLink,
  FiRefreshCw,
  FiShield,
  FiShieldOff,
} from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import Loader from "@/components/Common/Loader";
import { useUI } from "@/context/UIContext";
import { getBackendUrl, maxBackend } from "@/services/backend";

export default function MonitorPage() {
  const { emergencyStop, triggerEmergencyStop } = useUI();
  const [metrics, setMetrics] = useState(null);
  const [windows, setWindows] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [screenshotUrl, setScreenshotUrl] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    try {
      const [mRes, wRes, aRes] = await Promise.all([
        maxBackend.metrics(),
        maxBackend.windows(),
        maxBackend.auditLogs(40),
      ]);
      if (mRes.success) setMetrics(mRes.data);
      if (wRes.success) setWindows(wRes.data.windows || []);
      setAuditLogs(aRes.logs || []);
    } catch (err) {
      toast.error(err.message || "Failed to load system monitor");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      maxBackend.metrics(),
      maxBackend.windows(),
      maxBackend.auditLogs(40),
    ])
      .then(([mRes, wRes, aRes]) => {
        if (!active) return;
        if (mRes.success) setMetrics(mRes.data);
        if (wRes.success) setWindows(wRes.data.windows || []);
        setAuditLogs(aRes.logs || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const captureScreen = async () => {
    try {
      const res = await maxBackend.executeTool("capture_screenshot", {});
      if (res.success && res.data?.url) {
        setScreenshotUrl(`${getBackendUrl()}${res.data.url}?t=${Date.now()}`);
        toast.success("Desktop screenshot captured");
      } else {
        toast.error(res.error || "Screenshot failed");
      }
    } catch (err) {
      toast.error(err.message || "Screenshot failed");
    }
  };

  const focusWindow = async (title) => {
    try {
      const res = await maxBackend.executeTool("switch_window", {
        title_query: title,
      });
      if (res.success) {
        toast.success(`Focused "${title}"`);
        loadAll();
      } else {
        toast.error(res.error || "Could not focus window");
      }
    } catch (err) {
      toast.error(err.message || "Window switch failed");
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">System Monitoring & Security</h1>
              <p className="text-sm text-slate-400">
                Real-time Windows telemetry, open window switcher, live screen capture, and security audit logs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={captureScreen}
                className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <FiCamera size={14} /> Capture Screen
              </button>
              <button
                type="button"
                onClick={triggerEmergencyStop}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-white ${
                  emergencyStop
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-red-600 hover:bg-red-500"
                }`}
              >
                {emergencyStop ? <FiShieldOff size={14} /> : <FiShield size={14} />}
                {emergencyStop ? "Reset Emergency Stop" : "Emergency Stop"}
              </button>
              <button
                type="button"
                onClick={loadAll}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold hover:bg-white/10"
              >
                <FiRefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          {loading ? (
            <Loader label="Reading Windows telemetry..." />
          ) : (
            <>
              {/* Metrics Cards */}
              {metrics && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="text-xs text-slate-400">CPU Usage</div>
                    <div className="text-2xl font-extrabold text-blue-400 mt-1">
                      {metrics.cpu_percent}%
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {metrics.cpu_cores} logical cores
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="text-xs text-slate-400">Memory (RAM)</div>
                    <div className="text-2xl font-extrabold text-indigo-400 mt-1">
                      {metrics.memory_percent}%
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {metrics.memory_used_gb} / {metrics.memory_total_gb} GB
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="text-xs text-slate-400">System Disk</div>
                    <div className="text-2xl font-extrabold text-cyan-400 mt-1">
                      {metrics.disk_percent}%
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {metrics.disk_free_gb} GB free of {metrics.disk_total_gb} GB
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="text-xs text-slate-400">Power / Battery</div>
                    <div className="text-2xl font-extrabold text-emerald-400 mt-1">
                      {metrics.battery ? `${metrics.battery.percent}%` : "AC Power"}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {metrics.battery
                        ? metrics.battery.power_plugged
                          ? "Plugged in"
                          : "On battery"
                        : "Desktop workstation"}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Screenshot Preview */}
              {screenshotUrl && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-300">
                    📸 Latest Desktop Screenshot
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={screenshotUrl}
                    alt="Desktop Screenshot"
                    className="w-full max-h-96 object-contain rounded-xl border border-white/10 bg-black/40"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Open Windows */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <FiActivity className="text-blue-400" /> Open Windows ({windows.length})
                  </h2>
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {windows.map((w, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium">{w.title}</span>
                        <button
                          type="button"
                          onClick={() => focusWindow(w.title)}
                          className="shrink-0 flex items-center gap-1 rounded-lg bg-white/10 hover:bg-blue-600 px-2.5 py-1 text-[11px] transition"
                        >
                          <FiExternalLink size={11} /> Focus
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Top Processes */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <h2 className="text-sm font-bold">Top Memory Processes</h2>
                  <div className="max-h-72 overflow-y-auto space-y-1.5 text-xs">
                    {(metrics?.top_processes || []).map((p) => (
                      <div
                        key={p.pid}
                        className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2"
                      >
                        <span className="font-medium truncate">
                          {p.name}{" "}
                          <span className="text-slate-500 font-mono">({p.pid})</span>
                        </span>
                        <span className="text-cyan-400 font-semibold">
                          {(p.memory_percent || 0).toFixed(1)}% RAM
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Security Audit Log */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <h2 className="text-sm font-bold">Security Audit Log</h2>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">No audit events recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-2 pr-3">Actor</th>
                          <th className="py-2 pr-3">Action</th>
                          <th className="py-2 pr-3">Risk</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2">Target</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2 pr-3 font-mono text-[11px]">{log.actor}</td>
                            <td className="py-2 pr-3 font-semibold">{log.action}</td>
                            <td className="py-2 pr-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  log.risk_level === "HIGH"
                                    ? "bg-red-500/20 text-red-300"
                                    : log.risk_level === "MEDIUM"
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-emerald-500/20 text-emerald-300"
                                }`}
                              >
                                {log.risk_level}
                              </span>
                            </td>
                            <td className="py-2 pr-3">{log.status}</td>
                            <td className="py-2 truncate max-w-xs text-slate-400">
                              {log.target || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
