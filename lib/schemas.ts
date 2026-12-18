import { z } from "zod";
import { ACTIONS } from "./workflow";

// Postgres can't store NUL, and invisible-only text would render as a blank row.
const text = (s: z.ZodString) => s
  .refine((v) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v), "Control characters are not allowed")
  .refine((v) => /[\p{L}\p{N}]/u.test(v), "Must contain a visible character");

export const createRequestSchema = z.object({
  title: text(z.string().trim().min(3, "Title must be at least 3 characters").max(120, "Title must be at most 120 characters")),
  description: text(z.string().trim().min(10, "Description must be at least 10 characters").max(2000, "Description must be at most 2000 characters")),
}).strict();

export const transitionSchema = z.object({
  action: z.enum(ACTIONS),
  // Blank notes are treated as absent.
  note: z.string().trim().max(500, "Note must be at most 500 characters").optional().transform((n) => n || undefined),
}).strict();

export const extractSchema = z.object({ text: z.string().trim().min(10, "Text must be at least 10 characters").max(4000, "Text must be at most 4000 characters") }).strict();

export const idSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid request id");

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
