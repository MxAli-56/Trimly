import Joi from "joi";

export const takeBreakSchema = Joi.object({
  durationMinutes: Joi.number().integer().min(15).required().messages({
    "number.min": "Break must be at least 15 minutes.",
    "any.required": "Duration is required",
  }),
  reason: Joi.string().trim().min(3).max(100).required().messages({
    "string.min": "Reason must be at least 3 characters.",
    "any.required": "Reason is required",
  }),
});