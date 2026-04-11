import * as FileSystem from "expo-file-system/legacy";
import * as Notifications from "expo-notifications";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function Index() {
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [isLocked, setIsLocked] = useState(true);
  const [showEntryPrompt, setShowEntryPrompt] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [isProductive, setIsProductive] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const lastBoundaryRef = useRef<number | null>(null);
  const notificationPermissionGrantedRef = useRef(false);

  const formatSeconds = useCallback((seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }, []);

  const getPstTimeParts = useCallback((date: Date) => {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = formatter.formatToParts(date);

    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
    const second = Number(parts.find((part) => part.type === "second")?.value ?? "0");
    return { hour, minute, second };
  }, []);

  const inActiveWindow = useCallback((hour: number) => {
    return hour >= 7 && hour < 24;
  }, []);

  const getPstDateAndTime = useCallback((now: Date) => {
    const dateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    const timeStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(now);
    return { dateStr, timeStr };
  }, []);

  const escapeCsvField = useCallback((value: string) => {
    const escaped = value.replace(/"/g, "\"\"");
    return `"${escaped}"`;
  }, []);

  const buildCsvLine = useCallback(
    (dateStr: string, timeStr: string, entry: string, productive: boolean) => {
      const productiveLabel = productive ? "yes" : "no";
      return `${escapeCsvField(dateStr)},${escapeCsvField(timeStr)},${escapeCsvField(entry)},${escapeCsvField(productiveLabel)}\n`;
    },
    [escapeCsvField],
  );

  const saveEntry = useCallback(async () => {
    const text = userInput.trim();
    if (!text) {
      Alert.alert("Entry Required", "Please write something before saving.");
      return;
    }

    try {
      setIsSending(true);
      const now = new Date();
      const { dateStr, timeStr } = getPstDateAndTime(now);
      const filePath = `${FileSystem.documentDirectory}wdid-log.csv`;
      const fileInfo = await FileSystem.getInfoAsync(filePath);
      const line = buildCsvLine(dateStr, timeStr, text, isProductive);
      const dataRow = line.replace(/\r?\n$/, "");
      const csvForShare = `date,time,entry,productive\n${dataRow}`;

      if (!fileInfo.exists) {
        await FileSystem.writeAsStringAsync(filePath, `date,time,entry,productive\n${line}`, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      } else {
        const existingContent = await FileSystem.readAsStringAsync(filePath, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        await FileSystem.writeAsStringAsync(filePath, `${existingContent}${line}`, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      try {
        await Share.share({
          message: `${csvForShare}\n`,
          title: "WDID entry (CSV)",
        });
      } catch (shareError) {
        console.error("Share failed", shareError);
      }

      setUserInput("");
      setIsProductive(false);
      setShowEntryPrompt(false);
      Alert.alert("Saved", "Logged as CSV (PST). Use the share sheet to open in Numbers, save to Files, or a Shortcut.");
    } catch (error) {
      console.error("Failed to save entry", error);
      Alert.alert("Save Failed", "Could not save the entry. Please try again.");
    } finally {
      setIsSending(false);
    }
  }, [userInput, isProductive, getPstDateAndTime, buildCsvLine]);

  const notifyEntryPrompt = useCallback(async () => {
    if (!notificationPermissionGrantedRef.current) {
      return;
    }

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Check-in time",
          body: "What did you do? Add your update now.",
          sound: true,
        },
        trigger: null,
      });
    } catch (error) {
      console.error("Failed to schedule notification", error);
    }
  }, []);

  useEffect(() => {
    const setupNotifications = async () => {
      try {
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "default",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#FF231F7C",
          });
        }

        const existing = await Notifications.getPermissionsAsync();
        let finalStatus = existing.status;
        if (finalStatus !== "granted") {
          const requested = await Notifications.requestPermissionsAsync();
          finalStatus = requested.status;
        }

        notificationPermissionGrantedRef.current = finalStatus === "granted";
      } catch (error) {
        console.error("Failed to configure notifications", error);
      }
    };

    setupNotifications();
  }, []);

  useEffect(() => {
    if (showEntryPrompt) {
      setIsProductive(false);
    }
  }, [showEntryPrompt]);

  useEffect(() => {
    const updateTimer = () => {
      const now = new Date();
      const { hour, minute, second } = getPstTimeParts(now);

      if (!inActiveWindow(hour)) {
        setIsLocked(true);
        setShowEntryPrompt(false);
        setSecondsLeft(15 * 60);
        lastBoundaryRef.current = null;
        return;
      }

      setIsLocked(false);
      const totalSeconds = hour * 3600 + minute * 60 + second;
      const startSeconds = 7 * 3600;
      const elapsedFromStart = totalSeconds - startSeconds;
      const cycleLength = 15 * 60;
      const secondsIntoCycle = ((elapsedFromStart % cycleLength) + cycleLength) % cycleLength;
      const secondsRemaining = secondsIntoCycle === 0 ? cycleLength : cycleLength - secondsIntoCycle;
      const boundaryIndex = Math.floor(elapsedFromStart / cycleLength);

      setSecondsLeft(secondsRemaining);

      // Every new cycle after 7:00 AM completion asks for an entry.
      if (boundaryIndex > 0 && secondsIntoCycle === 0 && lastBoundaryRef.current !== boundaryIndex) {
        setShowEntryPrompt(true);
        notifyEntryPrompt();
      }
      lastBoundaryRef.current = boundaryIndex;
    };

    const interval = setInterval(updateTimer, 1000);
    updateTimer();

    return () => clearInterval(interval);
  }, [getPstTimeParts, inActiveWindow, notifyEntryPrompt]);

  const timerLabel = useMemo(() => formatSeconds(secondsLeft), [formatSeconds, secondsLeft]);

  if (isLocked) {
    return (
      <View style={[styles.container, styles.lockedBackground]}>
        <Text style={styles.waiting}>Currently Offline</Text>
        <Text style={styles.subText}>Active daily from 7:00 AM to 9:00 PM PST</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.status}>Next check-in in</Text>
      <Text style={styles.timerText}>{timerLabel}</Text>
      <Text style={styles.subText}>Timer repeats every 15 minutes (PST)</Text>

      {showEntryPrompt ? (
        <View style={styles.inputContainer}>
          <Text style={styles.header}>What did you do?</Text>
          <TextInput
            style={styles.input}
            placeholder="Write your update..."
            value={userInput}
            onChangeText={setUserInput}
            editable={!isSending}
            multiline
          />
          <View style={styles.productiveRow}>
            <Text style={styles.productiveLabel}>Productive</Text>
            <Switch
              value={isProductive}
              onValueChange={setIsProductive}
              disabled={isSending}
              trackColor={{ false: "#ccc", true: "#99c9ff" }}
              thumbColor={isProductive ? "#007AFF" : "#f4f3f4"}
            />
          </View>
          <Text style={styles.csvHint}>
            Columns: date, time, entry, productive (yes/no) — PST. Share as CSV → Numbers, Files, or Shortcuts.
          </Text>
          <Pressable
            style={[styles.sendButton, (!userInput.trim() || isSending) && styles.sendButtonDisabled]}
            disabled={!userInput.trim() || isSending}
            onPress={saveEntry}
          >
            <Text style={styles.sendButtonText}>{isSending ? "Saving..." : "Save & share CSV"}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#fff" },
  lockedBackground: { backgroundColor: "#f2f2f2" },
  timerText: { fontSize: 60, fontWeight: "bold", color: "#007AFF" },
  status: { fontSize: 18, color: "#666", marginBottom: 10 },
  waiting: { fontSize: 24, fontWeight: "bold", color: "#999" },
  subText: { fontSize: 14, color: "#aaa", marginTop: 8 },
  header: { fontSize: 22, fontWeight: "600", marginBottom: 20 },
  inputContainer: {
    marginTop: 24,
    width: "88%",
    alignItems: "center",
    padding: 16,
    backgroundColor: "#F8FAFF",
    borderRadius: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: "#007AFF",
    width: "100%",
    minHeight: 90,
    fontSize: 18,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FFF",
  },
  productiveRow: {
    marginTop: 12,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  productiveLabel: { fontSize: 17, color: "#333" },
  csvHint: {
    marginTop: 10,
    fontSize: 12,
    color: "#888",
    textAlign: "center",
    lineHeight: 16,
    paddingHorizontal: 4,
  },
  sendButton: {
    marginTop: 14,
    backgroundColor: "#007AFF",
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  sendButtonText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },
});