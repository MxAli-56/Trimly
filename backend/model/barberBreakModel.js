import mongoose from "mongoose";

const barberBreakSchema = new mongoose.Schema(
  {
    barberProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BarberProfile",
      required: true,
    },
    breakDate: {
      type: Date, // e.g., 2026-12-10
      required: true,
    },
    startTime: {
      type: String, // "09:00"
      required: true,
      match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Invalid time format"],
    },
    endTime: {
      type: String, // "09:15"
      required: true,
      match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Invalid time format"],
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: [15, "Break must be at least 15 mins"],
    },
    reason: {
      type: String,
      required: [true, "Break reason is required"],
      trim: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

barberBreakSchema.index({ barberProfileId: 1, breakDate: 1 });

const BarberBreak = mongoose.model("BarberBreak", barberBreakSchema);

export default BarberBreak;