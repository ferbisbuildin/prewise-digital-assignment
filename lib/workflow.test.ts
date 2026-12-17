import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedActions, validateTransition, type Action, type Role, type Status } from "./workflow";
import { AppError } from "./app-error";

const code = (fn: () => unknown) => { try { fn(); return "OK"; } catch (e) { return (e as AppError).code; } };

test("valid transitions", () => {
  assert.equal(validateTransition("DRAFT", "submit", "CREATOR"), "SUBMITTED");
  assert.equal(validateTransition("SUBMITTED", "approve", "REVIEWER"), "APPROVED");
  assert.equal(validateTransition("SUBMITTED", "reject", "REVIEWER"), "REJECTED");
  assert.equal(validateTransition("DRAFT", "cancel", "CREATOR"), "CANCELLED");
  assert.equal(validateTransition("SUBMITTED", "cancel", "CREATOR"), "CANCELLED");
});

test("wrong role is 403", () => {
  const cases: [Status, Action, Role][] = [["DRAFT", "submit", "REVIEWER"], ["SUBMITTED", "approve", "CREATOR"], ["SUBMITTED", "reject", "CREATOR"], ["DRAFT", "cancel", "REVIEWER"]];
  for (const c of cases) assert.equal(code(() => validateTransition(...c)), "FORBIDDEN_ROLE", c.join(" "));
});

test("invalid transitions are 409", () => {
  const cases: [Status, Action, Role][] = [
    ["DRAFT", "approve", "REVIEWER"], ["APPROVED", "cancel", "CREATOR"], ["REJECTED", "cancel", "CREATOR"],
    ["CANCELLED", "submit", "CREATOR"], ["SUBMITTED", "submit", "CREATOR"], ["APPROVED", "reject", "REVIEWER"],
  ];
  for (const c of cases) assert.equal(code(() => validateTransition(...c)), "INVALID_TRANSITION", c.join(" "));
});

test("allowedActions mirrors the rules", () => {
  assert.deepEqual(allowedActions("DRAFT", "CREATOR"), ["submit", "cancel"]);
  assert.deepEqual(allowedActions("SUBMITTED", "REVIEWER"), ["approve", "reject"]);
  assert.deepEqual(allowedActions("APPROVED", "CREATOR"), []);
});
