"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiSave, FiUser } from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import { useChat } from "@/context/ChatContext";
import { useUI } from "@/context/UIContext";
import { maxBackend } from "@/services/backend";

export default function ProfilePage() {
  const { conversations } = useChat();
  const { recentTasks, devicesCount } = useUI();

  const [userName, setUserName] = useState("Sai");
  const [assistantName, setAssistantName] = useState("MAX AI");
  const [persona, setPersona] = useState("proactive");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  useEffect(() => {
    let active = true;
    maxBackend
      .getPreferences()
      .then((res) => {
        if (!active) return;
        const prof = res.preferences?.profile;
        if (prof) {
          setUserName(prof.user_name || "Sai");
          setAssistantName(prof.assistant_name || "MAX AI");
          setPersona(prof.persona || "proactive");
          setTimezone(prof.timezone || "Asia/Kolkata");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await maxBackend.updatePreferences({
        profile: {
          user_name: userName,
          assistant_name: assistantName,
          persona,
          timezone,
        },
      });
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err.message || "Could not save profile to backend");
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center text-white text-2xl font-black shadow-xl">
              <FiUser />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{userName}&apos;s Profile</h1>
              <p className="text-sm text-slate-400">
                Personalize your identity, assistant persona, and review workspace stats.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-2xl font-extrabold text-blue-400">
                {conversations.length}
              </div>
              <div className="text-xs text-slate-400 mt-1">Conversations</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-2xl font-extrabold text-emerald-400">
                {recentTasks.length}
              </div>
              <div className="text-xs text-slate-400 mt-1">Tasks Logged</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-2xl font-extrabold text-cyan-400">
                {devicesCount}
              </div>
              <div className="text-xs text-slate-400 mt-1">Devices Connected</div>
            </div>
          </div>

          <form
            onSubmit={saveProfile}
            className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4 text-xs"
          >
            <h2 className="text-sm font-bold">Profile Preferences</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="text-slate-400">Your Name</span>
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Assistant Name</span>
                <input
                  type="text"
                  value={assistantName}
                  onChange={(e) => setAssistantName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Response Persona</span>
                <select
                  value={persona}
                  onChange={(e) => setPersona(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#121624] px-3 py-2"
                >
                  <option value="proactive">Proactive & Action-First</option>
                  <option value="concise">Concise & Technical</option>
                  <option value="energetic">High-Energy & Encouraging</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Timezone</span>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                />
              </label>
            </div>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white"
            >
              <FiSave size={13} /> Save Profile
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
