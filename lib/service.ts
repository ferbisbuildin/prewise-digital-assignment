// Business logic: framework-agnostic, called by the API route handlers.
import { AppError } from "./app-error";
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

/** Request plus its full status history. */
export async function getRequestDetail(user: User, id: string) {
  const r = await getRequest(user, id);
  return { ...r, events: await repo.listEvents(id) };
}

export async function createRequest(user: User, input: CreateRequestInput) {
  if (user.role !== "CREATOR") throw new AppError(403, "FORBIDDEN_ROLE", "Only a CREATOR can create requests.");
  return repo.createRequest({ ...input, createdBy: user.id });
}

export async function transitionRequest(user: User, id: string, action: Action, note?: string) {
  const r = await getRequest(user, id);
  const to = validateTransition(r.status, action, user.role);
  if (user.role === "CREATOR" && r.createdBy !== user.id)
    throw new AppError(403, "NOT_OWNER", "You can only modify your own requests.");
  if (action === "reject" && !note)
    throw new AppError(400, "REASON_REQUIRED", "A reason is required when rejecting a request.", [{ path: "note", message: "Give the creator a reason for the rejection" }]);
  const updated = await repo.updateStatus({ id, from: r.status, to, actorId: user.id, action, note });
  if (!updated) throw new AppError(409, "CONFLICT", "This request was changed by someone else. The list has been refreshed.");
  return updated;
}
