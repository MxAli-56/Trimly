import { Expo } from "expo-server-sdk";
import User from "../../model/userModel.js";
import { removePushToken } from "../../repository/pushTokenRepository.js";

const expo = new Expo();

export function pushData(row) {
  const data = {
    notificationId: String(row._id),
    recipientId: String(row.userId),
    type: row.type,
  };
  if (row.sentAt) data.sentAt = new Date(row.sentAt).toISOString();
  if (row.type === "QUEUE_EXPIRED" || row.type === "QUEUE_SLOT_TAKEN") {
    data.queueId = String(row.bookingId);
  } else if (row.type !== "BREAK_OVER" && row.bookingId) {
    data.bookingId = String(row.bookingId);
    if (row.data?.queueId) data.queueId = String(row.data.queueId);
  }
  return data;
}

export const sendExpoPushNotification = async (notification) => {
  try {
    const user = await User.findOne({ _id: notification.userId, deletedAt: null })
      .select("_id pushTokens")
      .lean();
    const tokens = new Set((user?.pushTokens ?? [])
      .map((entry) => entry?.token)
      .filter((token) => typeof token === "string" && Expo.isExpoPushToken(token)));
    if (!tokens.size) return;

    // Keep booking detail and rebook data inside the authenticated inbox.
    const messages = Array.from(tokens, (to) => ({
      to,
      sound: "default",
      title: notification.title,
      body: "Open Trimly to view this update.",
      data: pushData(notification),
      channelId: "default",
      priority: "high",
    }));

    for (const chunk of expo.chunkPushNotifications(messages)) {
      try {
        const tickets = await expo.sendPushNotificationsAsync(chunk);
        for (const [i, ticket] of tickets.entries()) {
          if (ticket.status !== "error") continue;
          const reason = ticket.details?.error;
          if (reason === "DeviceNotRegistered" && chunk[i]) {
            await removePushToken(notification.userId, chunk[i].to);
          }
          console.warn("Expo ticket error:", reason || "unknown");
        }
      } catch (error) {
        console.error("Expo push sending error:", error.name);
      }
    }
  } catch (error) {
    console.error("Expo notification service error:", error.name);
  }
};
