// Integration tests of the business layer against the in-memory repository (DATABASE_URL unset).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "./app-error";
import { repo } from "./repo";
import { createRequestSchema, transitionSchema } from "./schemas";
import * as svc from "./service";

const alice = { id: "u_creator_1", name: "Alice", role: "CREATOR" as const };
const bob = { id: "u_creator_2", name: "Bob", role: "CREATOR" as const };
const riya = { id: "u_reviewer_1", name: "Riya", role: "REVIEWER" as const };

async function rejects(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (e: AppError) => e.status === status && e.code === code);
}
const draft = (u = alice) => svc.createRequest(u, { title: "New laptop", description: "Need a laptop for onboarding" });

test("US1: draft created with defaults; invalid payloads rejected", async () => {
  const r = await draft();
  assert.equal(r.status, "DRAFT");
  assert.equal(r.createdBy, alice.id);
  for (const bad of [{}, { title: "ab", description: "long enough desc" }, { title: "   ", description: "long enough desc" },
    { title: "Valid", description: "short" }, { title: 5, description: "long enough desc" },
    { title: "Valid", description: "long enough desc", status: "APPROVED" }, { title: "x".repeat(121), description: "long enough desc" }])
    assert.equal(createRequestSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 60));
  for (const title of ["\u200b\u200b\u200b", "bad\u0000title"])
    assert.equal(createRequestSchema.safeParse({ title, description: "long enough desc" }).success, false, JSON.stringify(title));
  assert.deepEqual(createRequestSchema.parse({ title: "  Trim me ", description: "  long enough desc  " }), { title: "Trim me", description: "long enough desc" });
  await rejects(svc.createRequest(riya, { title: "abc", description: "long enough desc" }), 403, "FORBIDDEN_ROLE");
});

test("US2: only the creator submits; drafts hidden from others", async () => {
  const r = await draft();
  await rejects(svc.transitionRequest(riya, r.id, "submit"), 404, "NOT_FOUND"); // reviewer can't see drafts
  await rejects(svc.transitionRequest(bob, r.id, "submit"), 404, "NOT_FOUND"); // other creator can't see it
  assert.equal((await svc.transitionRequest(alice, r.id, "submit")).status, "SUBMITTED");
  await rejects(svc.transitionRequest(alice, r.id, "submit"), 409, "INVALID_TRANSITION");
});

test("US3: only reviewer approves/rejects, only from SUBMITTED", async () => {
  const r = await draft();
  await svc.transitionRequest(alice, r.id, "submit");
  await rejects(svc.transitionRequest(alice, r.id, "approve"), 403, "FORBIDDEN_ROLE");
  assert.equal((await svc.transitionRequest(riya, r.id, "approve")).status, "APPROVED");
  await rejects(svc.transitionRequest(riya, r.id, "reject", "late"), 409, "INVALID_TRANSITION");

  const r2 = await draft();
  await svc.transitionRequest(alice, r2.id, "submit");
  assert.equal((await svc.transitionRequest(riya, r2.id, "reject", "Over budget")).status, "REJECTED");
});

test("US4: cancel only before approval, only by owner", async () => {
  const d = await draft();
  assert.equal((await svc.transitionRequest(alice, d.id, "cancel")).status, "CANCELLED");
  await rejects(svc.transitionRequest(alice, d.id, "cancel"), 409, "INVALID_TRANSITION");

  const s = await draft();
  await svc.transitionRequest(alice, s.id, "submit");
  await rejects(svc.transitionRequest(bob, s.id, "cancel"), 404, "NOT_FOUND"); // not visible to other creators
  await rejects(svc.transitionRequest(riya, s.id, "cancel"), 403, "FORBIDDEN_ROLE");
  assert.equal((await svc.transitionRequest(alice, s.id, "cancel")).status, "CANCELLED");

  const a = await draft();
  await svc.transitionRequest(alice, a.id, "submit");
  await svc.transitionRequest(riya, a.id, "approve");
  await rejects(svc.transitionRequest(alice, a.id, "cancel"), 409, "INVALID_TRANSITION");
});

test("visibility: creators see own, reviewers see all non-drafts", async () => {
  const mine = await draft(bob);
  const listB = await svc.listRequests(bob);
  assert.ok(listB.every((r) => r.createdBy === bob.id) && listB.some((r) => r.id === mine.id));
  assert.ok((await svc.listRequests(riya)).every((r) => r.status !== "DRAFT"));
  await rejects(svc.getRequest(alice, mine.id), 404, "NOT_FOUND");
  await rejects(svc.getRequest(alice, crypto.randomUUID()), 404, "NOT_FOUND");
});

test("concurrency: second reviewer acting on a stale status gets 409", async () => {
  const r = await draft();
  await svc.transitionRequest(alice, r.id, "submit");
  const results = await Promise.allSettled([svc.transitionRequest(riya, r.id, "approve"), svc.transitionRequest(riya, r.id, "reject", "Duplicate")]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  const final = (await repo.getRequest(r.id))!.status;
  assert.ok(final === "APPROVED" || final === "REJECTED");
});

test("transition payload validation", () => {
  for (const bad of [{}, { action: "delete" }, { action: "APPROVE" }, { action: "approve", extra: 1 }])
    assert.equal(transitionSchema.safeParse(bad).success, false);
});

test("reject requires a reason; history records every step with actor and note", async () => {
  const r = await draft();
  await svc.transitionRequest(alice, r.id, "submit");
  await rejects(svc.transitionRequest(riya, r.id, "reject"), 400, "REASON_REQUIRED");
  assert.equal((await repo.getRequest(r.id))!.status, "SUBMITTED"); // failed reject changed nothing
  await svc.transitionRequest(riya, r.id, "reject", "Over budget");
  const d = await svc.getRequestDetail(alice, r.id);
  assert.deepEqual(d.events.map((e) => [e.action, e.fromStatus, e.toStatus, e.actorId, e.note]), [
    ["create", null, "DRAFT", alice.id, null],
    ["submit", "DRAFT", "SUBMITTED", alice.id, null],
    ["reject", "SUBMITTED", "REJECTED", riya.id, "Over budget"],
  ]);
});

test("blank notes are dropped, long notes rejected", () => {
  assert.equal(transitionSchema.parse({ action: "approve", note: "   " }).note, undefined);
  assert.equal(transitionSchema.safeParse({ action: "approve", note: "x".repeat(501) }).success, false);
});
