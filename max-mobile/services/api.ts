import axios from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";

export function detectDefaultBackendUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `http://${window.location.hostname || "127.0.0.1"}:8001`;
  }
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const ip = hostUri.split(":")[0];
    if (ip) return `http://${ip}:8001`;
  }
  return "http://127.0.0.1:8001";
}

class MaxApiClient {
  private baseUrl: string = detectDefaultBackendUrl();
  private token: string = "";

  setConfig(baseUrl: string, token?: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    if (token !== undefined) {
      this.token = token.trim();
    }
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getToken(): string {
    return this.token;
  }

  getWsUrl(): string {
    const wsBase = this.baseUrl.replace(/^http/i, "ws");
    const qp = this.token
      ? `client=mobile&token=${encodeURIComponent(this.token)}`
      : "client=mobile";
    return `${wsBase}/ws?${qp}`;
  }

  private headers() {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.token) {
      h["X-MAX-Token"] = this.token;
    }
    return h;
  }

  async health() {
    const res = await axios.get(`${this.baseUrl}/api/system/health`, {
      timeout: 5000,
    });
    return res.data;
  }

  async pairDevice(pairingCode: string, deviceName: string) {
    const res = await axios.post(
      `${this.baseUrl}/api/devices/pair`,
      {
        pairing_code: pairingCode.trim(),
        device_name: deviceName.trim() || "MAX Android Companion",
        platform: Platform.OS,
        capabilities: ["chat", "voice", "tts", "notifications", "calls", "contacts"],
      },
      { timeout: 10000 }
    );
    if (res.data?.device_token) {
      this.token = res.data.device_token;
    }
    return res.data;
  }

  async askMAX(message: string, conversationId?: string | null) {
    const res = await axios.post(
      `${this.baseUrl}/api/chat`,
      {
        message,
        conversation_id: conversationId || null,
        source: "mobile",
      },
      { headers: this.headers(), timeout: 60000 }
    );
    return res.data;
  }

  async listTasks(limit = 30) {
    const res = await axios.get(`${this.baseUrl}/api/tasks?limit=${limit}`, {
      headers: this.headers(),
      timeout: 10000,
    });
    return res.data;
  }

  async approveTask(taskId: string, approved: boolean) {
    const res = await axios.post(
      `${this.baseUrl}/api/tasks/${taskId}/approve`,
      { approved },
      { headers: this.headers(), timeout: 10000 }
    );
    return res.data;
  }

  async cancelTask(taskId: string) {
    const res = await axios.post(
      `${this.baseUrl}/api/tasks/${taskId}/cancel`,
      {},
      { headers: this.headers(), timeout: 10000 }
    );
    return res.data;
  }

  async systemMetrics() {
    const res = await axios.get(`${this.baseUrl}/api/system/metrics`, {
      headers: this.headers(),
      timeout: 10000,
    });
    return res.data;
  }

  async executeTool(toolName: string, args: Record<string, unknown> = {}, confirmed = false) {
    const res = await axios.post(
      `${this.baseUrl}/api/tools/execute`,
      { tool_name: toolName, args, confirmed },
      { headers: this.headers(), timeout: 20000 }
    );
    return res.data;
  }

  async emergencyStop(reason = "Triggered from MAX Mobile") {
    const res = await axios.post(
      `${this.baseUrl}/api/system/emergency-stop`,
      { reason },
      { headers: this.headers(), timeout: 8000 }
    );
    return res.data;
  }

  async resetEmergencyStop() {
    const res = await axios.post(
      `${this.baseUrl}/api/system/reset-stop`,
      {},
      { headers: this.headers(), timeout: 8000 }
    );
    return res.data;
  }
}

export const maxApi = new MaxApiClient();
