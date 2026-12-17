import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOutput } from "./llm";

test("parses clean, fenced, prose-wrapped and <think> outputs", () => {
  const want = { title: "Buy monitors", description: "Two monitors for the design team" };
  for (const s of [JSON.stringify(want), "```json\n" + JSON.stringify(want) + "\n```", "Sure! " + JSON.stringify(want) + " Hope it helps.",
    "<think>{ignore}</think>" + JSON.stringify(want)])
    assert.deepEqual(parseOutput(s), want);
});

test("rejects non-JSON, invalid shapes and non-strings", () => {
  for (const s of ["no json here", '{"title":"x","description":"too short"}', '{"title":"Fine title"}', null, 42])
    assert.throws(() => parseOutput(s), /LLM/);
});
