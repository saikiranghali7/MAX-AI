"use client";

const DEFAULT_BACKEND_URL =
  process.env.NEXT_PUBLIC_MAX_BACKEND_URL || "http://127.0.0.1:8001";

export function getBackendUrl() {
  if (typeof window !== "undefined") {
    return localStorage.getItem("max-ai-backend-url") || DEFAULT_BACKEND_URL;
  }
  return DEFAULT_BACKEND_URL;
}

export function setStoredBackendUrl(url) {
  if (typeof window !== "undefined") {
    localStorage.setItem("max-ai-backend-url", url.replace(/\/+$/, ""));
  }
}

export function getStoredToken() {
  if (typeof window !== "undefined") {
    return localStorage.getItem("max-ai-api-token") || "";
  }
  return "";
}

export function setStoredToken(token) {
  if (typeof window !== "undefined") {
    localStorage.setItem("max-ai-api-token", token.trim());
  }
}

export function getWsUrl() {
  const base = getBackendUrl().replace(/^http/i, "ws");
  const token = getStoredToken();
  const qp = new URLSearchParams({ client: "web" });
  if (token) qp.set("token", token);
  return `${base}/ws?${qp.toString()}`;
}

async function apiFetch(path, options = {}) {
  const url = `${getBackendUrl()}${path}`;
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) {
    headers["X-MAX-Token"] = token;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const maxBackend = {
  health: () => apiFetch("/api/system/health"),
  integrations: () => apiFetch("/api/system/integrations"),
  metrics: () => apiFetch("/api/system/metrics"),
  windows: () => apiFetch("/api/system/windows"),
  auditLogs: (limit = 100) => apiFetch(`/api/system/audit?limit=${limit}`),
  emergencyStop: (reason = "User triggered emergency stop") =>
    apiFetch("/api/system/emergency-stop", {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  resetEmergencyStop: () =>
    apiFetch("/api/system/reset-stop", { method: "POST" }),

  chat: ({ message, conversationId, source = "web", attachmentText, attachmentName, signal }) =>
    apiFetch("/api/chat", {
      method: "POST",
      signal,
      body: JSON.stringify({
        message,
        conversation_id: conversationId,
        source,
        attachment_text: attachmentText || null,
        attachment_name: attachmentName || null,
      }),
    }),

  listConversations: () => apiFetch("/api/conversations"),
  getConversation: (id) => apiFetch(`/api/conversations/${id}`),
  createConversation: (title = "New Chat") =>
    apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  renameConversation: (id, title) =>
    apiFetch(`/api/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id) =>
    apiFetch(`/api/conversations/${id}`, { method: "DELETE" }),

  listTasks: (status = "all", limit = 50) =>
    apiFetch(`/api/tasks?status=${encodeURIComponent(status)}&limit=${limit}`),
  getTask: (id) => apiFetch(`/api/tasks/${id}`),
  approveTask: (id, approved) =>
    apiFetch(`/api/tasks/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ approved }),
    }),
  cancelTask: (id) => apiFetch(`/api/tasks/${id}/cancel`, { method: "POST" }),
  resumeTask: (id) => apiFetch(`/api/tasks/${id}/resume`, { method: "POST" }),

  listTools: () => apiFetch("/api/tools"),
  executeTool: (toolName, args = {}, confirmed = false) =>
    apiFetch("/api/tools/execute", {
      method: "POST",
      body: JSON.stringify({ tool_name: toolName, args, confirmed }),
    }),

  listDevices: () => apiFetch("/api/devices"),
  createPairingCode: (label = "Android Companion") =>
    apiFetch("/api/devices/pairing-code", {
      method: "POST",
      body: JSON.stringify({ label }),
    }),
  pingDevice: (id) => apiFetch(`/api/devices/${id}/ping`, { method: "POST" }),
  sendDeviceCommand: (id, command) =>
    apiFetch(`/api/devices/${id}/command`, {
      method: "POST",
      body: JSON.stringify({ command }),
    }),
  deleteDevice: (id) => apiFetch(`/api/devices/${id}`, { method: "DELETE" }),

  listMemory: (category = "all") =>
    apiFetch(`/api/memory?category=${encodeURIComponent(category)}`),
  upsertMemory: (item) =>
    apiFetch("/api/memory", {
      method: "POST",
      body: JSON.stringify(item),
    }),
  deleteMemory: (id) => apiFetch(`/api/memory/${id}`, { method: "DELETE" }),

  getPreferences: () => apiFetch("/api/preferences"),
  updatePreferences: (preferences) =>
    apiFetch("/api/preferences", {
      method: "PUT",
      body: JSON.stringify({ preferences }),
    }),

  listAutomations: () => apiFetch("/api/automations"),
  createAutomation: (payload) =>
    apiFetch("/api/automations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runAutomation: (id) =>
    apiFetch(`/api/automations/${id}/run`, { method: "POST" }),
  deleteAutomation: (id) =>
    apiFetch(`/api/automations/${id}`, { method: "DELETE" }),

  listVoices: () => apiFetch("/api/voice/voices"),
  synthesizeSpeech: (text, voice = "en-US-AriaNeural", rate = 1.05) =>
    apiFetch("/api/voice/tts", {
      method: "POST",
      body: JSON.stringify({ text, voice, rate }),
    }),

  uploadFileBase64: (filename, contentBase64) =>
    apiFetch("/api/files/upload", {
      method: "POST",
      body: JSON.stringify({ filename, content_base64: contentBase64 }),
    }),
};
