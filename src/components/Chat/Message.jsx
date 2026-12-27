"use client";

import { useState } from "react";
import {
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiChevronRight,
  FiCopy,
  FiCpu,
  FiEdit2,
  FiRefreshCw,
  FiSquare,
  FiVolume2,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import { useChat } from "@/context/ChatContext";
import { getBackendUrl } from "@/services/backend";
import MarkdownMessage from "./MarkdownMessage";

export default function Message({
  role,
  content,
  ragActive = false,
  task = null,
  attachmentName = null,
  onRegenerate,
  onEdit,
  id,
}) {
  const isUser = role === "user";
  const { speakText, stopSpeaking, speakingMessageId } = useChat();

  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(content);
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  const messageKey = id || content?.slice(0, 30);
  const isSpeaking = speakingMessageId === messageKey;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard denial
    }
  };

  const handleSpeak = () => {
    if (isSpeaking) {
      stopSpeaking();
    } else {
      speakText(content, messageKey);
    }
  };

  const saveEditing = () => {
    const newContent = editText.trim();
    if (!newContent) return;
    onEdit?.(newContent);
    setEditing(false);
  };

  // Extract any screenshots or opened URLs returned by desktop/browser tools
  const screenshots = [];
  const openedUrls = [];
  if (task?.steps) {
    for (const st of task.steps) {
      const r = st.result || st.data;
      if (r?.url && String(r.url).includes("/api/files/screenshot/")) {
        screenshots.push({ url: `${getBackendUrl()}${r.url}`, label: st.title });
      } else if (r?.screenshot?.url) {
        screenshots.push({
          url: `${getBackendUrl()}${r.screenshot.url}`,
          label: st.title,
        });
      }
      if (
        r?.url &&
        String(r.url).startsWith("http") &&
        !String(r.url).includes("/api/files/screenshot/")
      ) {
        openedUrls.push({ url: r.url, label: r.title || r.app || r.url });
      }
    }
  }

  if (editing && isUser) {
    return (
      <div className="mb-5 flex justify-end">
        <div className="w-full max-w-[82%] md:max-w-[70%]">
          <textarea
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                saveEditing();
              }
              if (e.key === "Escape") setEditing(false);
            }}
            className="w-full resize-none rounded-2xl border border-blue-500/60 bg-zinc-900/90 p-4 text-white outline-none focus:ring-2 focus:ring-blue-500/30 shadow-xl"
            rows={3}
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex items-center gap-1 rounded-xl bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
            >
              <FiX size={13} /> Cancel
            </button>
            <button
              type="button"
              onClick={saveEditing}
              className="flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <FiCheck size={13} /> Save
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`group mb-5 flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className="flex gap-3 max-w-[90%] md:max-w-[80%]">
        {!isUser && (
          <div className="shrink-0 flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 text-white font-black text-xs shadow-lg shadow-blue-500/20">
            M
          </div>
        )}

        <div
          className={`relative rounded-2xl px-5 py-4 shadow-xl transition-all ${
            isUser
              ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-tr-xs"
              : "border border-white/10 backdrop-blur-md rounded-tl-xs"
          }`}
          style={
            !isUser
              ? {
                  backgroundColor: "var(--surface-elevated)",
                  color: "var(--text)",
                  borderColor: "var(--border)",
                }
              : undefined
          }
        >
          {attachmentName && (
            <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-black/20 text-blue-100">
              📎 {attachmentName}
            </div>
          )}

          {!isUser && ragActive && (
            <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 mr-2">
              <FiCpu />
              <span>Memory & RAG Active</span>
            </div>
          )}

          {/* Expandable Task Execution Pill */}
          {!isUser && task && task.steps && task.steps.length > 0 && (
            <div className="mb-3 rounded-xl border border-white/10 bg-black/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setDetailsExpanded((p) => !p)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5 transition"
              >
                <span className="flex items-center gap-2">
                  {detailsExpanded ? <FiChevronDown /> : <FiChevronRight />}
                  <span>
                    Autonomous Execution ({task.steps.length} step
                    {task.steps.length > 1 ? "s" : ""})
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/20 text-blue-300 font-mono">
                    {task.intent || "task"}
                  </span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {task.duration_ms ? `${(task.duration_ms / 1000).toFixed(1)}s` : ""}
                </span>
              </button>

              {detailsExpanded && (
                <div className="border-t border-white/10 p-3 space-y-2 text-xs">
                  {task.steps.map((st, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-white/5 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold">
                          {st.status === "completed" || st.verified ? (
                            <FiCheckCircle className="text-emerald-400 shrink-0" />
                          ) : (
                            <FiXCircle className="text-red-400 shrink-0" />
                          )}
                          {st.title}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {st.tool_name} • {st.risk_level || "LOW"}
                        </span>
                      </div>
                      {st.observation && (
                        <p className="text-[11px] text-slate-300">{st.observation}</p>
                      )}
                      {st.error && (
                        <p className="text-[11px] text-red-400">Error: {st.error}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <MarkdownMessage content={content} />

          {/* Quick Open Links for opened websites */}
          {openedUrls.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {openedUrls.map((item, idx) => (
                <a
                  key={idx}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600/20 border border-blue-500/40 px-3.5 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-600/30 transition"
                >
                  🌐 Open {item.label} ↗
                </a>
              ))}
            </div>
          )}

          {/* Inline Screenshots */}
          {screenshots.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2">
              {screenshots.map((shot, idx) => (
                <div
                  key={idx}
                  className="rounded-xl overflow-hidden border border-white/10 bg-black/30"
                >
                  <div className="px-3 py-1.5 text-[11px] text-slate-400 border-b border-white/10">
                    📸 {shot.label}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shot.url}
                    alt={shot.label}
                    className="w-full max-h-80 object-contain"
                  />
                </div>
              ))}
            </div>
          )}

          {content && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5 text-xs">
              {isUser && onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditText(content);
                    setEditing(true);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-blue-100 hover:bg-white/15 transition"
                >
                  <FiEdit2 size={12} /> Edit
                </button>
              )}

              {!isUser && (
                <>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
                  >
                    {copied ? (
                      <>
                        <FiCheck size={12} className="text-emerald-400" />
                        <span className="text-emerald-400 font-medium">Copied</span>
                      </>
                    ) : (
                      <>
                        <FiCopy size={12} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleSpeak}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition ${
                      isSpeaking
                        ? "bg-blue-500/20 border border-blue-500/40 text-blue-300 font-semibold"
                        : "text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {isSpeaking ? (
                      <>
                        <FiSquare size={11} className="text-blue-400" />
                        <span>Stop Voice</span>
                      </>
                    ) : (
                      <>
                        <FiVolume2 size={12} />
                        <span>Speak</span>
                      </>
                    )}
                  </button>

                  {onRegenerate && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
                    >
                      <FiRefreshCw size={12} />
                      <span>Regenerate</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
