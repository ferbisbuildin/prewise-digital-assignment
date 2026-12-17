// Business logic: framework-agnostic, called by the API route handlers.
import { AppError } from "./errors";
import { repo, type RequestRow, type User } from "./repo";
import type { CreateRequestInput } from "./schemas";
import { validateTransition, type Action } from "./workflow";

function canView(user: User, r: RequestRow) {
  // Creators see only their own requests; reviewers see everything that has been submitted.
  return user.role === "CREATOR" ? r.createdBy === user.id : r.status !== "DRAFT";
}

export function listRequests(user: User) {
  return user.role === "CREATOR" ? repo.listRequests({ createdBy: user.id }) : repo.listRequests({ excludeDraft: true });
}

export async function getRequest(user: User, id: string) {
  const r = await repo.getRequest(id);
  if (!r || !canView(user, r)) throw new AppError(404, "NOT_FOUND", "Request not found.");
  return r;
}

export async function createRequest(user: User, input: CreateRequestInput) {
  if (user.role !== "CREATOR") throw new AppError(403, "FORBIDDEN_ROLE", "Only a CREATOR can create requests.");
  return repo.createRequest({ ...input, createdBy: user.id });
}

export async function transitionRequest(user: User, id: string, action: Action) {
  const r = await getRequest(user, id);
  const to = validateTransition(r.status, action, user.role);
  if (user.role === "CREATOR" && r.createdBy !== user.id)
    throw new AppError(403, "NOT_OWNER", "You can only modify your own requests.");
  const updated = await repo.updateStatus(id, r.status, to);
  if (!updated) throw new AppError(409, "CONFLICT", "Request was modified by someone else. Refresh and try again.");
  return updated;
}
