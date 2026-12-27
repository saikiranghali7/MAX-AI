"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  FiActivity,
  FiCamera,
  FiCpu,
  FiFolder,
  FiGitBranch,
  FiGlobe,
  FiMonitor,
  FiSmartphone,
  FiTerminal,
  FiZap,
} from "react-icons/fi";
import { useChat } from "@/context/ChatContext";
import { useUI } from "@/context/UIContext";
import { askAI } from "@/services/ai";
import VoiceButton from "../Voice/VoiceButton";
import Message from "./Message";
import TypingIndicator from "./TypingIndicator";

const QUICK_ACTIONS = [
  {
    label: "System Health",
    prompt: "Check my Windows CPU, RAM, disk, battery, and top running processes.",
    icon: FiCpu,
  },
  {
    label: "Capture Screen",
    prompt: "Capture a screenshot of my desktop and list my open windows.",
    icon: FiCamera,
  },
  {
    label: "Preview Downloads",
    prompt: "Preview organizing my Downloads folder in dry-run mode.",
    icon: FiFolder,
  },
  {
    label: "Find Duplicates",
    prompt: "Find duplicate files in my Downloads folder.",
    icon: FiZap,
  },
  {
    label: "Git Status",
    prompt: "Check git status and recent commits in the workspace.",
    icon: FiGitBranch,
  },
  {
    label: "AI News Search",
    prompt: "Search the web for today's top AI engineering news and summarize 3 highlights.",
    icon: FiGlobe,
  },
];

const SUGGESTED_COMMANDS = [
  {
    title: "Organize & Audit Downloads",
    desc: "Scan Downloads for duplicates and preview smart folder organization by file type.",
    prompt: "Check my Downloads folder for duplicates and show me a dry-run organization plan.",
    icon: FiFolder,
    color: "text-blue-400",
  },
  {
    title: "Autonomous Web Research",
    desc: "Search the internet, open top results, and summarize verified findings.",
    prompt: "Search the web for FastAPI and Next.js 16 performance best practices and summarize.",
    icon: FiGlobe,
    color: "text-cyan-400",
  },
  {
    title: "Write & Run Python Script",
    desc: "Generate a Python utility, execute it safely, and verify the output.",
    prompt: "Write and run a Python script that prints the first 10 Fibonacci numbers and their sum.",
    icon: FiTerminal,
    color: "text-purple-400",
  },
  {
    title: "Desktop Window Control",
    desc: "Inspect open Windows apps, capture a screenshot, or launch programs.",
    prompt: "List all currently open Windows applications and report system memory usage.",
    icon: FiMonitor,
    color: "text-emerald-400",
  },
];

