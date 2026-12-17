"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { allowedActions, STATUSES, type Action, type Status } from "@/lib/workflow";
import type { RequestRow, User } from "@/lib/repo";

type ApiError = { code: string; message: string; details?: { path: string; message: string }[] };
type Api = <T>(path: string, init?: RequestInit) => Promise<T | null>;

const STATUS_STYLE: Record<Status, string> = {
  DRAFT: "bg-gray-100 text-gray-700 ring-gray-200",
  SUBMITTED: "bg-blue-50 text-blue-700 ring-blue-200",
  APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  CANCELLED: "bg-gray-50 text-gray-500 ring-gray-200",
};
const ACTION_STYLE: Record<Action, string> = {
  submit: "bg-primary text-white hover:bg-blue-700",
  approve: "bg-emerald-600 text-white hover:bg-emerald-700",
  reject: "border border-rose-300 text-rose-700 hover:bg-rose-50",
  cancel: "border border-gray-300 text-gray-700 hover:bg-gray-50",
};
const DONE: Record<Action, string> = { submit: "submitted for review", approve: "approved", reject: "rejected", cancel: "cancelled" };
const NEEDS_CONFIRM: Action[] = ["reject", "cancel"];
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export default function Home() {
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("");
  const [requests, setRequests] = useState<RequestRow[] | null>(null);
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(""); // "<id>:<action>" while in flight or awaiting confirmation
  const user = users.find((u) => u.id === userId);

  const api: Api = useCallback(
    async <T,>(path: string, init?: RequestInit) => {
      let body;
      try {
        const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", "x-user-id": userId } });
        body = await res.json();
        if (!res.ok) { setError(body.error); setNotice(""); return null; }
      } catch {
        setError({ code: "NETWORK_ERROR", message: "Could not reach the server. Check your connection." });
        return null;
      }
      setError(null);
      return body.data as T;
    },
    [userId],
  );

  const load = useCallback(async () => {
    const data = await api<RequestRow[]>("/api/requests");
    if (data) setRequests(data);
  }, [api]);

  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then((b) => {
      const list: User[] = b.data ?? [];
      setUsers(list);
      const saved = localStorage.getItem("userId");
      setUserId(list.some((u) => u.id === saved) ? saved! : list[0]?.id ?? "");
    }).catch(() => setError({ code: "NETWORK_ERROR", message: "Could not load users." }));
  }, []);

  useEffect(() => {
    if (!userId) return;
    localStorage.setItem("userId", userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- api() only sets state after an await
    api<RequestRow[]>("/api/requests").then((d) => setRequests(d ?? []));
  }, [userId, api]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const list = useMemo(() => requests ?? [], [requests]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, list.filter((r) => r.status === s).length])), [list]);
  const shown = filter === "ALL" ? list : list.filter((r) => r.status === filter);

  function switchUser(id: string) {
    setUserId(id); setRequests(null); setFilter("ALL"); setError(null); setNotice(""); setPending("");
  }

  async function act(r: RequestRow, action: Action) {
    const key = `${r.id}:${action}`;
    if (NEEDS_CONFIRM.includes(action) && pending !== `confirm:${key}`) { setPending(`confirm:${key}`); return; }
    setPending(key);
    const ok = await api(`/api/requests/${r.id}/transition`, { method: "POST", body: JSON.stringify({ action }) });
    if (ok) setNotice(`“${r.title}” ${DONE[action]}.`);
    await load(); // refresh even on failure: the error may mean our copy is stale
    setPending("");
  }

  return (
    <div className="flex-1">
      <header className="border-b border-gray-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-sm font-bold text-white">P</span>
            <span className="text-lg font-semibold tracking-tight">Prewise Digital <span className="text-primary">Assignment</span></span>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-500">
            <span className="hidden sm:inline">Acting as</span>
            <select value={userId} onChange={(e) => switchUser(e.target.value)} aria-label="Acting as user"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500">
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {user?.role === "REVIEWER" ? <>Review <Gradient>requests</Gradient></> : <>Your <Gradient>requests</Gradient></>}
          </h1>
          <p className="mt-2 text-gray-600">
            {user?.role === "REVIEWER"
              ? "Approve or reject requests that creators have submitted."
              : "Draft a request, submit it for review, and track it to a decision."}
          </p>
        </div>

        <div aria-live="polite">
          {notice && <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
          {error && (
            <div role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <div className="flex items-start justify-between gap-4">
                <span><span className="mr-2 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-xs">{error.code}</span>{error.message}</span>
                <button onClick={() => setError(null)} aria-label="Dismiss error" className="text-rose-500 hover:text-rose-700">✕</button>
              </div>
              {Array.isArray(error.details) && error.details.length > 0 && (
                <ul className="mt-2 list-disc pl-5">{error.details.map((d, i) => <li key={i}>{d.path && <b>{d.path}: </b>}{d.message}</li>)}</ul>
              )}
            </div>
          )}
        </div>

        <section className={`mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 ${user?.role === "REVIEWER" ? "lg:grid-cols-4" : "lg:grid-cols-5"}`} aria-label="Filter by status">
          {STATUSES.filter((s) => s !== "DRAFT" || user?.role !== "REVIEWER").map((s) => (
            <button key={s} onClick={() => setFilter(filter === s ? "ALL" : s)} aria-pressed={filter === s}
              className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${filter === s ? "border-primary ring-2 ring-blue-100" : "border-gray-200 hover:border-gray-300"}`}>
              <div className="text-xs font-medium uppercase tracking-wide text-gray-500">{label(s)}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{requests ? counts[s] : "–"}</div>
            </button>
          ))}
        </section>

        <div className={`grid gap-6 ${user?.role === "CREATOR" ? "lg:grid-cols-[1fr_22rem]" : ""}`}>
          <section className="flex flex-col gap-3" aria-busy={requests === null}>
            {filter !== "ALL" && (
              <div className="flex items-center justify-between text-sm text-gray-500">
                <span>Showing {label(filter)} ({shown.length})</span>
                <button onClick={() => setFilter("ALL")} className="font-medium text-primary hover:underline">Show all</button>
              </div>
            )}
            {requests === null && [0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl border border-gray-200 bg-white" />)}
            {requests && shown.length === 0 && (
              <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">
                {filter !== "ALL" ? `No ${label(filter).toLowerCase()} requests.`
                  : user?.role === "REVIEWER" ? "Nothing has been submitted for review yet." : "No requests yet. Create your first one."}
              </p>
            )}
            {requests && shown.map((r) => (
              <article key={r.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold break-words text-gray-900">{r.title}</h2>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${STATUS_STYLE[r.status]}`}>{label(r.status)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-gray-600">{r.description}</p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-gray-400">
                    {users.find((u) => u.id === r.createdBy)?.name ?? r.createdBy} · updated {new Date(r.updatedAt).toLocaleString()}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {user && allowedActions(r.status, user.role).map((a) => {
                      const confirming = pending === `confirm:${r.id}:${a}`;
                      return (
                        <button key={a} disabled={!!pending && !pending.startsWith("confirm:")} onClick={() => act(r, a)}
                          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition disabled:opacity-50 ${confirming ? "bg-rose-600 text-white" : ACTION_STYLE[a]}`}>
                          {pending === `${r.id}:${a}` ? "Working…" : confirming ? `Confirm ${a}?` : label(a)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </article>
            ))}
          </section>

          {user?.role === "CREATOR" && (
            <CreateForm key={user.id} api={api} onCreated={async (t) => { setNotice(`Draft “${t}” created.`); setFilter("ALL"); await load(); }} />
          )}
        </div>
      </main>
    </div>
  );
}

function Gradient({ children }: { children: React.ReactNode }) {
  return <span className="bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">{children}</span>;
}

const field = "w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-blue-100";

function CreateForm({ api, onCreated }: { api: Api; onCreated: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState<"" | "create" | "extract">("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy("create");
    const r = await api<RequestRow>("/api/requests", { method: "POST", body: JSON.stringify({ title, description }) });
    if (r) { setTitle(""); setDescription(""); await onCreated(r.title); }
    setBusy("");
  }

  async function extract() {
    setBusy("extract");
    const out = await api<{ title: string; description: string }>("/api/extract", { method: "POST", body: JSON.stringify({ text: freeText }) });
    if (out) { setTitle(out.title); setDescription(out.description); setFreeText(""); }
    setBusy("");
  }

  return (
    <aside className="order-first flex flex-col gap-4 self-start lg:order-none lg:sticky lg:top-6">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="rounded-md bg-gradient-to-r from-blue-600 to-purple-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">AI</span>
          Draft from a message
        </h2>
        <p className="mb-3 mt-1 text-xs text-gray-500">Paste an email or chat message and AI fills in the form below. Check it before saving.</p>
        <textarea value={freeText} onChange={(e) => setFreeText(e.target.value)} rows={4} maxLength={4000} aria-label="Message to extract from"
          placeholder="e.g. Hey, can we get 2 new monitors for the design team before Jan 10? Budget is about ₹40k."
          className={field} />
        <button type="button" onClick={extract} disabled={!!busy || freeText.trim().length < 10}
          className="mt-2 w-full rounded-lg border border-gray-300 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
          {busy === "extract" ? "Extracting…" : "Extract fields"}
        </button>
      </div>

      <form onSubmit={create} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" noValidate>
        <h2 className="mb-4 font-semibold">New request</h2>
        <Counter label="Title" htmlFor="title" n={title.trim().length} min={3} max={120} />
        <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={`${field} mb-4`} />
        <Counter label="Description" htmlFor="desc" n={description.trim().length} min={10} max={2000} />
        <textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={2000} className={`${field} mb-4`} />
        <button disabled={!!busy} className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {busy === "create" ? "Saving…" : "Save as draft"}
        </button>
      </form>
    </aside>
  );
}

function Counter({ label, htmlFor, n, min, max }: { label: string; htmlFor: string; n: number; min: number; max: number }) {
  return (
    <div className="mb-1.5 flex justify-between text-xs">
      <label htmlFor={htmlFor} className="font-medium text-gray-700">{label}</label>
      <span className={n > 0 && n < min ? "text-rose-600" : "text-gray-400"}>{n > 0 && n < min ? `min ${min} · ` : ""}{n}/{max}</span>
    </div>
  );
}
