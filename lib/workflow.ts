// Centralized status transition rules: the single source of truth for the workflow.
import { AppError } from "./app-error";

export const STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type Status = (typeof STATUSES)[number];
export type Role = "CREATOR" | "REVIEWER";
export const ACTIONS = ["submit", "approve", "reject", "cancel"] as const;
export type Action = (typeof ACTIONS)[number];

export const TRANSITIONS: Record<Action, { from: Status[]; to: Status; role: Role }> = {
  submit: { from: ["DRAFT"], to: "SUBMITTED", role: "CREATOR" },
  approve: { from: ["SUBMITTED"], to: "APPROVED", role: "REVIEWER" },
  reject: { from: ["SUBMITTED"], to: "REJECTED", role: "REVIEWER" },
  // "Cancel before approval": terminal states (Approved/Rejected/Cancelled) cannot be cancelled.
  cancel: { from: ["DRAFT", "SUBMITTED"], to: "CANCELLED", role: "CREATOR" },
};

/** Throws AppError if `role` may not perform `action` on a request in `current` status. Returns the next status. */
export function validateTransition(current: Status, action: Action, role: Role): Status {
  const t = TRANSITIONS[action];
  if (t.role !== role)
    throw new AppError(403, "FORBIDDEN_ROLE", `Only a ${t.role} can ${action} a request (you are ${role}).`);
  if (!t.from.includes(current))
    throw new AppError(409, "INVALID_TRANSITION", `Cannot ${action} a request in ${current} status. Allowed from: ${t.from.join(", ")}.`);
  return t.to;
}

/** Actions a role could take on a request right now (used by the UI only; the backend re-validates). */
export function allowedActions(current: Status, role: Role): Action[] {
  return ACTIONS.filter((a) => TRANSITIONS[a].role === role && TRANSITIONS[a].from.includes(current));
}
