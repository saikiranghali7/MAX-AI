import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMax } from "../../context/MaxContext";

export default function DevicesSettingsScreen() {
  const {
    backendUrl,
    deviceToken,
    deviceName,
    paired,
    connected,
    wsConnected,
    autoTTS,
    setAutoTTS,
    notifications,
    configureConnection,
    pairWithCode,
  } = useMax();

  const [urlInput, setUrlInput] = useState(backendUrl);
  const [codeInput, setCodeInput] = useState("");
  const [nameInput, setNameInput] = useState(deviceName);
  const [pairing, setPairing] = useState(false);

  const handlePair = async () => {
    if (!codeInput.trim()) {
      Alert.alert(
        "Pairing Code Required",
        "Open MAX AI Web Dashboard → Connected Devices → Generate Pairing Code."
      );
      return;
    }
    setPairing(true);
    try {
      await pairWithCode(urlInput, codeInput, nameInput);
      setCodeInput("");
      Alert.alert("Paired!", "Device securely paired with MAX Windows Agent.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } }; message?: string })
          ?.response?.data?.detail ||
        (err as { message?: string })?.message ||
        "Pairing failed";
      Alert.alert("Pairing Failed", msg);
    } finally {
      setPairing(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Device Pairing & Settings</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Connection Status</Text>
        <Text style={styles.rowText}>
          Backend: {connected ? "🟢 Reachable" : "🔴 Unreachable"}
        </Text>
        <Text style={styles.rowText}>
          WebSocket: {wsConnected ? "🟢 Connected" : "🟡 Reconnecting"}
        </Text>
        <Text style={styles.rowText}>
          Pairing: {paired ? `🟢 Paired (${deviceName})` : "⚪ Not paired"}
        </Text>
        {deviceToken ? (
          <Text style={styles.tokenPreview}>
            Token: {deviceToken.slice(0, 14)}••••
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Pair with Windows Agent</Text>
        <Text style={styles.label}>Backend URL (use PC LAN IP on physical Android)</Text>
        <TextInput
          value={urlInput}
          onChangeText={setUrlInput}
          autoCapitalize="none"
          placeholder="http://192.168.1.10:8000"
          placeholderTextColor="#71717a"
          style={styles.input}
        />

        <Text style={styles.label}>Device Name</Text>
        <TextInput
          value={nameInput}
          onChangeText={setNameInput}
          placeholder="My Android Phone"
          placeholderTextColor="#71717a"
          style={styles.input}
        />

        <Text style={styles.label}>6-Digit Pairing Code</Text>
        <TextInput
          value={codeInput}
          onChangeText={setCodeInput}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
          placeholderTextColor="#71717a"
          style={styles.input}
        />

        <View style={styles.btnRow}>
          <Pressable
            onPress={() => {
              configureConnection(urlInput);
              Alert.alert("Saved", "Backend URL updated.");
            }}
            style={[styles.btn, { backgroundColor: "#334155" }]}
          >
            <Text style={styles.btnText}>Save URL</Text>
          </Pressable>
          <Pressable
            disabled={pairing}
            onPress={handlePair}
            style={[styles.btn, { backgroundColor: "#2563eb" }]}
          >
            <Text style={styles.btnText}>
              {pairing ? "Pairing..." : "Pair Device"}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.switchRow}>
          <Text style={styles.cardTitle}>Auto-Speak AI Replies (TTS)</Text>
          <Switch value={autoTTS} onValueChange={setAutoTTS} />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Notifications ({notifications.length})</Text>
        {notifications.length === 0 ? (
          <Text style={styles.helper}>No desktop notifications received yet.</Text>
        ) : (
          notifications.map((n) => (
            <View key={n.id} style={styles.notifItem}>
              <Text style={styles.notifTitle}>{n.title}</Text>
              <Text style={styles.helper}>{n.body}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#07090f" },
  content: { padding: 16, paddingTop: 50, gap: 14 },
  title: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 4 },
  card: {
    backgroundColor: "#121726",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 16,
    gap: 8,
  },
  cardTitle: { color: "#f8fafc", fontSize: 15, fontWeight: "700" },
  rowText: { color: "#cbd5e1", fontSize: 13 },
  tokenPreview: { color: "#38bdf8", fontSize: 11, fontFamily: "monospace" },
  label: { color: "#94a3b8", fontSize: 12, marginTop: 4 },
  input: {
    backgroundColor: "#0b0f1a",
    borderWidth: 1,
    borderColor: "#2b364f",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#fff",
    fontSize: 14,
  },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  helper: { color: "#94a3b8", fontSize: 12 },
  notifItem: {
    backgroundColor: "#0b0f1a",
    padding: 10,
    borderRadius: 10,
  },
  notifTitle: { color: "#60a5fa", fontWeight: "700", fontSize: 12 },
});
