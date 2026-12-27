"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  FiBell,
  FiKey,
  FiRefreshCw,
  FiSend,
  FiSmartphone,
  FiTrash2,
} from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import Loader from "@/components/Common/Loader";
import { maxBackend } from "@/services/backend";

export default function DevicesPage() {
  const [devices, setDevices] = useState([]);
  const [wsSummary, setWsSummary] = useState({ total: 0, web: 0, mobile: 0 });
  const [localIp, setLocalIp] = useState("127.0.0.1");
  const [port, setPort] = useState(8000);
  const [pairingCode, setPairingCode] = useState(null);
  const [loading, setLoading] = useState(true);
  const [remoteCmd, setRemoteCmd] = useState("");

  const reload = async () => {
    try {
      const [devRes, intRes] = await Promise.all([
        maxBackend.listDevices(),
        maxBackend.integrations(),
      ]);
      setDevices(devRes.devices || []);
      setWsSummary(devRes.ws_connections || { total: 0, web: 0, mobile: 0 });
      setLocalIp(intRes.local_ip || "127.0.0.1");
      setPort(intRes.port || 8000);
    } catch (err) {
      toast.error(err.message || "Failed to load devices");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([maxBackend.listDevices(), maxBackend.integrations()])
      .then(([devRes, intRes]) => {
        if (!active) return;
        setDevices(devRes.devices || []);
        setWsSummary(devRes.ws_connections || { total: 0, web: 0, mobile: 0 });
        setLocalIp(intRes.local_ip || "127.0.0.1");
        setPort(intRes.port || 8000);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const generateCode = async () => {
    try {
      const res = await maxBackend.createPairingCode("MAX Mobile Android");
      setPairingCode(res.pairing_code);
      toast.success("6-digit pairing code generated (valid 5 min)");
    } catch (err) {
      toast.error(err.message || "Could not generate pairing code");
    }
  };

  const handlePing = async (id) => {
    try {
      const res = await maxBackend.pingDevice(id);
      toast.success(res.message || "Notification sent");
    } catch (err) {
      toast.error(err.message || "Ping failed");
    }
  };

  const handleRemove = async (id) => {
    try {
      await maxBackend.deleteDevice(id);
      toast.success("Device revoked & removed");
      reload();
    } catch (err) {
      toast.error(err.message || "Failed to remove device");
    }
  };

  const handleDispatchCommand = async (id) => {
    if (!remoteCmd.trim()) return;
    try {
      toast.loading("Executing command...", { id: "devcmd" });
      await maxBackend.sendDeviceCommand(id, remoteCmd.trim());
      setRemoteCmd("");
      toast.success("Executed via device bridge", { id: "devcmd" });
    } catch (err) {
      toast.error(err.message || "Failed", { id: "devcmd" });
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Connected Devices</h1>
              <p className="text-sm text-slate-400">
                Pair the MAX Mobile Expo / Android app via authenticated WebSockets and REST tokens.
              </p>
            </div>
            <button
              type="button"
              onClick={reload}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold hover:bg-white/10"
            >
              <FiRefreshCw size={14} /> Refresh
            </button>
          </div>

          {/* Pairing Card */}
          <div className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-blue-300 flex items-center gap-2">
                  <FiKey /> Pair Android / Mobile Companion
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  In <code>max-mobile</code> → Settings tab, enter Backend URL:{" "}
                  <code className="px-2 py-0.5 rounded bg-black/40 text-cyan-300">
                    http://{localIp}:{port}
                  </code>{" "}
                  and the 6-digit pairing code below.
                </p>
              </div>
              <button
                type="button"
                onClick={generateCode}
                className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white transition"
              >
                Generate Pairing Code
              </button>
            </div>

            {pairingCode && (
              <div className="rounded-xl bg-black/40 border border-white/15 p-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">
                    Active Pairing Code (expires in 5 min)
                  </div>
                  <div className="text-3xl font-black tracking-[0.35em] text-cyan-300 mt-1">
                    {pairingCode}
                  </div>
                </div>
                <div className="text-xs text-slate-400">
                  WebSockets: {wsSummary.mobile} mobile / {wsSummary.web} web
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <Loader label="Loading paired devices..." />
          ) : devices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-400">
              No mobile devices paired yet. Generate a pairing code above and connect from the <code>max-mobile</code> app.
            </div>
          ) : (
            <div className="space-y-3">
              {devices.map((dev) => (
                <div
                  key={dev.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                        <FiSmartphone size={18} />
                      </div>
                      <div>
                        <div className="font-bold text-sm flex items-center gap-2">
                          {dev.name}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              dev.status === "online"
                                ? "bg-emerald-500/15 text-emerald-400"
                                : "bg-zinc-600/30 text-zinc-400"
                            }`}
                          >
                            {dev.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {dev.platform} • IP: {dev.ip_address || "unknown"} • Capabilities:{" "}
                          {(dev.capabilities || []).join(", ")}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePing(dev.id)}
                        className="flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
                      >
                        <FiBell size={13} /> Test Notify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(dev.id)}
                        className="flex items-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                      >
                        <FiTrash2 size={13} /> Revoke
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={remoteCmd}
                      onChange={(e) => setRemoteCmd(e.target.value)}
                      placeholder="Send test command on behalf of this device..."
                      className="flex-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleDispatchCommand(dev.id)}
                      className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      <FiSend size={13} /> Run
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Android Accessibility & Security Note */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs text-slate-400 space-y-1.5">
            <div className="font-bold text-slate-200">
              Android Device Security & Permission Model
            </div>
            <p>
              • Mobile devices cannot control Windows until paired with a 6-digit one-time code and issued a cryptographic bearer token.
            </p>
            <p>
              • Android local actions (Contacts lookup, Dialer/Calls, Web Browser) require explicit Android OS permission consent inside the MAX Mobile Controls tab.
            </p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
