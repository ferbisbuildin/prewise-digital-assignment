# Prewise Digital Assignment

A request management app built for the Prewise Digital full-stack assignment. Users create, submit and review requests, and every status change goes through rules that the backend enforces.
**Live demo:** https://prewise-digital-assignment.vercel.app  ·  **Repo:** https://github.com/ferbisbuildin/prewise-digital-assignment

**Stack:** Next.js 16 (App Router) · TypeScript · Zod · Supabase Postgres (optional) · OpenRouter LLM (optional) · Tailwind

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 16 tests (1 Postgres test skipped unless TEST_DATABASE_URL is set): workflow rules, every user story via the service layer, LLM output parsing
```

The app needs no infrastructure. Without `DATABASE_URL` it uses an in-memory store. Without `OPENROUTER_API_KEY`, "Draft with AI" returns a clear `503` and everything else works.

To demo it, switch users with the switcher in the top-right corner. Aarav and Priya are Creators and Riya is a Reviewer.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | no | Postgres URL. For Supabase, use the **transaction pooler** (`...pooler.supabase.com:6543`), which works on IPv4 hosts like Vercel. Run `supabase/schema.sql` first. |
| `OPENROUTER_API_KEY` | no | Turns on structured LLM extraction (`POST /api/extract`). |
| `OPENROUTER_MODEL` | no | Defaults to `openrouter/free` (auto-picks an available free model). |

Copy `.env.example` to `.env.local`.

## Workflow

```
            submit (Creator)            approve (Reviewer)
  DRAFT ─────────────────▶ SUBMITTED ─────────────────▶ APPROVED
    │                         │  └──── reject (Reviewer) ─▶ REJECTED
    └── cancel (Creator) ─────┴──▶ CANCELLED
```

All of these rules live in one table and one function: `TRANSITIONS` and `validateTransition()` in [`lib/workflow.ts`](lib/workflow.ts). The UI only uses `allowedActions()` to decide which buttons to show. The API re-checks every action.

## Architecture

```
app/api/**/route.ts   HTTP layer: auth header → Zod parse → call service → JSON. No business rules.
lib/service.ts        Business logic: visibility, ownership, transitions.
lib/workflow.ts       Centralized status-transition validation (pure, unit-tested).
lib/schemas.ts        Zod schemas for every input payload.
lib/repo.ts           Data access: Postgres implementation + in-memory fallback, same interface.
lib/auth.ts           Resolves the acting user from `x-user-id`. The role is read from the DB, never trusted from the client.
lib/llm.ts            OpenRouter call → JSON → validated with the same Zod schema as manual input.
lib/errors.ts         AppError → structured error responses.
app/page.tsx          Responsive dashboard (client component).
```

## API

All endpoints except `GET /api/users` need the `x-user-id` header.

| Method | Path | Body | Who |
|---|---|---|---|
| GET | `/api/users` | – | anyone (powers the user switcher) |
| GET | `/api/requests` | – | Creator: own requests · Reviewer: all non-draft |
| POST | `/api/requests` | `{ title, description }` | Creator → `201`, status `DRAFT` |
| GET | `/api/requests/:id` | – | same visibility as list; includes `events` (full status history) |
| POST | `/api/requests/:id/transition` | `{ action: "submit" \| "approve" \| "reject" \| "cancel", note?: string }` | per workflow; `reject` requires a `note` |
| POST | `/api/extract` | `{ text }` | Creator → `{ title, description }` |

Errors always have this shape: `{ "error": { "code", "message", "details?" } }`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON`, `REASON_REQUIRED` | Bad payload or bad id (`details` lists each field) |
| 401 | `UNAUTHENTICATED` | Missing or unknown `x-user-id` |
| 403 | `FORBIDDEN_ROLE`, `NOT_OWNER` | Wrong role, or a creator acting on someone else's request |
| 404 | `NOT_FOUND` | Doesn't exist or isn't visible to you |
| 409 | `INVALID_TRANSITION`, `CONFLICT` | Transition not allowed from the current status, or the status changed concurrently |
| 429/502/503/504 | `LLM_*` | LLM rate-limited, unreachable, bad output, not configured, or timed out |

## Assumptions & design decisions

- **Authentication is mocked.** The PRD asks for role-based access control, not login. The server resolves the user from the `x-user-id` header and reads the role from the database. Real auth such as Supabase Auth would replace only `lib/auth.ts`.
- **"Cancel before approval"** is allowed from `DRAFT` and `SUBMITTED`. `APPROVED`, `REJECTED` and `CANCELLED` are terminal states.
- **Ownership and visibility:** creators only see their own requests, and reviewers see every request except drafts. A request you can't see returns `404` rather than `403`, so the API doesn't reveal that it exists. `NOT_OWNER` is an extra service-level safeguard behind that rule.
- **Checks run in a fixed order:** visibility (404), then role (403), then transition validity (409), then ownership (403).
- **Concurrency:** status updates are compare-and-set (`WHERE status = <expected>`). If two reviewers act at the same moment, one succeeds and the other gets a 409 (`CONFLICT` or `INVALID_TRANSITION`).
- **Database security:** RLS is enabled with no policies, so the Supabase anon key can't touch the data. The server connects as `app_user`, a least-privilege role with select/insert/update only.
- **LLM output is untrusted.** The prompt treats the user's message as data, so a prompt-injection attempt was tested and ignored. Free models can be flaky, so the call retries once (but not on rate limits) and times out after 25s. Its output goes through the same Zod schema as user input and only fills in the form. The user reviews it and then saves.
- **Abuse limits:** auth is mocked, so `/api/extract` is limited to 5 calls a minute per user per server instance, and request bodies over 100 KB are refused.
- **The repository abstraction** exists because the PRD requires the app to run locally without infrastructure, while the deployment needs data that survives restarts.
- **Audit trail:** every create and transition writes a `request_events` row (actor, from → to, note) in the same database transaction as the change. The UI shows it as a timeline.
- **Rejections need a reason.** It isn't in the PRD, but a creator can't act on a rejection with no explanation. Approvals take an optional note.
- **Region:** Vercel functions are pinned to `bom1` (Mumbai, in `vercel.json`) next to the Supabase database. From the US region each API call took about 1.2s.
- **UI** follows Prewise Digital's visual language: DM Sans, a slate background, blue `#2563eb` primary, the blue→purple gradient accent, and white rounded cards. Reject and cancel need an explicit confirm step.
