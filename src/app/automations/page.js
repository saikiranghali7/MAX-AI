"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiPlay, FiPlus, FiTrash2, FiZap } from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import Loader from "@/components/Common/Loader";
import { maxBackend } from "@/services/backend";

export default function AutomationsPage() {
  const [automations, setAutomations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState(null);
  const [lastOutput, setLastOutput] = useState(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [commandTemplate, setCommandTemplate] = useState("");
  const [category, setCategory] = useState("productivity");

  const reload = async () => {
    try {
      const res = await maxBackend.listAutomations();
      setAutomations(res.automations || []);
    } catch (err) {
      toast.error(err.message || "Could not load automations");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    maxBackend
      .listAutomations()
      .then((res) => {
        if (active) setAutomations(res.automations || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRun = async (auto) => {
    setRunningId(auto.id);
    setLastOutput(null);
    try {
      const res = await maxBackend.runAutomation(auto.id);
      setLastOutput({ name: auto.name, reply: res.reply, task: res.task });
      toast.success(`Completed: ${auto.name}`);
      reload();
    } catch (err) {
      toast.error(err.message || "Automation failed");
    } finally {
      setRunningId(null);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim() || !commandTemplate.trim()) {
      toast.error("Name and instruction template are required.");
      return;
    }
    try {
      await maxBackend.createAutomation({
        name,
        description: description || commandTemplate,
        category,
        command_template: commandTemplate,
      });
      setName("");
      setDescription("");
      setCommandTemplate("");
      toast.success("Automation created");
      reload();
    } catch (err) {
      toast.error(err.message || "Failed to create automation");
    }
  };

  const handleDelete = async (id) => {
    try {
      await maxBackend.deleteAutomation(id);
      toast.success("Deleted automation");
      reload();
    } catch (err) {
      toast.error(err.message || "Failed to delete");
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold">Automation Center</h1>
            <p className="text-sm text-slate-400">
              One-click autonomous workflows and custom reusable task templates.
            </p>
          </div>

          {lastOutput && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
              <div className="text-xs font-bold text-emerald-300">
                ✅ {lastOutput.name} — Execution Result
              </div>
              <div className="text-xs text-slate-200 whitespace-pre-wrap">
                {lastOutput.reply}
              </div>
            </div>
          )}

          {loading ? (
            <Loader label="Loading automations..." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {automations.map((auto) => (
                <div
                  key={auto.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                        <FiZap className="text-amber-400" /> {auto.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-slate-300 uppercase">
                        {auto.category} • {auto.risk_level}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {auto.description}
                    </p>
                    <div className="text-[11px] font-mono bg-black/25 rounded-lg p-2 text-slate-300">
                      {auto.command_template}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <span className="text-[11px] text-slate-500">
                      Runs: {auto.run_count}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDelete(auto.id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-white/5 transition"
                        title="Delete automation"
                      >
                        <FiTrash2 size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={runningId === auto.id}
                        onClick={() => handleRun(auto)}
                        className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50"
                      >
                        <FiPlay size={13} />
                        {runningId === auto.id ? "Running..." : "Run Now"}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Create Custom Automation */}
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <FiPlus className="text-blue-400" /> Create Custom Automation
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Automation name (e.g. Clean Desktop)"
                className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#121624] px-3.5 py-2.5 text-xs outline-none"
              >
                <option value="productivity">Productivity</option>
                <option value="files">Files</option>
                <option value="system">System</option>
                <option value="browser">Browser</option>
                <option value="developer">Developer</option>
              </select>
            </div>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description..."
              className="w-full rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500"
            />
            <textarea
              rows={2}
              value={commandTemplate}
              onChange={(e) => setCommandTemplate(e.target.value)}
              placeholder="Natural-language command for MAX AI to execute..."
              className="w-full rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:from-blue-500 hover:to-indigo-500"
            >
              Save Automation
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
