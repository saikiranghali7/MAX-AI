import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import * as Speech from "expo-speech";
import * as Haptics from "expo-haptics";
import { Alert, Platform } from "react-native";
import { detectDefaultBackendUrl, maxApi } from "../services/api";

export interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  taskStatus?: string;
  stepsCount?: number;
}

export interface TaskStep {
  title: string;
  tool_name: string;
  status: string;
  observation?: string;
  verified?: boolean;
  error?: string;
}

export interface AgentTask {
  id: string;
  user_command: string;
  intent?: string;
  status: string;
  risk_level: string;
  duration_ms?: number;
  error?: string;
  steps: TaskStep[];
}

export interface PendingApproval {
  task_id: string;
  step_index: number;
  title: string;
  tool_name: string;
  risk_level: string;
  args: Record<string, unknown>;
}

interface MaxContextValue {
  backendUrl: string;
  deviceToken: string;
  deviceName: string;
  paired: boolean;
  connected: boolean;
  wsConnected: boolean;
  emergencyStop: boolean;
  autoTTS: boolean;
  setAutoTTS: (v: boolean) => void;
  speaking: boolean;
  speak: (text: string) => void;
  stopSpeech: () => void;
  messages: ChatMsg[];
  loading: boolean;
  tasks: AgentTask[];
  pendingApproval: PendingApproval | null;
  notifications: { id: string; title: string; body: string }[];
  configureConnection: (url: string, token?: string) => void;
  pairWithCode: (url: string, code: string, name: string) => Promise<void>;
  sendCommand: (text: string) => Promise<void>;
  refreshTasks: () => Promise<void>;
  resolveApproval: (taskId: string, approved: boolean) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;
  toggleEmergencyStop: () => Promise<void>;
}

const MaxContext = createContext<MaxContextValue | null>(null);

export function MaxProvider({ children }: { children: React.ReactNode }) {
  const [backendUrl, setBackendUrl] = useState(() => detectDefaultBackendUrl());
  const [deviceToken, setDeviceToken] = useState("");
  const [deviceName, setDeviceName] = useState("MAX Android Companion");
  const [connected, setConnected] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [emergencyStop, setEmergencyStop] = useState(false);
  const [autoTTS, setAutoTTS] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(
    null
  );
  const [notifications, setNotifications] = useState<
    { id: string; title: string; body: string }[]
  >([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopSpeech = useCallback(() => {
    Speech.stop();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      const clean = text
        .replace(/```[\s\S]*?```/g, " code block ")
        .replace(/[*_#`>]/g, "")
        .trim();
      if (!clean) return;
      Speech.stop();
      setSpeaking(true);
      Speech.speak(clean.slice(0, 1200), {
        rate: 1.02,
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
    },
    []
  );

  const refreshTasks = useCallback(async () => {
    try {
      const res = await maxApi.listTasks(25);
      setTasks(res.tasks || []);
    } catch {
      // ignore if not paired or offline
    }
  }, []);

  const checkHealth = useCallback(async () => {
    try {
      const h = await maxApi.health();
      setConnected(true);
      setEmergencyStop(Boolean(h.emergency_stop));
    } catch {
      setConnected(false);
    }
  }, []);

  const connectWebSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    try {
      const ws = new WebSocket(maxApi.getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          const { event, data } = parsed;
          if (event === "approval_required") {
            setPendingApproval(data);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          } else if (
            event === "task_completed" ||
            event === "task_failed" ||
            event === "task_cancelled"
          ) {
            setPendingApproval((curr) =>
              curr && curr.task_id === data.task_id ? null : curr
            );
            refreshTasks();
          } else if (event === "mobile_notification") {
            setNotifications((prev) => [
              { id: String(Date.now()), title: data.title, body: data.body },
              ...prev.slice(0, 9),
            ]);
            if (Platform.OS !== "web") {
              Alert.alert(data.title || "MAX AI", data.body || "");
            }
          } else if (event === "emergency_stop") {
            setEmergencyStop(Boolean(data.stopped));
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        reconnectRef.current = setTimeout(connectWebSocket, 5000);
      };
      ws.onerror = () => ws.close();
    } catch {
      reconnectRef.current = setTimeout(connectWebSocket, 6000);
    }
  }, [refreshTasks]);

  useEffect(() => {
    maxApi.setConfig(backendUrl, deviceToken);
    checkHealth();
    connectWebSocket();
    const timer = setInterval(() => {
      checkHealth();
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 15000);
    return () => {
      clearInterval(timer);
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [backendUrl, deviceToken, checkHealth, connectWebSocket]);

  const configureConnection = useCallback((url: string, token?: string) => {
    const clean = url.trim().replace(/\/+$/, "");
    setBackendUrl(clean);
    if (token !== undefined) setDeviceToken(token.trim());
    maxApi.setConfig(clean, token);
  }, []);

  const pairWithCode = useCallback(
    async (url: string, code: string, name: string) => {
      const cleanUrl = url.trim().replace(/\/+$/, "");
      maxApi.setConfig(cleanUrl);
      const res = await maxApi.pairDevice(code, name);
      setBackendUrl(cleanUrl);
      setDeviceName(res.device?.name || name);
      setDeviceToken(res.device_token || "");
      setConnected(true);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refreshTasks();
    },
    [refreshTasks]
  );

  const sendCommand = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || loading) return;

      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, role: "user", content: clean },
      ]);
      setLoading(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      try {
        const res = await maxApi.askMAX(clean, conversationId);
        if (res.conversation_id) setConversationId(res.conversation_id);
        const reply = res.reply || "Completed.";
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: "assistant",
            content: reply,
            taskStatus: res.task?.status,
            stepsCount: res.task?.steps?.length || 0,
          },
        ]);
        if (autoTTS) speak(reply);
        refreshTasks();
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } }; message?: string })
            ?.response?.data?.detail ||
          (err as { message?: string })?.message ||
          "Could not reach MAX backend.";
        setMessages((prev) => [
          ...prev,
          { id: `e_${Date.now()}`, role: "assistant", content: `Error: ${msg}` },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, conversationId, autoTTS, speak, refreshTasks]
  );

  const resolveApproval = useCallback(
    async (taskId: string, approved: boolean) => {
      await maxApi.approveTask(taskId, approved);
      setPendingApproval(null);
      refreshTasks();
    },
    [refreshTasks]
  );

  const cancelTask = useCallback(
    async (taskId: string) => {
      await maxApi.cancelTask(taskId);
      refreshTasks();
    },
    [refreshTasks]
  );

  const toggleEmergencyStop = useCallback(async () => {
    if (emergencyStop) {
      await maxApi.resetEmergencyStop();
      setEmergencyStop(false);
    } else {
      await maxApi.emergencyStop();
      setEmergencyStop(true);
    }
  }, [emergencyStop]);

  return (
    <MaxContext.Provider
      value={{
        backendUrl,
        deviceToken,
        deviceName,
        paired: Boolean(deviceToken),
        connected,
        wsConnected,
        emergencyStop,
        autoTTS,
        setAutoTTS,
        speaking,
        speak,
        stopSpeech,
        messages,
        loading,
        tasks,
        pendingApproval,
        notifications,
        configureConnection,
        pairWithCode,
        sendCommand,
        refreshTasks,
        resolveApproval,
        cancelTask,
        toggleEmergencyStop,
      }}
    >
      {children}
    </MaxContext.Provider>
  );
}

export function useMax() {
  const ctx = useContext(MaxContext);
  if (!ctx) throw new Error("useMax must be used inside MaxProvider");
  return ctx;
}
