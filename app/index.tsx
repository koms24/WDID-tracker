import * as Notifications from "expo-notifications";
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

// Configure foreground notification behavior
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
  const [seconds, setSeconds] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [userInput, setUserInput] = useState("");

  // 1. Setup Permissions and Daily Notification
  useEffect(() => {
    const setupNotifications = async () => {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === "granted") {
        await Notifications.cancelAllScheduledNotificationsAsync();

        // Use CALENDAR trigger to allow 'second' property
        await Notifications.scheduleNotificationAsync({
          content: {
            title: "Morning Timer Finished! ⏰",
            body: "It's 7:00 AM PST. Open the app to enter your details.",
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
            hour: 7,
            minute: 0,
            second: 10,
            repeats: true,
          },
        });
      }
    };
    setupNotifications();
  }, []);

  // 2. The Time Logic Loop
  useEffect(() => {
    const checkTimeLogic = () => {
      const now = new Date();

      // Convert local system time to PST for comparison
      const pstString = now.toLocaleString("en-US", {
        timeZone: "America/Los_Angeles",
      });
      const pstNow = new Date(pstString);
      const currentHour = pstNow.getHours();

      // Lockout logic: Before 7 AM or after 10 PM (22:00) PST
      if (currentHour >= 22 || currentHour < 7) {
        setIsLocked(true);
        setSeconds(0);
        setIsFinished(false);
        return;
      } else {
        setIsLocked(false);
      }

      // Auto-start logic for 7:00:00 AM PST
      const target = new Date(pstNow);
      target.setHours(7, 0, 0, 0);

      const timerDuration = 10;
      const diffInSeconds = Math.floor(
        (pstNow.getTime() - target.getTime()) / 1000,
      );

      if (diffInSeconds >= 0 && diffInSeconds < timerDuration) {
        setSeconds(timerDuration - diffInSeconds);
        setIsFinished(false);
      } else if (diffInSeconds >= timerDuration) {
        setIsFinished(true);
        setSeconds(0);
      }
    };

    const interval = setInterval(checkTimeLogic, 1000);
    checkTimeLogic();

    return () => clearInterval(interval);
  }, []);

  // --- UI Renders ---

  if (isLocked) {
    return (
      <View style={[styles.container, styles.lockedBackground]}>
        <Text style={styles.waiting}>Currently Offline</Text>
        <Text style={styles.subText}>
          The app is active from 7:00 AM to 10:00 PM PST.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {seconds > 0 ? (
        <View>
          <Text style={styles.status}>Automatic Morning Timer</Text>
          <Text style={styles.timerText}>{seconds}s</Text>
        </View>
      ) : isFinished ? (
        <View style={styles.inputContainer}>
          <Text style={styles.header}>Active Session</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter details..."
            value={userInput}
            onChangeText={setUserInput}
            autoFocus={true}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  lockedBackground: { backgroundColor: "#f5f5f5" },
  timerText: {
    fontSize: 48,
    fontWeight: "bold",
    textAlign: "center",
    color: "#007AFF",
  },
  status: { fontSize: 16, color: "#666", marginBottom: 10 },
  waiting: { fontSize: 24, fontWeight: "bold", color: "#ff3b30" },
  subText: { fontSize: 14, color: "#888", textAlign: "center", marginTop: 10 },
  header: { fontSize: 18, marginBottom: 10 },
  inputContainer: { alignItems: "center" },
  input: {
    height: 45,
    borderBottomWidth: 2,
    borderBottomColor: "#007AFF",
    width: 250,
    textAlign: "center",
    fontSize: 18,
  },
});
