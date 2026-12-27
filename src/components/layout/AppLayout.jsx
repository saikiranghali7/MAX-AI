"use client";

import Navbar from "../Navbar/Navbar";
import Sidebar from "../Sidebar/Sidebar";
import AgentActivityPanel from "./AgentActivityPanel";
import { useUI } from "@/context/UIContext";

export default function AppLayout({ children }) {
  const { pendingApproval, resolveApproval, activityOpen } = useUI();

  return (
    <div
      className="flex h-screen flex-col overflow-hidden transition-colors"
      style={{ backgroundColor: "var(--background)", color: "var(--text)" }}
    >
      <Navbar />

      {/* Global High-Risk Approval Banner if Activity Panel is closed */}
      {pendingApproval && !activityOpen && (
        <div className="border-b border-amber-500/40 bg-amber-500/15 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-bold text-amber-300 mr-2">
              🛡️ Approval Required ({pendingApproval.risk_level}):
            </span>
            <span>
              {pendingApproval.title} (<code>{pendingApproval.tool_name}</code>)
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => resolveApproval(pendingApproval.task_id, true)}
              className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => resolveApproval(pendingApproval.task_id, false)}
              className="rounded-lg bg-zinc-700 px-3 py-1 font-semibold text-white hover:bg-zinc-600"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <Sidebar />

        <main className="flex min-w-0 flex-1 overflow-hidden">{children}</main>

        <AgentActivityPanel />
      </div>
    </div>
  );
}
