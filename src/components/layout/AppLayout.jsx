"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Navbar from "../Navbar/Navbar";
import Sidebar from "../Sidebar/Sidebar";
import AgentActivityPanel from "./AgentActivityPanel";
import { useUI } from "@/context/UIContext";

export default function AppLayout({ children }) {
  const {
    sidebarOpen,
    setSidebarOpen,
    pendingApproval,
    resolveApproval,
    activityOpen,
  } = useUI();
  const pathname = usePathname();

  // Keep the desktop sidebar open, but start with it closed on phones.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setSidebarOpen(false);
    }
  }, [setSidebarOpen]);

  // Close the mobile drawer after navigating to another page.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setSidebarOpen(false);
    }
  }, [pathname, setSidebarOpen]);

  return (
    <div
      className="flex h-dvh min-h-0 flex-col overflow-hidden transition-colors"
      style={{ backgroundColor: "var(--background)", color: "var(--text)" }}
    >
      <Navbar />

      {pendingApproval && !activityOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs sm:px-6">
          <div className="min-w-0">
            <span className="mr-2 font-bold text-amber-300">
              🛡️ Approval Required ({pendingApproval.risk_level}):
            </span>
            <span>
              {pendingApproval.title} (<code>{pendingApproval.tool_name}</code>)
            </span>
          </div>
          <div className="flex shrink-0 gap-2">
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

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setSidebarOpen(false)}
            className="mobile-sidebar-backdrop"
          />
        )}
        <Sidebar />
        <main className="relative z-0 flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {children}
        </main>
        <AgentActivityPanel />
      </div>
    </div>
  );
}
