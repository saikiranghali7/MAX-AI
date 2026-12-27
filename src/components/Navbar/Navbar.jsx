"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiActivity,
  FiMenu,
  FiMoon,
  FiSettings,
  FiShield,
  FiShieldOff,
  FiSun,
  FiUser,
  FiVolume2,
  FiVolumeX,
  FiWifi,
  FiWifiOff,
} from "react-icons/fi";
import { useUI } from "@/context/UIContext";
import { useChat } from "@/context/ChatContext";

const PAGE_LABELS = {
  "/": "Dashboard & AI Chat",
  "/tasks": "Task History",
  "/automations": "Automation Center",
  "/devices": "Connected Devices",
  "/voice": "Voice Studio",
  "/monitor": "System Monitoring",
  "/integrations": "Integrations",
  "/settings": "Settings & Memory",
  "/profile": "User Profile",
};

export default function Navbar() {
  const pathname = usePathname();
  const {
    toggleSidebar,
    activityOpen,
    toggleActivity,
    theme,
    toggleTheme,
    backendStatus,
    wsConnected,
    emergencyStop,
    triggerEmergencyStop,
    activeTask,
  } = useUI();
  const { autoTTS, toggleAutoTTS, speakingMessageId, stopSpeaking } = useChat();

  const pageTitle = PAGE_LABELS[pathname] || "MAX AI";
  const isTaskRunning =
    activeTask &&
    ["planning", "running", "awaiting_approval"].includes(activeTask.status);

  return (
    <header
      className="h-16 shrink-0 border-b px-4 sm:px-6 flex items-center justify-between z-40 backdrop-blur-xl transition-colors"
      style={{
        backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
        borderColor: "var(--border)",
      }}
    >
      {/* Left: Sidebar toggle + Brand + Page breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={toggleSidebar}
          className="p-2 rounded-xl hover:bg-white/10 transition"
          style={{ color: "var(--text-secondary)" }}
          title="Toggle Sidebar"
        >
          <FiMenu className="text-xl" />
        </button>

        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 animate-aura text-white font-black text-sm shadow-lg shadow-blue-500/25">
            M
          </div>
          <span className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-400 to-cyan-400 bg-clip-text text-transparent">
            MAX AI
          </span>
        </Link>

        <span className="hidden md:inline-block text-xs px-2.5 py-1 rounded-full border border-white/10 bg-white/5 text-slate-400 truncate">
          {pageTitle}
        </span>
      </div>

      {/* Right: Status Pills & Controls */}
      <div className="flex items-center gap-2">
        {/* Backend / WebSocket Status */}
        <Link
          href="/integrations"
          className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
            backendStatus === "online"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : backendStatus === "checking"
              ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
              : "bg-red-500/10 border-red-500/30 text-red-400"
          }`}
          title={
            backendStatus === "online"
              ? `Agent Backend Online (WebSocket ${wsConnected ? "Connected" : "Reconnecting"})`
              : "Python Agent Backend Offline — click to inspect Integrations"
          }
        >
          {backendStatus === "online" ? <FiWifi size={12} /> : <FiWifiOff size={12} />}
          <span>
            {backendStatus === "online"
              ? wsConnected
                ? "Agent Live"
                : "Backend Online"
              : "Backend Offline"}
          </span>
        </Link>

        {/* Emergency Stop Button */}
        <button
          type="button"
          onClick={triggerEmergencyStop}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
            emergencyStop
              ? "bg-red-600 text-white border-red-500 animate-pulse shadow-lg shadow-red-600/30"
              : "bg-red-500/10 border-red-500/25 text-red-400 hover:bg-red-500/20"
          }`}
          title={
            emergencyStop
              ? "Emergency Stop ACTIVE — click to reset"
              : "Emergency Stop — immediately halt all active agent tasks"
          }
        >
          {emergencyStop ? <FiShieldOff size={14} /> : <FiShield size={14} />}
          <span className="hidden sm:inline">
            {emergencyStop ? "STOPPED (Reset)" : "E-Stop"}
          </span>
        </button>

        {/* Agent Activity Panel Toggle */}
        <button
          type="button"
          onClick={toggleActivity}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
            activityOpen || isTaskRunning
              ? "bg-blue-600/20 border-blue-500/40 text-blue-300"
              : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
          }`}
          title="Toggle Agent Activity Panel"
        >
          <FiActivity className={isTaskRunning ? "animate-spin" : ""} size={14} />
          <span className="hidden md:inline">
            {isTaskRunning ? "Running..." : "Activity"}
          </span>
        </button>

        {/* Stop Speaking Indicator */}
        {speakingMessageId && (
          <button
            type="button"
            onClick={stopSpeaking}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30"
            title="Interrupt / Stop Speech"
          >
            <span className="flex gap-0.5 items-end h-3">
              <span className="wave-bar" />
              <span className="wave-bar" />
              <span className="wave-bar" />
            </span>
            <span className="hidden sm:inline">Stop</span>
          </button>
        )}

        {/* Voice Auto-TTS Toggle */}
        <button
          type="button"
          onClick={toggleAutoTTS}
          className={`p-2 rounded-xl border transition ${
            autoTTS
              ? "bg-blue-600/15 border-blue-500/30 text-blue-400"
              : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
          }`}
          title={autoTTS ? "Auto-TTS On (Click to Mute)" : "Auto-TTS Off (Click to Enable)"}
        >
          {autoTTS ? <FiVolume2 size={16} /> : <FiVolumeX size={16} />}
        </button>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-xl border border-white/10 bg-white/5 text-slate-400 hover:text-white transition"
          title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
        >
          {theme === "dark" ? <FiSun size={16} /> : <FiMoon size={16} />}
        </button>

        <Link
          href="/settings"
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
          title="Agent Settings & Memory"
        >
          <FiSettings size={17} />
        </Link>

        <Link
          href="/profile"
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
          title="User Profile"
        >
          <FiUser size={17} />
        </Link>
      </div>
    </header>
  );
}
