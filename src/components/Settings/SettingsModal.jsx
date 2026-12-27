"use client";

import Link from "next/link";
import { FiSettings, FiX } from "react-icons/fi";
import { useUI } from "@/context/UIContext";
import { useChat } from "@/context/ChatContext";

export default function SettingsModal({ open, onClose }) {
  const { theme, toggleTheme, backendUrl, backendStatus } = useUI();
  const { autoTTS, toggleAutoTTS } = useChat();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <FiSettings className="text-blue-400" /> Quick Settings
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10"
          >
            <FiX />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <span>Theme</span>
            <button
              type="button"
              onClick={toggleTheme}
              className="px-3 py-1 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold capitalize"
            >
              {theme} Mode
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span>Voice Auto-TTS</span>
            <button
              type="button"
              onClick={toggleAutoTTS}
              className="px-3 py-1 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold"
            >
              {autoTTS ? "Enabled" : "Muted"}
            </button>
          </div>
          <div className="text-xs text-slate-400">
            Backend: <span className="font-mono">{backendUrl}</span> ({backendStatus})
          </div>
        </div>

        <Link
          href="/settings"
          onClick={onClose}
          className="block w-full text-center rounded-xl bg-blue-600 hover:bg-blue-500 py-2 text-xs font-semibold text-white"
        >
          Open Full Settings & Memory Manager
        </Link>
      </div>
    </div>
  );
}
