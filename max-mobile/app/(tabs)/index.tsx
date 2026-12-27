import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMax } from "../../context/MaxContext";

const SUGGESTIONS = [
  "Check my Windows system health",
  "Capture a desktop screenshot",
  "Find duplicates in Downloads",
  "Search the web for today's AI news",
];

export default function AssistantScreen() {
  const {
    connected,
    wsConnected,
    paired,
    emergencyStop,
    autoTTS,
    setAutoTTS,
    speaking,
    stopSpeech,
    messages,
    loading,
    pendingApproval,
    resolveApproval,
    sendCommand,
  } = useMax();

  const [input, setInput] = useState("");
  const scrollRef = useRef<ScrollView>(null);

  const handleSend = () => {
    if (!input.trim() || loading) return;
    const cmd = input.trim();
    setInput("");
    sendCommand(cmd);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>MAX AI</Text>
          <Text style={styles.subtitle}>
            {paired ? "Paired Companion" : "Pair in Devices tab"}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {speaking && (
            <Pressable onPress={stopSpeech} style={styles.stopSpeakBtn}>
              <Ionicons name="volume-mute" size={14} color="#fca5a5" />
              <Text style={styles.stopSpeakText}>Stop</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => setAutoTTS(!autoTTS)}
            style={styles.iconPill}
          >
            <Ionicons
              name={autoTTS ? "volume-high" : "volume-off"}
              size={16}
              color={autoTTS ? "#60a5fa" : "#71717a"}
            />
          </Pressable>

          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: emergencyStop
                    ? "#ef4444"
                    : connected
                    ? wsConnected
                      ? "#22c55e"
                      : "#3b82f6"
                    : "#f59e0b",
                },
              ]}
            />
            <Text style={styles.statusText}>
              {emergencyStop
                ? "E-Stop"
                : connected
                ? wsConnected
                  ? "Live WS"
                  : "Online"
                : "Offline"}
            </Text>
          </View>
        </View>
      </View>

      {/* High-Risk Approval Banner */}
      {pendingApproval && (
        <View style={styles.approvalCard}>
          <Text style={styles.approvalTitle}>
            🛡️ Approval Required ({pendingApproval.risk_level})
          </Text>
          <Text style={styles.approvalBody}>
            {pendingApproval.title} ({pendingApproval.tool_name})
          </Text>
          <View style={styles.approvalRow}>
            <Pressable
              onPress={() => resolveApproval(pendingApproval.task_id, true)}
              style={[styles.approvalBtn, { backgroundColor: "#10b981" }]}
            >
              <Text style={styles.approvalBtnText}>Approve</Text>
            </Pressable>
            <Pressable
              onPress={() => resolveApproval(pendingApproval.task_id, false)}
              style={[styles.approvalBtn, { backgroundColor: "#3f3f46" }]}
            >
              <Text style={styles.approvalBtnText}>Reject</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Conversation / Empty Hero */}
      <ScrollView
        ref={scrollRef}
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
      >
        {messages.length === 0 ? (
          <>
            <View style={styles.welcome}>
              <View style={styles.orb}>
                <Ionicons name="sparkles" size={34} color="#fff" />
              </View>
              <Text style={styles.title}>Command MAX</Text>
              <Text style={styles.description}>
                Send instructions from your phone to control your Windows desktop, inspect files, or search the web autonomously.
              </Text>
            </View>

            <View style={styles.suggestions}>
              {SUGGESTIONS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => sendCommand(s)}
                  style={({ pressed }) => [
                    styles.suggestion,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.suggestionText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          messages.map((item) => (
            <View
              key={item.id}
              style={[
                styles.messageBubble,
                item.role === "user" ? styles.userBubble : styles.aiBubble,
              ]}
            >
              {item.role === "assistant" && item.stepsCount ? (
                <Text style={styles.metaBadge}>
                  ⚡ {item.stepsCount} tool step(s) • {item.taskStatus || "done"}
                </Text>
              ) : null}
              <Text style={styles.messageText}>{item.content}</Text>
            </View>
          ))
        )}

        {loading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#3b82f6" />
            <Text style={styles.loadingText}>MAX is executing...</Text>
          </View>
        )}
      </ScrollView>

      {/* Composer */}
      <View style={styles.inputArea}>
        <View style={styles.inputBox}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Instruct MAX AI..."
            placeholderTextColor="#71717a"
            multiline
            style={styles.input}
            editable={!loading}
          />
          <Pressable
            onPress={handleSend}
            disabled={loading || !input.trim()}
            style={({ pressed }) => [
              styles.sendButton,
              (!input.trim() || loading) && styles.sendDisabled,
              pressed && styles.sendPressed,
            ]}
          >
            <Ionicons name="send" size={18} color="#fff" />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#07090f" },
  header: {
    paddingTop: 48,
    paddingBottom: 14,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#1f2937",
    backgroundColor: "#0e121d",
  },
  logo: { color: "#60a5fa", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconPill: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: "#181f30",
  },
  stopSpeakBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "rgba(239,68,68,0.2)",
  },
  stopSpeakText: { color: "#fca5a5", fontSize: 11, fontWeight: "700" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#181f30",
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: "#cbd5e1", fontSize: 11, fontWeight: "600" },
  approvalCard: {
    margin: 12,
    marginBottom: 0,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "rgba(245,158,11,0.14)",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.45)",
  },
  approvalTitle: { color: "#fcd34d", fontWeight: "700", fontSize: 13 },
  approvalBody: { color: "#e2e8f0", fontSize: 12, marginTop: 4 },
  approvalRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  approvalBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: "center",
  },
  approvalBtnText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  content: { flex: 1 },
  contentContainer: { padding: 16, paddingBottom: 24, gap: 10 },
  welcome: { alignItems: "center", marginTop: 28, marginBottom: 12 },
  orb: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: { color: "#fff", fontSize: 28, fontWeight: "800" },
  description: {
    color: "#94a3b8",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 320,
  },
  suggestions: { marginTop: 16, gap: 10 },
  suggestion: {
    backgroundColor: "#121726",
    borderWidth: 1,
    borderColor: "#1e293b",
    borderRadius: 14,
    padding: 15,
  },
  pressed: { backgroundColor: "#1e293b" },
  suggestionText: { color: "#e2e8f0", fontSize: 14, fontWeight: "500" },
  messageBubble: {
    maxWidth: "88%",
    borderRadius: 18,
    padding: 14,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#2563eb",
  },
  aiBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#121726",
    borderWidth: 1,
    borderColor: "#1e293b",
  },
  metaBadge: {
    color: "#60a5fa",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 4,
  },
  messageText: { color: "#f8fafc", fontSize: 15, lineHeight: 21 },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },
  loadingText: { color: "#94a3b8", fontSize: 13 },
  inputArea: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "#1f2937",
    backgroundColor: "#0e121d",
  },
  inputBox: {
    minHeight: 52,
    maxHeight: 120,
    backgroundColor: "#141a29",
    borderWidth: 1,
    borderColor: "#2b364f",
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "flex-end",
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 6,
  },
  input: {
    flex: 1,
    color: "#ffffff",
    fontSize: 15,
    maxHeight: 96,
    paddingVertical: 8,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  sendPressed: { backgroundColor: "#1d4ed8" },
  sendDisabled: { backgroundColor: "#334155" },
});