export default function MessageList() {
  const {
    messages,
    updateMessage,
    addMessage,
    setLoading,
    autoTTS,
    speakText,
    currentConversation,
  } = useChat();
  const { backendStatus, devicesCount, systemMetrics, recentTasks, emergencyStop } =
    useUI();

  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const sendSuggestion = (prompt) => {
    window.dispatchEvent(
      new CustomEvent("max-ai-suggestion", { detail: { prompt } })
    );
  };

  const regenerate = async (messageIndex) => {
    const userMessage = messages
      .slice(0, messageIndex)
      .reverse()
      .find((m) => m.role === "user");
    if (!userMessage) return;

    setLoading(true);
    try {
      const priorHistory = messages.slice(0, messageIndex);
      const response = await askAI(userMessage.content, priorHistory, {
        conversationId: currentConversation?.backendId || null,
      });
      addMessage({
        role: "assistant",
        content: response.content,
        ragActive: response.ragActive,
        task: response.task,
      });
      if (autoTTS) speakText(response.content);
    } catch (error) {
      addMessage({
        role: "assistant",
        content: `Regeneration failed: ${error.message}`,
      });
    } finally {
      setLoading(false);
    }
  };

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {/* Status Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Agent Engine</span>
                <FiActivity
                  className={
                    emergencyStop
                      ? "text-red-400"
                      : backendStatus === "online"
                      ? "text-emerald-400"
                      : "text-amber-400"
                  }
                />
              </div>
              <div className="text-sm font-bold">
                {emergencyStop
                  ? "E-Stop Locked"
                  : backendStatus === "online"
                  ? "Autonomous Ready"
                  : "Q&A Fallback"}
              </div>
            </div>

            <Link
              href="/devices"
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-blue-500/40 transition"
            >
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Devices</span>
                <FiSmartphone className="text-cyan-400" />
              </div>
              <div className="text-sm font-bold">{devicesCount} Connected</div>
            </Link>

            <Link
              href="/monitor"
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-blue-500/40 transition"
            >
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>CPU / RAM</span>
                <FiCpu className="text-indigo-400" />
              </div>
              <div className="text-sm font-bold">
                {systemMetrics
                  ? `${systemMetrics.cpu_percent}% / ${systemMetrics.memory_percent}%`
                  : "Start Backend"}
              </div>
            </Link>

            <Link
              href="/tasks"
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-blue-500/40 transition"
            >
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Recent Tasks</span>
                <FiZap className="text-amber-400" />
              </div>
              <div className="text-sm font-bold">{recentTasks.length} Logged</div>
            </Link>
          </div>

          {/* Hero + Prominent Voice Activation Button */}
          <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-blue-600/10 via-indigo-600/5 to-transparent p-6 sm:p-8 text-center">
            <div className="flex justify-center mb-4">
              <VoiceButton
                size="lg"
                onCommand={(cmd) => sendSuggestion(cmd)}
                onTranscript={(txt) => sendSuggestion(txt)}
              />
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Command{" "}
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-cyan-400 bg-clip-text text-transparent">
                MAX AI
              </span>
            </h1>
            <p className="mt-2 text-sm text-slate-400 max-w-xl mx-auto">
              Tap the Voice Orb or type below. MAX understands intent, plans multi-step workflows, executes Windows, file, terminal, and browser tasks, and verifies results.
            </p>

            {/* Quick Action Shortcuts */}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {QUICK_ACTIONS.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={() => sendSuggestion(qa.prompt)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium hover:border-blue-500/40 hover:bg-blue-500/10 transition"
                  >
                    <Icon size={13} className="text-blue-400" />
                    {qa.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Suggested Autonomous Commands */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {SUGGESTED_COMMANDS.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => sendSuggestion(card.prompt)}
                  className="group rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left hover:border-blue-500/40 hover:bg-white/[0.06] transition"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-sm group-hover:text-blue-400 transition">
                      {card.title}
                    </span>
                    <Icon className={card.color} size={17} />
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {card.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Recent Tasks Preview */}
          {recentTasks.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Recent Autonomous Tasks
                </h2>
                <Link href="/tasks" className="text-xs text-blue-400 hover:underline">
                  View all →
                </Link>
              </div>
              <div className="space-y-2">
                {recentTasks.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium">{t.user_command}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          t.status === "completed"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : t.status === "failed"
                            ? "bg-red-500/15 text-red-400"
                            : "bg-blue-500/15 text-blue-400"
                        }`}
                      >
                        {t.status}
                      </span>
                      {t.duration_ms != null && (
                        <span className="text-slate-500">
                          {(t.duration_ms / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div ref={bottomRef} />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2">
      {messages.map((message, index) => (
        <Message
          key={index}
          id={`msg-${index}`}
          role={message.role}
          content={message.content}
          ragActive={message.ragActive}
          task={message.task}
          attachmentName={message.attachmentName}
          onRegenerate={
            message.role === "assistant" ? () => regenerate(index) : undefined
          }
          onEdit={
            message.role === "user"
              ? (newContent) => updateMessage(index, newContent)
              : undefined
          }
        />
      ))}
      <TypingIndicator />
      <div ref={bottomRef} />
    </div>
  );
}
