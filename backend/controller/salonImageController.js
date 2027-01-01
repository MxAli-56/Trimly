import Branch from "../model/branchModel.js";
import { approvedBranchFilter } from "../config/branchVisibility.js";
import { detectImageType, destroyImage, isMediaConfigured, uploadImage } from "../services/media/mediaStorage.js";

// The route fixes the slot. Neither an upload nor a reset may change verification assets.
export const changeSalonImage = (kind) => async (req, res) => {
  const field = kind === "cover" ? "profileCover" : "profileLogo";
  const { branchId } = req.params;
  const filter = { _id: branchId, ownerId: req.user.id, deletedAt: null, ...approvedBranchFilter() };
  const fail = (status, code, message) => res.status(status).json({ success: false, error: { code, message } });
  const missing = () => fail(404, "SALON_NOT_FOUND", "Approved salon not found.");
  let asset;
  try {
    if (!(await Branch.exists(filter))) return missing();
    if (req.method === "PUT") {
      if (!req.file?.buffer) return fail(400, "PHOTO_REQUIRED", "Choose an image first.");
      if (!detectImageType(req.file.buffer)) return fail(415, "UNSUPPORTED_MEDIA_TYPE", "Use a JPG, PNG or WebP image.");
      if (!isMediaConfigured()) return fail(503, "MEDIA_NOT_CONFIGURED", "Photo storage is unavailable.");
      try {
        asset = await uploadImage(req.file.buffer, {
          applicationId: branchId, purpose: field, isPrivate: false,
        });
      } catch {
        return fail(502, "UPLOAD_FAILED", "Your image could not be uploaded. Please try again.");
      }
    }
    // Read the previous image atomically, so simultaneous replacements clean up the right file.
    const change = asset
      ? { $set: { [field]: { url: asset.url, publicId: asset.publicId } } }
      : { $unset: { [field]: 1 } };
    const previous = await Branch.findOneAndUpdate(filter, change, {
      returnDocument: "before", runValidators: true,
    }).select("+" + field).lean();
    if (!previous) {
      if (asset) await destroyImage(asset);
      return missing();
    }
    if (previous[field]?.publicId) await destroyImage(previous[field]);
    return res.json({ success: true, data: { branchId, kind, url: asset?.url ?? null } });
  } catch {
    return fail(500, "IMAGE_SAVE_FAILED", "Could not confirm the change. Refresh your salon.");
  }
};
