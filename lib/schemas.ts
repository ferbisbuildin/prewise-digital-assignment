import { z } from "zod";
import { ACTIONS } from "./workflow";

export const createRequestSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120, "Title must be at most 120 characters"),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(2000, "Description must be at most 2000 characters"),
}).strict();

export const transitionSchema = z.object({ action: z.enum(ACTIONS) }).strict();

export const extractSchema = z.object({ text: z.string().trim().min(10, "Text must be at least 10 characters").max(4000) }).strict();

export const idSchema = z.string().uuid("Invalid request id");

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
