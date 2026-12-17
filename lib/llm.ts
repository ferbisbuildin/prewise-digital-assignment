// Structured LLM extraction via OpenRouter: turns free text into a validated { title, description } draft.
import { AppError } from "./errors";
import { createRequestSchema } from "./schemas";

const MODEL = process.env.OPENROUTER_MODEL ?? "meta-llama/llama-3.3-70b-instruct:free";

export async function extractRequest(text: string) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new AppError(503, "LLM_NOT_CONFIGURED", "OPENROUTER_API_KEY is not set on the server.");

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: 'Extract a work request from the user text. Reply with ONLY a JSON object: {"title": string (3-120 chars, concise), "description": string (10-2000 chars, clear and complete)}. No markdown.' },
        { role: "user", content: text },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw new AppError(502, "LLM_UNAVAILABLE", "Could not reach the LLM provider."); });
  if (!res.ok) throw new AppError(502, "LLM_UNAVAILABLE", `LLM provider returned ${res.status}.`);

  const content: string = (await res.json())?.choices?.[0]?.message?.content ?? "";
  // Some free models wrap JSON in prose/code fences; take the outermost object.
  const json = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new AppError(502, "LLM_BAD_OUTPUT", "LLM did not return valid JSON."); }
  const out = createRequestSchema.safeParse(parsed);
  if (!out.success) throw new AppError(502, "LLM_BAD_OUTPUT", "LLM output failed validation.", out.error.issues);
  return out.data;
}
