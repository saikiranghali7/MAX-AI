"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiCheckCircle, FiLayers, FiRefreshCw, FiXCircle } from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import Loader from "@/components/Common/Loader";
import { maxBackend } from "@/services/backend";

function StatusRow({ label, ok, detail }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-white/5 text-xs last:border-none">
      <div>
        <div className="font-semibold">{label}</div>
        {detail && <div className="text-[11px] text-slate-400">{detail}</div>}
      </div>
      {ok ? (
        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
          <FiCheckCircle /> Active
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
          <FiXCircle /> Not Configured
        </span>
      )}
    </div>
  );
}

export default function IntegrationsPage() {
  const [data, setData] = useState(null);
  const [tools, setTools] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const [intRes, toolRes] = await Promise.all([
        maxBackend.integrations(),
        maxBackend.listTools(),
      ]);
      setData(intRes);
      setTools(toolRes.tools || []);
    } catch (err) {
      toast.error(err.message || "Backend unreachable");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([maxBackend.integrations(), maxBackend.listTools()])
      .then(([intRes, toolRes]) => {
        if (!active) return;
        setData(intRes);
        setTools(toolRes.tools || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Integrations & Tool Catalog</h1>
              <p className="text-sm text-slate-400">
                Live health of LLM providers, Windows desktop APIs, Playwright browser engine, Voice TTS/STT, and registered agent tools.
              </p>
            </div>
            <button
              type="button"
              onClick={reload}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold hover:bg-white/10"
            >
              <FiRefreshCw size={14} /> Re-check
            </button>
          </div>

          {loading ? (
            <Loader label="Checking integrations..." />
          ) : !data ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-300">
              Cannot reach MAX Python Backend. Start it with:
              <pre className="mt-2 rounded-xl bg-black/40 p-3 text-xs text-slate-200">
                cd max-backend && uvicorn app.main:app --host 0.0.0.0 --port 8001
              </pre>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <h2 className="text-sm font-bold mb-3">AI Model Providers</h2>
                  <StatusRow
                    label="Groq LLM (Primary)"
                    ok={data.integrations.llm_groq.configured}
                    detail={`Model: ${data.integrations.llm_groq.default_model}`}
                  />
                  <StatusRow
                    label="OpenAI Fallback"
                    ok={data.integrations.llm_openai.configured}
                  />
                  <StatusRow
                    label="Google Gemini Fallback"
                    ok={data.integrations.llm_gemini.configured}
                  />
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <h2 className="text-sm font-bold mb-3">Windows Desktop Engine</h2>
                  <StatusRow
                    label="PyAutoGUI (Keyboard & Mouse)"
                    ok={data.integrations.windows_agent.pyautogui}
                  />
                  <StatusRow
                    label="PyGetWindow & Win32 GUI"
                    ok={
                      data.integrations.windows_agent.pygetwindow ||
                      data.integrations.windows_agent.pywin32
                    }
                  />
                  <StatusRow
                    label="MSS Screen Capture & psutil Telemetry"
                    ok={
                      data.integrations.windows_agent.mss &&
                      data.integrations.windows_agent.psutil
                    }
                  />
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <h2 className="text-sm font-bold mb-3">Browser Automation</h2>
                  <StatusRow
                    label="Playwright Engine"
                    ok={data.integrations.browser_engine.playwright_installed}
                    detail={
                      data.integrations.browser_engine.playwright_installed
                        ? "Multi-tab interactive Playwright ready"
                        : "HTTP extraction fallback active; install playwright for full DOM clicks/forms"
                    }
                  />
                  <StatusRow
                    label="System Chrome / Edge Binary"
                    ok={Boolean(data.integrations.browser_engine.browser_executable)}
                    detail={data.integrations.browser_engine.browser_executable || "Not detected"}
                  />
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <h2 className="text-sm font-bold mb-3">Voice & Real-Time Hub</h2>
                  <StatusRow
                    label="Edge-TTS Neural Synthesis"
                    ok={data.integrations.voice_engine.edge_tts}
                  />
                  <StatusRow
                    label="Groq Whisper STT"
                    ok={data.integrations.voice_engine.whisper_api}
                  />
                  <StatusRow
                    label="WebSocket Hub"
                    ok={true}
                    detail={`Connected clients: ${data.ws_connections.total} (web=${data.ws_connections.web}, mobile=${data.ws_connections.mobile})`}
                  />
                </div>
              </div>

              {/* Registered Tools */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <FiLayers className="text-blue-400" /> Registered Agent Tools ({tools.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {tools.map((t) => (
                    <div
                      key={t.name}
                      className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-blue-300">
                          {t.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                          {t.base_risk}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2">
                        {t.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
