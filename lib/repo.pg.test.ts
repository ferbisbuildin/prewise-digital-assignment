// Postgres repository checks. Runs only when TEST_DATABASE_URL points at a disposable database with supabase/schema.sql applied.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pgRepo } from "./repo";

const url = process.env.TEST_DATABASE_URL;

test("postgres: compare-and-set rejects a stale status and writes one event per change", { skip: !url && "TEST_DATABASE_URL not set" }, async () => {
  const repo = pgRepo(url!);
  const r = await repo.createRequest({ title: "PG check", description: "postgres path test", createdBy: "u_creator_1" });
  const moved = await repo.updateStatus({ id: r.id, from: "DRAFT", to: "SUBMITTED", actorId: "u_creator_1", action: "submit" });
  assert.equal(moved?.status, "SUBMITTED");
  assert.equal(await repo.updateStatus({ id: r.id, from: "DRAFT", to: "CANCELLED", actorId: "u_creator_1", action: "cancel" }), null);
  const events = await repo.listEvents(r.id);
  assert.deepEqual(events.map((e) => [e.action, e.fromStatus, e.toStatus, e.note]), [
    ["create", null, "DRAFT", null],
    ["submit", "DRAFT", "SUBMITTED", null],
  ]);
});
