import User from "../model/userModel.js";

export const registerPushToken = async (userId, token, platform) => {
  const account = { _id: userId, deletedAt: null };
  if (!userId || !(await User.exists(account))) return false;

  // Move this installation only. Old-account logout cannot remove the new binding.
  await User.updateMany(
    { _id: { $ne: userId }, "pushTokens.token": token },
    { $pull: { pushTokens: { token } } },
  );

  // Test membership in the update itself, so parallel restores cannot append twice.
  const added = await User.updateOne(
    { ...account, "pushTokens.token": { $ne: token } },
    { $push: { pushTokens: { token, platform, createdAt: new Date() } } },
    { runValidators: true },
  );
  if (added.modifiedCount === 1) return true;

  const refreshed = await User.updateOne(
    { ...account, "pushTokens.token": token },
    { $set: { "pushTokens.$.platform": platform } },
    { runValidators: true },
  );
  return refreshed.matchedCount === 1;
};

export const removePushToken = async (userId, token) => {
  return User.updateOne(
    { _id: userId },
    {
      $pull: {
        pushTokens: { token },
      },
    }
  );
};
