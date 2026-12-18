import { jest, it, expect } from "@jest/globals";
import mongoose from "mongoose";
import User from "../../model/userModel.js";
import Notification from "../../model/notificationModel.js";
import * as tokens from "../../repository/pushTokenRepository.js";
import * as inbox from "../../repository/notificationRepository.js";

const send = jest.fn(async messages => messages.map(() => ({ status: "ok" })));
const emit = jest.fn();
jest.unstable_mockModule("expo-server-sdk", () => ({
  Expo: class {
    static isExpoPushToken(value) { return /^ExpoPushToken\[\w+\]$/.test(value); }
    chunkPushNotifications(messages) { return [messages]; }
    sendPushNotificationsAsync(messages) { return send(messages); }
  },
}));
jest.unstable_mockModule("../../config/socket.js", () => ({
  getIO: () => ({ to: () => ({ emit }) }),
}));
const { sendExpoPushNotification, pushData } = await import("../../services/notification/expoPushService.js");
const { registerMyPushToken, removeMyPushToken } = await import("../../controller/notificationController.js");
const { notifyBookingConfirmed } = await import("../../services/notification/notificationService.js");
const id = () => new mongoose.Types.ObjectId();
const createAccount = async () => {
  const _id = id();
  await User.init();
  await User.collection.insertOne({ _id, email: _id + "@example.org", phone: String(_id), deletedAt: null });
  return _id;
};
const devices = async user => (await User.findById(user).select("_id pushTokens").lean()).pushTokens ?? [];
const token = "ExpoPushToken[fixture]";
const other = "ExpoPushToken[second]";
const api = async (handler, user, body) => {
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handler({ user: { id: user }, body }, res);
  return res;
};
const notice = userId => ({
  _id: id(), userId, bookingId: id(), type: "BOOKING_CONFIRMED", sentAt: new Date(),
  title: "Booking Confirmed", message: "private details",
  data: { appointmentCode: "sensitive", rebook: { info: "private" }, recipientId: "wrong" },
});

it("POST persists a hidden device token and DELETE removes just that device", async () => {
  const owner = await createAccount();
  expect((await api(registerMyPushToken, owner, { token, platform: "android" })).code).toBe(200);
  expect((await devices(owner))[0]).toMatchObject({ token, platform: "android" });
  expect((await User.findById(owner).lean()).pushTokens).toBeUndefined();
  await tokens.registerPushToken(owner, other, "ios");
  expect((await api(removeMyPushToken, owner, { token })).code).toBe(200);
  expect((await devices(owner)).map(row => row.token)).toEqual([other]);
});

it("refuses missing, deleted or invalid accounts and invalid inputs", async () => {
  const a = await createAccount();
  const body = { token, platform: "android" };
  expect((await api(registerMyPushToken, null, body)).code).toBe(401);
  expect((await api(registerMyPushToken, a, { ...body, token: "bad" })).code).toBe(400);
  expect((await api(registerMyPushToken, a, { ...body, platform: "web" })).code).toBe(400);
  expect((await api(registerMyPushToken, id(), body)).code).toBe(409);
  await User.updateOne({ _id: a }, { $set: { deletedAt: new Date() } });
  expect((await api(registerMyPushToken, a, body)).code).toBe(409);
  expect(await devices(a)).toHaveLength(0);
});

it("parallel restores register one device and a platform refresh updates it", async () => {
  const a = await createAccount();
  const results = await Promise.all(Array.from({ length: 6 }, () => tokens.registerPushToken(a, token, "android")));
  expect(results.every(Boolean)).toBe(true);
  await tokens.registerPushToken(a, token, "ios");
  expect((await devices(a)).map(row => row.platform)).toEqual(["ios"]);
});

it("moving a phone between accounts preserves other devices and isolates logout", async () => {
  const a = await createAccount(), b = await createAccount();
  await tokens.registerPushToken(a, token, "android");
  await tokens.registerPushToken(a, other, "android");
  await tokens.registerPushToken(b, token, "android");
  await tokens.removePushToken(a, token);
  expect((await devices(a)).map(row => row.token)).toEqual([other]);
  expect((await devices(b)).map(row => row.token)).toEqual([token]);
});

it("concurrent claims cannot leave a token bound to two users", async () => {
  const a = await createAccount(), b = await createAccount();
  const result = await Promise.all([a, b].map(u => api(registerMyPushToken, u, { token, platform: "android" })));
  expect(result.some(response => response.code === 200)).toBe(true);
  expect(await User.countDocuments({ "pushTokens.token": token })).toBe(1);
});

it("sends a minimal envelope and drops only an immediately unregistered token", async () => {
  const a = await createAccount();
  await tokens.registerPushToken(a, token, "android");
  await tokens.registerPushToken(a, other, "ios");
  const row = notice(a);
  send.mockResolvedValueOnce([{status: "error", details: {error: "DeviceNotRegistered"}}, {status: "ok"}]);
  await sendExpoPushNotification(row);
  const messages = send.mock.calls.at(-1)[0];
  expect(messages).toHaveLength(2);
  expect(messages[0].data).toEqual({ recipientId: String(a), type: row.type,
    bookingId: String(row.bookingId), notificationId: String(row._id), sentAt: row.sentAt.toISOString() });
  expect(JSON.stringify(messages)).not.toMatch(/sensitive|private|appointmentCode|rebook/);
  expect((await devices(a)).map(row => row.token)).toEqual([other]);
});

it("never labels queue entries or breaks as appointments", () => {
  for (const type of ["BREAK_OVER", "QUEUE_EXPIRED", "QUEUE_SLOT_TAKEN"]) {
    expect(pushData({ ...notice(id()), type })).not.toHaveProperty("bookingId");
  }
});

it("redacts old appointment codes on list and read, preserving the inbox record", async () => {
  const row = notice(id());
  await Notification.create(row);
  const list = await inbox.getUserNotifications(row.userId);
  expect(list.notifications[0].data).not.toHaveProperty("appointmentCode");
  const read = await inbox.markNotificationRead(row.userId, row._id);
  expect(read.data).not.toHaveProperty("appointmentCode");
  expect(read.isRead).toBe(true);
});

it("socket failure does not block a push or the second recipient", async () => {
  const customerId = await createAccount(), barberId = await createAccount();
  await tokens.registerPushToken(customerId, token, "android");
  await tokens.registerPushToken(barberId, other, "ios");
  send.mockClear();
  emit.mockImplementationOnce(() => { throw new Error("offline"); });
  await notifyBookingConfirmed({ _id: id(), customerId, barberId, startTime: "10:00", appointmentCode: "sensitive" });
  expect(send).toHaveBeenCalledTimes(2);
  expect(await Notification.countDocuments({ "data.appointmentCode": { $exists: true } })).toBe(0);
  expect(JSON.stringify(emit.mock.calls)).not.toContain("sensitive");
});

it("repeat reschedules reuse one row, move up, and become unread again", async () => {
  const row = { ...notice(id()), type: "RESCHEDULE_REQUESTED", sentAt: new Date(1000) };
  const initial = await inbox.upsertNotification(row);
  await inbox.markNotificationRead(row.userId, initial._id);
  await Notification.create({ ...notice(row.userId), sentAt: new Date(2000) });
  const latest = await inbox.upsertNotification({ ...row, sentAt: new Date(3000) });
  expect(String(latest._id)).toBe(String(initial._id));
  const list = await inbox.getUserNotifications(row.userId);
  expect(list.notifications).toHaveLength(2);
  expect(list.notifications[0].isRead).toBe(false);
  expect(String(list.notifications[0]._id)).toBe(String(initial._id));
});
