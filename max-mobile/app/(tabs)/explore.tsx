import * as Contacts from "expo-contacts";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMax } from "../../context/MaxContext";
import { maxApi } from "../../services/api";

export default function ControlsScreen() {
  const { connected, paired, emergencyStop, toggleEmergencyStop } = useMax();
  const [metricsText, setMetricsText] = useState<string | null>(null);
  const [contactQuery, setContactQuery] = useState("");
  const [matchedContacts, setMatchedContacts] = useState<
    { name: string; phone: string }[]
  >([]);

  const fetchMetrics = async () => {
    if (!connected) {
      Alert.alert("Offline", "Connect to the Windows backend first.");
      return;
    }
    try {
      const res = await maxApi.systemMetrics();
      if (res.success && res.data) {
        const d = res.data;
        setMetricsText(
          `CPU: ${d.cpu_percent}% | RAM: ${d.memory_percent}% (${d.memory_used_gb}/${d.memory_total_gb} GB) | Disk: ${d.disk_percent}%`
        );
      }
    } catch (err: unknown) {
      Alert.alert("Error", (err as { message?: string })?.message || "Failed");
    }
  };

  const captureRemoteScreenshot = async () => {
    try {
      const res = await maxApi.executeTool("capture_screenshot", {});
      Alert.alert(
        res.success ? "Screenshot Captured" : "Failed",
        res.summary || res.error
      );
    } catch (err: unknown) {
      Alert.alert("Error", (err as { message?: string })?.message || "Failed");
    }
  };

  const searchAndroidContacts = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permission Required",
        "Contacts permission was denied. Enable Contacts access in Android settings to look up numbers."
      );
      return;
    }
    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.PhoneNumbers],
    });
    const q = contactQuery.trim().toLowerCase();
    const hits: { name: string; phone: string }[] = [];
    for (const c of data) {
      const phone = c.phoneNumbers?.[0]?.number;
      if (!phone) continue;
      if (!q || (c.name || "").toLowerCase().includes(q)) {
        hits.push({ name: c.name || "Unknown", phone });
      }
      if (hits.length >= 8) break;
    }
    setMatchedContacts(hits);
  };

  const callNumber = (name: string, phone: string) => {
    Alert.alert("Confirm Call", `Open Android Dialer for ${name} (${phone})?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Call",
        onPress: () => Linking.openURL(`tel:${phone}`),
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Desktop & Android Controls</Text>
        <Text style={styles.sub}>
          {paired
            ? "Authenticated remote bridge active"
            : "Pair device in Devices tab for remote Windows actions"}
        </Text>
      </View>

      {/* Remote Windows Controls */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Windows Desktop Remote</Text>
        <View style={styles.row}>
          <Pressable onPress={fetchMetrics} style={styles.actionBtn}>
            <Text style={styles.actionText}>Read CPU / RAM</Text>
          </Pressable>
          <Pressable onPress={captureRemoteScreenshot} style={styles.actionBtn}>
            <Text style={styles.actionText}>Screenshot PC</Text>
          </Pressable>
        </View>

        {metricsText && <Text style={styles.infoBox}>{metricsText}</Text>}

        <Pressable
          onPress={toggleEmergencyStop}
          style={[
            styles.eStopBtn,
            { backgroundColor: emergencyStop ? "#10b981" : "#dc2626" },
          ]}
        >
          <Text style={styles.actionText}>
            {emergencyStop
              ? "Reset Windows Emergency Stop"
              : "🛑 Emergency Stop Windows Agent"}
          </Text>
        </Pressable>
      </View>

      {/* Android Local Companion Controls */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Android Local Actions (With Consent)</Text>
        <Text style={styles.helper}>
          Search device contacts (requires Contacts permission) or launch URLs in the mobile browser.
        </Text>

        <View style={styles.searchRow}>
          <TextInput
            value={contactQuery}
            onChangeText={setContactQuery}
            placeholder="Contact name..."
            placeholderTextColor="#71717a"
            style={styles.input}
          />
          <Pressable onPress={searchAndroidContacts} style={styles.actionBtn}>
            <Text style={styles.actionText}>Find</Text>
          </Pressable>
        </View>

        {matchedContacts.map((c, idx) => (
          <Pressable
            key={idx}
            onPress={() => callNumber(c.name, c.phone)}
            style={styles.contactRow}
          >
            <Text style={styles.contactName}>{c.name}</Text>
            <Text style={styles.contactPhone}>{c.phone} • Call</Text>
          </Pressable>
        ))}

        <Pressable
          onPress={() => WebBrowser.openBrowserAsync("https://www.google.com")}
          style={[styles.actionBtn, { marginTop: 6 }]}
        >
          <Text style={styles.actionText}>Open Mobile Browser</Text>
        </Pressable>
      </View>

      {/* Android Accessibility Notice */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Android Accessibility Service</Text>
        <Text style={styles.helper}>
          Full cross-app Android UI automation requires building a native Android APK with an AccessibilityService module and explicit user opt-in in Android Settings → Accessibility → MAX AI Companion. In Expo Go, MAX safely provides voice/chat, Contacts lookup, Dialer handoff, Browser launch, and real-time WebSocket remote control of your Windows PC.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#07090f" },
  content: { padding: 16, paddingTop: 50, gap: 16 },
  header: { marginBottom: 4 },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 12, marginTop: 2 },
  card: {
    backgroundColor: "#121726",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 16,
    gap: 10,
  },
  cardTitle: { color: "#f8fafc", fontSize: 15, fontWeight: "700" },
  helper: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", gap: 10 },
  actionBtn: {
    flex: 1,
    backgroundColor: "#2563eb",
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  eStopBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  actionText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  infoBox: {
    backgroundColor: "#0b0f1a",
    padding: 10,
    borderRadius: 10,
    color: "#38bdf8",
    fontSize: 12,
  },
  searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    flex: 2,
    backgroundColor: "#0b0f1a",
    borderWidth: 1,
    borderColor: "#2b364f",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#fff",
    fontSize: 13,
  },
  contactRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#0b0f1a",
    padding: 12,
    borderRadius: 10,
  },
  contactName: { color: "#fff", fontWeight: "600", fontSize: 13 },
  contactPhone: { color: "#60a5fa", fontSize: 12, fontWeight: "600" },
});
