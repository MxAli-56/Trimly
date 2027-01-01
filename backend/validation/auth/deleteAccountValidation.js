import Joi from "joi";

export const deleteAccountSchema = Joi.object({
  password: Joi.string().max(128).required().messages({
    "any.required": "Password is required",
    "string.empty": "Password is required",
  }),
});
