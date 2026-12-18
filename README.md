<h1 align="center">Prewise Digital Assignment</h1>

<p align="center"><b>Create a request, send it for review, and follow it to a decision.</b></p>

<p align="center">
<a href="https://prewise-digital-assignment.vercel.app"><b>Live demo</b></a> ·
Next.js 16 · TypeScript · Zod · Supabase Postgres · OpenRouter LLM · Tailwind
</p>

A request management app built for the Prewise Digital full-stack assignment. Creators write
requests (or paste an email and let AI draft one), submit them, and cancel them while they are
still open. Reviewers approve or reject them, with a reason. Every status change goes through a
single set of rules that the backend enforces, and every change is recorded in a history the
UI shows as a timeline.

> **Try it:** open the [live demo](https://prewise-digital-assignment.vercel.app) and switch
> users in the top-right corner. **Aarav** and **Priya** are Creators, **Riya** is the Reviewer.
> No sign-up, no setup.

---

## Screenshots

| Creator dashboard | Request details and history |
|---|---|
| ![Creator dashboard with status tabs and search](docs/screenshots/creator-dashboard.png) | ![Side panel with workflow track and history timeline](docs/screenshots/drawer-history.png) |

| New request | Fill from a message (AI) |
|---|---|
| ![New request dialog with field counters](docs/screenshots/new-request.png) | ![Paste an email and let AI draft the request](docs/screenshots/ai-draft.png) |

| Reviewer queue | Reviewer decision |
|---|---|
| ![Reviewer sees requests waiting for review](docs/screenshots/reviewer-queue.png) | ![Approve or reject a submitted request](docs/screenshots/reviewer-drawer.png) |

<p align="center"><img src="docs/screenshots/mobile.png" width="300" alt="Dashboard on a phone"></p>

---

## Contents
- [How it works](#how-it-works)
- [The workflow](#the-workflow)
- [Who can do what](#who-can-do-what)
- [Features](#features)
- [Flows](#flows)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [API](#api)
- [Data model](#data-model)
- [Tests](#tests)
- [Security](#security)
- [Assumptions and design decisions](#assumptions-and-design-decisions)
- [Repository map](#repository-map)
- [Known limits](#known-limits)

---

## How it works

```mermaid
flowchart LR
    A[Creator writes a request<br/>or pastes a message] -->|AI fills the form| B[Review the draft]
    A --> B
    B -->|Save as draft| C[DRAFT]
    B -->|Submit for review| D[SUBMITTED]
    C -->|Submit| D
    D -->|Reviewer approves| E[APPROVED]
    D -->|Reviewer rejects<br/>with a reason| F[REJECTED]
    C -->|Creator cancels| G[CANCELLED]
    D -->|Creator cancels| G
```

1. **Create.** A Creator writes a title and description, or pastes an email or chat message and
   lets AI fill in the form. Nothing is saved until they check it and press a button.
2. **Submit.** The request moves to **Waiting for review** and becomes visible to the Reviewer.
   Drafts stay private to their creator.
3. **Decide.** The Reviewer approves (optional note) or rejects (reason required).
4. **Track.** Both sides see the status track and the full history: who did what, when, and why.

---

## The workflow

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create (Creator)
    DRAFT --> SUBMITTED: submit (Creator)
    SUBMITTED --> APPROVED: approve (Reviewer)
    SUBMITTED --> REJECTED: reject + reason (Reviewer)
    DRAFT --> CANCELLED: cancel (Creator)
    SUBMITTED --> CANCELLED: cancel (Creator)
    APPROVED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

All of these rules live in one table and one function: `TRANSITIONS` and `validateTransition()`
in [`lib/workflow.ts`](lib/workflow.ts). The UI only uses `allowedActions()` to decide which
buttons to show; the API re-checks every action, so a hand-crafted request can't skip a step.

`APPROVED`, `REJECTED` and `CANCELLED` are terminal.

---

## Who can do what

| Action | Creator (own requests) | Creator (others') | Reviewer |
|---|---|---|---|
| See a draft | ✅ | ❌ 404 | ❌ 404 |
| See a submitted or decided request | ✅ | ❌ 404 | ✅ |
| Create | ✅ | – | ❌ 403 |
| Submit | ✅ from `DRAFT` | ❌ 404 | ❌ 403 |
| Cancel | ✅ from `DRAFT` or `SUBMITTED` | ❌ 404 | ❌ 403 |
| Approve / reject | ❌ 403 | ❌ | ✅ from `SUBMITTED` |
| Draft with AI | ✅ | – | ❌ 403 |

A request you can't see returns `404`, not `403`, so the API doesn't reveal that it exists.

---

## Features

### Dashboard built around the role
- **Creators** land on **My requests** with tabs for All, Drafts, Waiting for review, Approved,
  Rejected and Cancelled, each with a live count.
- **Reviewers** land on **Review requests**, opened on the **Waiting for review** tab, with the
  owner's name next to each row. The New request button isn't shown to them.
- **Search** filters by title and description, with its own empty state.
- The selected user is remembered across refreshes.

### Request panel
Click a row to open a side panel with:
- the status, owner and description,
- a **workflow track** (Draft → Submitted → Decision),
- a **history timeline**: every create, submit, approve, reject and cancel, with actor, time and note,
- only the actions your role can take right now. Reject and cancel ask for confirmation, and
  reject keeps its button disabled until a reason is typed.

### New request dialog
- Live character counters and per-field validation messages from the server.
- **Save as draft** or **Submit for review** in one step.
- Opens with an empty form every time, with the cursor in the Title field.
- Repeated clicks can't create duplicate requests.

### Draft with AI
Paste an email or chat message ("Hi, the design team needs two 27-inch monitors before 10 Jan…")
and the server asks an LLM for a title and description. The output:
- is parsed defensively (free models add prose, code fences or `<think>` blocks),
- goes through the **same Zod schema** as manual input,
- keeps amounts and currencies as written (₹, Rs, lakh stay Indian; nothing is converted to $),
- only **fills the form**. The user edits and saves it themselves.

Prompt-injection attempts in the pasted text were tested and treated as data.

### Polish
- Panel and dialog animate in and out; the list cascades in on first load. With **reduce motion**
  turned on, only fades remain.
- Browser **Back** (or the phone's back gesture) closes an open panel or dialog instead of leaving the app.
- Works at 390 px: inputs use 16 px text so iOS doesn't zoom, hover styles only apply with a mouse,
  and the tab strip fades at the edge to show it scrolls.
- Keyboard: visible focus outlines everywhere; filter tabs are proper `tablist`/`tab` elements.
- Switching users quickly can't show the previous user's list (late responses are ignored).

---

## Flows

### Create and submit

```mermaid
sequenceDiagram
    participant U as Creator
    participant UI as NewRequestDialog
    participant API as /api/requests
    participant S as service.ts
    participant DB as Postgres
    U->>UI: Title + description, "Submit for review"
    UI->>API: POST /api/requests (x-user-id)
    API->>API: requireUser + Zod parse
    API->>S: createRequest(user, input)
    S->>DB: one transaction: insert request (DRAFT) + "create" event
    DB-->>UI: 201 { data: request }
    UI->>API: POST /api/requests/:id/transition { action: "submit" }
    API->>S: transitionRequest
    S->>S: visibility → role → transition → ownership
    S->>DB: update ... where status = 'DRAFT' + event, one transaction
    DB-->>UI: 200, status SUBMITTED
    UI-->>U: Toast "Submitted for review"
```

### Review, with two reviewers acting at once

```mermaid
sequenceDiagram
    participant R1 as Reviewer A
    participant R2 as Reviewer B
    participant S as service.ts
    participant DB as Postgres
    R1->>S: approve
    R2->>S: reject "Over budget"
    S->>DB: update set APPROVED where status = 'SUBMITTED'
    S->>DB: update set REJECTED where status = 'SUBMITTED'
    DB-->>S: 1 row (A wins)
    DB-->>S: 0 rows (B lost the race)
    S-->>R1: 200 APPROVED
    S-->>R2: 409 CONFLICT, list refreshes
```

Status updates are **compare-and-set** (`WHERE status = <expected>`), so exactly one decision
wins and the history never shows two.

### Draft with AI

```mermaid
sequenceDiagram
    participant U as Creator
    participant API as /api/extract
    participant L as llm.ts
    participant M as OpenRouter
    U->>API: POST { text }
    API->>API: requireUser, CREATOR only, 5 per minute, Zod (10–4000 chars)
    API->>L: extractRequest(text)
    L->>M: system prompt (message is data) + text, 25 s timeout
    M-->>L: reply
    L->>L: strip <think>/fences, JSON.parse, createRequestSchema
    alt bad output or upstream error
        L->>M: retry once (never on 429)
    end
    L-->>U: { title, description } fills the form
    U->>U: edit, then Save as draft / Submit
```

### Every API call

```mermaid
flowchart LR
    R[Request] --> A{x-user-id known?}
    A -->|no| E401[401 UNAUTHENTICATED]
    A -->|yes| Z{Zod valid?}
    Z -->|no| E400[400 VALIDATION_ERROR]
    Z -->|yes| V{Can see it?}
    V -->|no| E404[404 NOT_FOUND]
    V -->|yes| RO{Right role?}
    RO -->|no| E403[403 FORBIDDEN_ROLE]
    RO -->|yes| T{Allowed from<br/>current status?}
    T -->|no| E409[409 INVALID_TRANSITION]
    T -->|yes| O{Owner?}
    O -->|no| E403b[403 NOT_OWNER]
    O -->|yes| C{Status unchanged<br/>since read?}
    C -->|no| E409b[409 CONFLICT]
    C -->|yes| OK[200 + event written]
```

---

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        P[app/page.tsx<br/>dashboard] --- D[RequestDrawer]
        P --- N[NewRequestDialog]
    end
    subgraph "Vercel (bom1, Mumbai)"
        RT[app/api/**/route.ts<br/>auth → Zod → service → JSON]
        SV[lib/service.ts<br/>visibility, ownership]
        WF[lib/workflow.ts<br/>transition rules]
        RP[lib/repo.ts<br/>Postgres or in-memory]
        LL[lib/llm.ts]
    end
    DB[(Supabase Postgres<br/>ap-south-1)]
    OR[OpenRouter]
    Browser -->|fetch + x-user-id| RT
    RT --> SV --> WF
    SV --> RP --> DB
    RT --> LL --> OR
```

| Layer | File | Job |
|---|---|---|
| HTTP | `app/api/**/route.ts` | Resolve the user, parse the body with Zod, call the service, return JSON. No business rules. |
| Business | `lib/service.ts` | Visibility, ownership, the order of checks, compare-and-set conflicts. |
| Rules | `lib/workflow.ts` | The transition table. Pure and unit-tested. |
| Validation | `lib/schemas.ts` | Zod schemas for every payload, shared with the LLM output. |
| Data | `lib/repo.ts` | One `Repo` interface, two implementations: Postgres and in-memory. |
| Auth | `lib/auth.ts` | Resolves the acting user from `x-user-id`; the role comes from the database. |
| AI | `lib/llm.ts` | OpenRouter call, defensive parsing, retry, timeout. |
| Errors | `lib/errors.ts` | `AppError` → `{ error: { code, message, details? } }`. |

---

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 16 tests (1 Postgres test skipped unless TEST_DATABASE_URL is set)
npm run build
```

It needs **no infrastructure**. Without `DATABASE_URL` it uses an in-memory store. Without
`OPENROUTER_API_KEY`, "Fill from a message" shows a clear `503` and everything else works.

To use Postgres, run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor
(replace `<PASSWORD>` first; the script is re-runnable and resets the tables), then set `DATABASE_URL`.

---

## Configuration

Copy `.env.example` to `.env.local`.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | no | Postgres URL. For Supabase, use the **transaction pooler** (`...pooler.supabase.com:6543`), which works from IPv4 hosts like Vercel. |
| `OPENROUTER_API_KEY` | no | Turns on AI drafting (`POST /api/extract`). |
| `OPENROUTER_MODEL` | no | Defaults to `openrouter/free`, which picks an available free model. |
| `TEST_DATABASE_URL` | no | Runs the Postgres repository test against a disposable database. |

---

## API

Every endpoint except `GET /api/users` needs the `x-user-id` header.

| Method | Path | Body | Who |
|---|---|---|---|
| GET | `/api/users` | – | anyone (powers the user switcher) |
| GET | `/api/requests` | – | Creator: own requests · Reviewer: all except drafts |
| POST | `/api/requests` | `{ title, description }` | Creator → `201`, status `DRAFT` |
| GET | `/api/requests/:id` | – | same visibility as the list; includes `events` (full history) |
| POST | `/api/requests/:id/transition` | `{ action: "submit" \| "approve" \| "reject" \| "cancel", note? }` | per the workflow; `reject` needs a `note` |
| POST | `/api/extract` | `{ text }` | Creator → `{ title, description }` |

**Validation:** title 3–120 characters, description 10–2000, note up to 500. Text is trimmed, must
contain a visible character, and may not contain control characters. Unknown fields are rejected.
Bodies over 100 KB are refused.

Errors always look like `{ "error": { "code", "message", "details?" } }`:

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON`, `REASON_REQUIRED` | Bad payload or id (`details` lists each field) |
| 401 | `UNAUTHENTICATED` | Missing or unknown `x-user-id` |
| 403 | `FORBIDDEN_ROLE`, `NOT_OWNER` | Wrong role, or a creator acting on someone else's request |
| 404 | `NOT_FOUND` | Doesn't exist, or you can't see it |
| 409 | `INVALID_TRANSITION`, `CONFLICT` | Not allowed from the current status, or it changed concurrently |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB |
| 429 | `RATE_LIMITED`, `LLM_RATE_LIMITED` | More than 5 AI drafts a minute, or the free LLM tier is busy |
| 502/503/504 | `LLM_*` | LLM unreachable, bad output, not configured, or timed out |

Example:

```bash
curl -X POST https://prewise-digital-assignment.vercel.app/api/requests/<id>/transition \
  -H "x-user-id: u_reviewer_1" -H "content-type: application/json" \
  -d '{"action":"reject","note":"Over this quarter budget"}'
```

---

## Data model

```mermaid
erDiagram
    users ||--o{ requests : creates
    users ||--o{ request_events : acts
    requests ||--o{ request_events : has
    users {
        text id PK
        text name
        user_role role "CREATOR | REVIEWER"
    }
    requests {
        uuid id PK
        text title
        text description
        request_status status "DRAFT | SUBMITTED | APPROVED | REJECTED | CANCELLED"
        text created_by FK
        timestamptz created_at
        timestamptz updated_at
    }
    request_events {
        bigint id PK
        uuid request_id FK
        text actor_id FK
        text action "create | submit | approve | reject | cancel"
        request_status from_status
        request_status to_status
        text note "max 500"
        timestamptz created_at
    }
```

Every create and transition writes a `request_events` row **in the same transaction** as the change.

---

## Tests

```bash
npm test
```

| File | Covers |
|---|---|
| `lib/workflow.test.ts` | Every valid transition, wrong role → 403, invalid transition → 409, `allowedActions` matches the table |
| `lib/service.test.ts` | Each user story through the service layer: create, submit, approve/reject, cancel, visibility, concurrency, reject reasons, history, payload validation (including invisible and control characters) |
| `lib/llm.test.ts` | Parsing messy model output (fences, prose, `<think>` blocks) and rejecting invalid output |
| `lib/repo.pg.test.ts` | Postgres compare-and-set and event writes (runs when `TEST_DATABASE_URL` is set) |

The suite always runs on the in-memory store (`lib/test-setup.ts` clears `DATABASE_URL`), so
`npm test` can never write to a real database.

---

## Security

- **The role comes from the database**, never from the client. The `x-user-id` header only says who you are.
- **RLS is on with no policies**, so Supabase's public anon key can't read or write anything.
- **Least-privilege database role:** the server connects as `app_user`, with select/insert/update only. No delete, no DDL.
- **LLM output is untrusted:** it passes the same Zod schema as user input and only fills a form.
- **Limits:** 5 AI drafts a minute per user, 100 KB body cap, strict schemas that reject unknown fields.
- **Headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **No secrets in the repo.** `.env.example` documents every variable.
- React escapes all user text, so HTML and script payloads display as plain text.

---

## Assumptions and design decisions

- **Authentication is mocked.** The brief asks for role-based access, not login. Real auth such as
  Supabase Auth would replace only `lib/auth.ts`.
- **"Cancel before approval"** is allowed from `DRAFT` and `SUBMITTED`.
- **Checks run in a fixed order:** visibility (404), role (403), transition (409), ownership (403).
  `NOT_OWNER` is a safeguard behind the visibility rule.
- **Rejections need a reason.** Not in the brief, but a creator can't act on a rejection without one.
  Approvals take an optional note.
- **Concurrency:** if two reviewers act at once, one wins and the other gets a 409 (`CONFLICT` or
  `INVALID_TRANSITION`, depending on timing).
- **The repository abstraction** exists because the brief requires the app to run locally without
  infrastructure, while the deployment needs data that survives restarts.
- **Region:** functions run in `bom1` (Mumbai) next to the database. From the US region each call took about 1.2 s; now about 0.45 s.
- **AI reliability:** free models are flaky, so the call retries once (never on a rate limit) and times out after 25 s.
- **UI** follows Prewise Digital's visual language: DM Sans, slate background, blue `#2563eb`, white rounded cards.

---

## Repository map

```
app/
  page.tsx                     Dashboard: user switcher, tabs, search, list
  components/
    RequestDrawer.tsx          Side panel: track, history, actions
    NewRequestDialog.tsx       Write or paste-and-draft form
    ui.tsx                     Dialog, buttons, pills, error box, API helper
  api/
    users/route.ts             GET users
    requests/route.ts          GET list, POST create
    requests/[id]/route.ts     GET one with history
    requests/[id]/transition/  POST submit / approve / reject / cancel
    extract/route.ts           POST AI draft
lib/
  workflow.ts  service.ts  repo.ts  schemas.ts  auth.ts  llm.ts  errors.ts
  *.test.ts    test-setup.ts
supabase/schema.sql            Tables, enums, RLS, least-privilege role, seed users
docs/screenshots/              Images in this README
vercel.json                    Pins functions to Mumbai
```

---

## Known limits

- Auth is a header, by design. Anyone with the URL can act as any demo user.
- The AI rate limit counts per server instance, not globally.
- Free LLM models can take up to 40 s or be rate-limited; the error is shown in the dialog.
- There is no delete; requests end in a terminal state instead.
