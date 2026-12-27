"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import toast from "react-hot-toast";
import { getBackendUrl, getWsUrl, maxBackend } from "@/services/backend";

const UIContext = createContext(null);

export function UIProvider({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activityOpen, setActivityOpen] = useState(false);
  const [theme, setTheme] = useState("dark");

  const [backendStatus, setBackendStatus] = useState("checking"); // checking | online | offline
  const [wsConnected, setWsConnected] = useState(false);
  const [emergencyStop, setEmergencyStop] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState(null);
  const [devicesCount, setDevicesCount] = useState(0);
  const [activeTask, setActiveTask] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(null);
  const [recentTasks, setRecentTasks] = useState([]);
  const [systemMetrics, setSystemMetrics] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const applyTheme = useCallback((nextTheme) => {
    setTheme(nextTheme);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", nextTheme);
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("max-ai-theme", nextTheme);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === "dark" ? "light" : "dark");
  }, [theme, applyTheme]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const toggleActivity = useCallback(() => {
    setActivityOpen((prev) => !prev);
  }, []);

  const refreshSystemSnapshot = useCallback(async () => {
    try {
      const health = await maxBackend.health();
      setBackendStatus("online");
      setEmergencyStop(Boolean(health.emergency_stop));
      setEmergencyReason(health.emergency_reason || null);

      const [tasksRes, devRes, metricsRes] = await Promise.allSettled([
        maxBackend.listTasks("all", 15),
        maxBackend.listDevices(),
        maxBackend.metrics(),
      ]);

      if (tasksRes.status === "fulfilled") {
        setRecentTasks(tasksRes.value.tasks || []);
      }
      if (devRes.status === "fulfilled") {
        const onlineDevs = (devRes.value.devices || []).filter(
          (d) => d.status === "online"
        ).length;
        const wsMobile = devRes.value.ws_connections?.mobile || 0;
        setDevicesCount(Math.max(onlineDevs, wsMobile));
      }
      if (metricsRes.status === "fulfilled" && metricsRes.value.success) {
        setSystemMetrics(metricsRes.value.data);
      }
    } catch {
      setBackendStatus("offline");
    }
  }, []);

  const handleWsEvent = useCallback(
    (msg) => {
      const { event, data } = msg || {};
      if (!event) return;

      if (event === "task_created") {
        setActivityOpen(true);
        setActiveTask({
          id: data.task_id,
          user_command: data.user_command,
          source: data.source,
          status: "planning",
          intent: null,
          entities: {},
          risk_level: "LOW",
          steps: [],
          startedAtMs: Date.now(),
        });
      } else if (event === "nlu_parsed") {
        setActiveTask((prev) =>
          prev && prev.id === data.task_id
            ? {
                ...prev,
                intent: data.intent,
                entities: data.entities || {},
              }
            : prev
        );
      } else if (event === "plan_created") {
        setActiveTask((prev) =>
          prev && prev.id === data.task_id
            ? {
                ...prev,
                status: data.steps?.length ? "running" : "completed",
                intent: data.intent,
                risk_level: data.risk_level || "LOW",
                steps: (data.steps || []).map((st, idx) => ({
                  step_index: idx,
                  title: st.title,
                  tool_name: st.tool_name,
                  args: st.args,
                  status: "pending",
                  verified: false,
                })),
              }
            : prev
        );
      } else if (event === "step_started") {
        setActiveTask((prev) => {
          if (!prev || prev.id !== data.task_id) return prev;
          const steps = (prev.steps || []).map((s) =>
            s.step_index === data.step_index
              ? { ...s, status: "running", risk_level: data.risk_level }
              : s
          );
          return { ...prev, status: "running", steps };
        });
      } else if (event === "step_retried") {
        toast(`Retrying step ${data.step_index + 1}: ${data.reason}`, {
          icon: "🔄",
        });
      } else if (event === "approval_required") {
        setActivityOpen(true);
        setPendingApproval(data);
        setActiveTask((prev) => {
          if (!prev || prev.id !== data.task_id) return prev;
          const steps = (prev.steps || []).map((s) =>
            s.step_index === data.step_index
              ? { ...s, status: "awaiting_approval" }
              : s
          );
          return { ...prev, status: "awaiting_approval", steps };
        });
        toast("Approval required for high-risk action", { icon: "🛡️" });
      } else if (event === "step_observation") {
        setPendingApproval((curr) =>
          curr && curr.task_id === data.task_id && curr.step_index === data.step_index
            ? null
            : curr
        );
        setActiveTask((prev) => {
          if (!prev || prev.id !== data.task_id) return prev;
          const steps = (prev.steps || []).map((s) =>
            s.step_index === data.step_index
              ? {
                  ...s,
                  status: data.success ? "completed" : "failed",
                  observation: data.summary,
                  verification: data.verification,
                  verified: Boolean(data.success),
                  data: data.data,
                  error: data.error,
                }
              : s
          );
          return { ...prev, steps };
        });
      } else if (
        event === "task_completed" ||
        event === "task_failed" ||
        event === "task_cancelled"
      ) {
        setPendingApproval((curr) =>
          curr && curr.task_id === data.task_id ? null : curr
        );
        setActiveTask((prev) => {
          if (data.task) return data.task;
          if (!prev || prev.id !== data.task_id) return prev;
          return {
            ...prev,
            status:
              event === "task_completed"
                ? "completed"
                : event === "task_cancelled"
                ? "cancelled"
                : "failed",
            duration_ms: data.duration_ms,
          };
        });
        refreshSystemSnapshot();
      } else if (event === "emergency_stop") {
        setEmergencyStop(Boolean(data.stopped));
        setEmergencyReason(data.reason || null);
        if (data.stopped) {
          setPendingApproval(null);
          toast.error("Emergency Stop Activated! All active tasks halted.");
        } else {
          toast.success("Emergency Stop reset. Agent ready.");
        }
      }
    },
    [refreshSystemSnapshot]
  );

  // Initialize theme + initial fetch + WebSocket connection
  useEffect(() => {
    const savedTheme =
      typeof window !== "undefined"
        ? localStorage.getItem("max-ai-theme") || "dark"
        : "dark";

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      applyTheme(savedTheme);
      refreshSystemSnapshot();
    });

    const connectWs = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(getWsUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          if (!cancelled) {
            setWsConnected(true);
            setBackendStatus("online");
          }
        };

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            handleWsEvent(parsed);
          } catch {
            // ignore non-JSON
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            setWsConnected(false);
            reconnectTimerRef.current = setTimeout(connectWs, 4000);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        reconnectTimerRef.current = setTimeout(connectWs, 5000);
      }
    };

    connectWs();
    const poll = setInterval(refreshSystemSnapshot, 15000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [applyTheme, handleWsEvent, refreshSystemSnapshot]);

  const triggerEmergencyStop = useCallback(async () => {
    try {
      if (emergencyStop) {
        await maxBackend.resetEmergencyStop();
        setEmergencyStop(false);
        setEmergencyReason(null);
        toast.success("Emergency Stop reset.");
      } else {
        await maxBackend.emergencyStop("Triggered from MAX AI Navbar");
        setEmergencyStop(true);
        toast.error("Emergency Stop engaged!");
      }
    } catch (err) {
      toast.error(err.message || "Failed to toggle Emergency Stop");
    }
  }, [emergencyStop]);

  const resolveApproval = useCallback(async (taskId, approved) => {
    try {
      await maxBackend.approveTask(taskId, approved);
      setPendingApproval(null);
      toast.success(approved ? "Action approved" : "Action rejected");
    } catch (err) {
      toast.error(err.message || "Failed to submit approval");
    }
  }, []);

  const cancelTask = useCallback(async (taskId) => {
    try {
      await maxBackend.cancelTask(taskId);
      toast("Task cancelled", { icon: "⏹️" });
    } catch (err) {
      toast.error(err.message || "Could not cancel task");
    }
  }, []);

  return (
    <UIContext.Provider
      value={{
        sidebarOpen,
        toggleSidebar,
        setSidebarOpen,
        activityOpen,
        toggleActivity,
        setActivityOpen,
        theme,
        toggleTheme,
        applyTheme,
        backendUrl: getBackendUrl(),
        backendStatus,
        wsConnected,
        emergencyStop,
        emergencyReason,
        triggerEmergencyStop,
        devicesCount,
        activeTask,
        setActiveTask,
        pendingApproval,
        resolveApproval,
        cancelTask,
        recentTasks,
        systemMetrics,
        refreshSystemSnapshot,
      }}
    >
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) {
    throw new Error("useUI must be used inside UIProvider");
  }
  return ctx;
}
