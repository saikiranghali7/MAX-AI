"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiDatabase, FiPlus, FiSave, FiTrash2 } from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import { useUI } from "@/context/UIContext";
import { useChat } from "@/context/ChatContext";
import {
  getBackendUrl,
  getStoredToken,
  maxBackend,
  setStoredBackendUrl,
  setStoredToken,
} from "@/services/backend";

export default function SettingsPage() {
  const { theme, toggleTheme, refreshSystemSnapshot } = useUI();
  const { clearCurrentChat } = useChat();

  const [backendUrlInput, setBackendUrlInput] = useState(() => getBackendUrl());
  const [tokenInput, setTokenInput] = useState(() => getStoredToken());
  const [safetyPolicy, setSafetyPolicy] = useState("ask_high");
  const [activeModel, setActiveModel] = useState("llama-3.3-70b-versatile");

  const [memories, setMemories] = useState([]);
  const [memKey, setMemKey] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memCategory, setMemCategory] = useState("preference");

  const loadMemoriesAndPrefs = async () => {
    try {
      const [prefRes, memRes] = await Promise.all([
        maxBackend.getPreferences(),
        maxBackend.listMemory(),
      ]);
      const p = prefRes.preferences || {};
      if (p.safety_policy) setSafetyPolicy(p.safety_policy);
      if (p.model) setActiveModel(p.model);
      setMemories(memRes.memories || []);
    } catch {
      // backend may be offline
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([maxBackend.getPreferences(), maxBackend.listMemory()])
      .then(([prefRes, memRes]) => {
        if (!active) return;
        const p = prefRes.preferences || {};
        if (p.safety_policy) setSafetyPolicy(p.safety_policy);
        if (p.model) setActiveModel(p.model);
        setMemories(memRes.memories || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const saveConnection = () => {
    setStoredBackendUrl(backendUrlInput);
    setStoredToken(tokenInput);
    toast.success("Connection settings saved");
    refreshSystemSnapshot();
    loadMemoriesAndPrefs();
  };

  const saveAgentPrefs = async () => {
    try {
      await maxBackend.updatePreferences({
        safety_policy: safetyPolicy,
        model: activeModel,
        theme,
      });
      toast.success("Agent preferences saved to backend");
    } catch (err) {
      toast.error(err.message || "Could not update preferences");
    }
  };

  const addMemory = async (e) => {
    e.preventDefault();
    if (!memKey.trim() || !memContent.trim()) return;
    try {
      await maxBackend.upsertMemory({
        key: memKey.trim(),
        content: memContent.trim(),
        category: memCategory,
      });
      setMemKey("");
      setMemContent("");
      toast.success("Memory saved");
      loadMemoriesAndPrefs();
    } catch (err) {
      toast.error(err.message || "Failed to save memory");
    }
  };

  const removeMemory = async (id) => {
    try {
      await maxBackend.deleteMemory(id);
      toast.success("Memory deleted");
      loadMemoriesAndPrefs();
    } catch (err) {
      toast.error(err.message || "Failed to delete memory");
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold">Agent Settings & Persistent Memory</h1>
            <p className="text-sm text-slate-400">
              Manage backend connectivity, execution risk policies, LLM selection, theme, and long-term memory.
            </p>
          </div>

          {/* Connection & Appearance */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
            <h2 className="text-sm font-bold">Backend Connection & UI</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Python Backend URL</span>
                <input
                  type="text"
                  value={backendUrlInput}
                  onChange={(e) => setBackendUrlInput(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">API Token (optional on localhost)</span>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="max_..."
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={saveConnection}
                className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white"
              >
                <FiSave size={13} /> Save Connection
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold capitalize"
                >
                  Theme: {theme}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearCurrentChat();
                    toast.success("Temporary conversation cleared");
                  }}
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300"
                >
                  Clear Current Chat
                </button>
              </div>
            </div>
          </div>

          {/* Autonomy & Safety Policy */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
            <h2 className="text-sm font-bold">Autonomy, Safety & Model</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="text-slate-400">Action Approval Policy</span>
                <select
                  value={safetyPolicy}
                  onChange={(e) => setSafetyPolicy(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#121624] px-3 py-2.5"
                >
                  <option value="ask_high">
                    Ask confirmation for HIGH risk only (Recommended)
                  </option>
                  <option value="ask_medium_and_high">
                    Strict: Ask for MEDIUM & HIGH risk
                  </option>
                  <option value="read_only">
                    Read-Only Safe (Block mutating tools without approval)
                  </option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-slate-400">Primary Groq LLM Model</span>
                <select
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#121624] px-3 py-2.5"
                >
                  <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
                  <option value="llama-3.1-8b-instant">llama-3.1-8b-instant (Fast)</option>
                  <option value="mixtral-8x7b-32768">mixtral-8x7b-32768</option>
                  <option value="openai/gpt-oss-20b">openai/gpt-oss-20b</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              onClick={saveAgentPrefs}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
            >
              <FiSave size={13} /> Save Agent Policy
            </button>
          </div>

          {/* Persistent Memory Manager */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <FiDatabase className="text-emerald-400" /> Persistent Long-Term Memory ({memories.length})
            </h2>
            <p className="text-xs text-slate-400">
              Non-sensitive facts and preferences remembered across conversations. Review or delete anytime.
            </p>

            <form onSubmit={addMemory} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input
                type="text"
                value={memKey}
                onChange={(e) => setMemKey(e.target.value)}
                placeholder="Key (e.g. code_editor)"
                className="rounded-xl border border-white/10 bg-black/25 px-3 py-2"
              />
              <input
                type="text"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Fact (e.g. Prefers VS Code + Python)"
                className="sm:col-span-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2"
              />
              <div className="flex gap-2">
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#121624] px-2 py-2"
                >
                  <option value="preference">Preference</option>
                  <option value="profile">Profile</option>
                  <option value="project">Project</option>
                  <option value="general">General</option>
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 font-semibold text-white"
                  title="Add Memory"
                >
                  <FiPlus />
                </button>
              </div>
            </form>

            {memories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-500">
                No persistent memories stored yet. Tell MAX &ldquo;Remember that...&rdquo; or add one above.
              </div>
            ) : (
              <div className="space-y-2">
                {memories.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-black/25 border border-white/10 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-emerald-400 mr-2">
                        {m.key}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-slate-300 mr-2">
                        {m.category}
                      </span>
                      <span className="text-slate-200">{m.content}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeMemory(m.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-white/5 shrink-0"
                      title="Delete memory"
                    >
                      <FiTrash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
