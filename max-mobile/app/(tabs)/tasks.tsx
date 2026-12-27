import React, { useEffect } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useMax } from "../../context/MaxContext";

export default function TasksScreen() {
  const { tasks, refreshTasks, resolveApproval, cancelTask } = useMax();
  const [refreshing, setRefreshing] = React.useState(false);

  useEffect(() => {
    refreshTasks();
  }, [refreshTasks]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshTasks();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Task History</Text>
        <Text style={styles.sub}>Live agent tasks synced from Windows backend</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />
        }
      >
        {tasks.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              No tasks synced yet. Pair your device in the Devices tab or send a command.
            </Text>
          </View>
        ) : (
          tasks.map((task) => {
            const active = ["planning", "running", "awaiting_approval"].includes(
              task.status
            );
            return (
              <View key={task.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.badge}>{task.status.toUpperCase()}</Text>
                  <Text style={styles.risk}>{task.risk_level} RISK</Text>
                </View>
                <Text style={styles.cmd}>{task.user_command}</Text>
                <Text style={styles.meta}>
                  Intent: {task.intent || "general"} • Steps: {task.steps?.length || 0}
                  {task.duration_ms != null
                    ? ` • ${(task.duration_ms / 1000).toFixed(1)}s`
                    : ""}
                </Text>

                {task.status === "awaiting_approval" && (
                  <View style={styles.btnRow}>
                    <Pressable
                      onPress={() => resolveApproval(task.id, true)}
                      style={[styles.btn, { backgroundColor: "#10b981" }]}
                    >
                      <Text style={styles.btnText}>Approve</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => resolveApproval(task.id, false)}
                      style={[styles.btn, { backgroundColor: "#ef4444" }]}
                    >
                      <Text style={styles.btnText}>Reject</Text>
                    </Pressable>
                  </View>
                )}

                {active && task.status !== "awaiting_approval" && (
                  <Pressable
                    onPress={() => cancelTask(task.id)}
                    style={[styles.btn, { backgroundColor: "#ef4444", marginTop: 8 }]}
                  >
                    <Text style={styles.btnText}>Cancel Task</Text>
                  </Pressable>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#07090f" },
  header: {
    paddingTop: 50,
    paddingBottom: 14,
    paddingHorizontal: 18,
    backgroundColor: "#0e121d",
    borderBottomWidth: 1,
    borderBottomColor: "#1f2937",
  },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 12, marginTop: 2 },
  list: { padding: 16, gap: 12 },
  empty: {
    padding: 28,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    alignItems: "center",
  },
  emptyText: { color: "#94a3b8", textAlign: "center", fontSize: 13 },
  card: {
    backgroundColor: "#121726",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 14,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between" },
  badge: { color: "#60a5fa", fontSize: 11, fontWeight: "800" },
  risk: { color: "#94a3b8", fontSize: 11, fontWeight: "700" },
  cmd: { color: "#f8fafc", fontSize: 14, fontWeight: "600" },
  meta: { color: "#94a3b8", fontSize: 12 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  btn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 12 },
});
