"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { allowedActions, STATUSES, type Action, type Status } from "@/lib/workflow";
import type { RequestRow, User } from "@/lib/repo";

type ApiError = { code: string; message: string; details?: { path: string; message: string }[] };

const STATUS_STYLE: Record<Status, string> = {
  DRAFT: "bg-stone-200 text-stone-700",
  SUBMITTED: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-rose-100 text-rose-800",
  CANCELLED: "bg-stone-100 text-stone-500 line-through",
};
const ACTION_STYLE: Record<Action, string> = {
  submit: "bg-stone-900 text-white hover:bg-stone-700",
  approve: "bg-emerald-700 text-white hover:bg-emerald-600",
  reject: "bg-rose-700 text-white hover:bg-rose-600",
  cancel: "border border-stone-300 text-stone-700 hover:bg-stone-100",
};

export default function Home() {
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("");
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const user = users.find((u) => u.id === userId);

  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T | null> => {
      const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", "x-user-id": userId } });
      setError(null);
      const body = await res.json().catch(() => ({ error: { code: "NETWORK", message: "Bad response" } }));
      if (!res.ok) { setError(body.error); return null; }
      return body.data as T;
    },
    [userId],
  );

  const load = useCallback(async () => {
    if (userId) setRequests((await api<RequestRow[]>("/api/requests")) ?? []);
  }, [api, userId]);

  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then((b) => {
      setUsers(b.data ?? []);
      setUserId(localStorage.getItem("userId") ?? b.data?.[0]?.id ?? "");
    });
  }, []);
  useEffect(() => {
    if (!userId) return;
    localStorage.setItem("userId", userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- api() only sets state after an await
    api<RequestRow[]>("/api/requests").then((d) => setRequests(d ?? []));
  }, [userId, api]);

  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, requests.filter((r) => r.status === s).length])), [requests]);
  const shown = filter === "ALL" ? requests : requests.filter((r) => r.status === filter);

  async function act(id: string, action: Action) {
    setBusy(true);
    if (await api(`/api/requests/${id}/transition`, { method: "POST", body: JSON.stringify({ action }) })) await load();
    setBusy(false);
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Request workflow</h1>
          <p className="text-sm text-stone-500">Draft → Submitted → Approved / Rejected. Rules are enforced by the API.</p>
        </div>
        <label className="flex flex-col text-xs font-medium text-stone-500">
          Acting as
          <select value={userId} onChange={(e) => setUserId(e.target.value)}
            className="mt-1 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900">
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
      </header>

      {error && (
        <div role="alert" className="mb-6 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <div className="flex justify-between gap-4">
            <span><strong className="font-mono text-xs">{error.code}</strong> · {error.message}</span>
            <button onClick={() => setError(null)} aria-label="Dismiss" className="text-rose-500">✕</button>
          </div>
          {error.details && Array.isArray(error.details) && (
            <ul className="mt-1 list-disc pl-5">{error.details.map((d, i) => <li key={i}>{d.path && <b>{d.path}: </b>}{d.message}</li>)}</ul>
          )}
        </div>
      )}

      <section className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STATUSES.map((s) => (
          <button key={s} onClick={() => setFilter(filter === s ? "ALL" : s)}
            className={`rounded-lg border bg-white p-3 text-left transition ${filter === s ? "border-stone-900" : "border-stone-200 hover:border-stone-400"}`}>
            <div className="text-xs uppercase tracking-wide text-stone-500">{s.toLowerCase()}</div>
            <div className="text-2xl font-semibold tabular-nums">{counts[s]}</div>
          </button>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="flex flex-col gap-3">
          {shown.length === 0 && (
            <p className="rounded-lg border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500">
              {user?.role === "REVIEWER" ? "Nothing submitted for review yet." : "No requests yet. Create one to get started."}
            </p>
          )}
          {shown.map((r) => (
            <article key={r.id} className="rounded-lg border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-medium">{r.title}</h2>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{r.status}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-stone-600">{r.description}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-stone-400">
                  {users.find((u) => u.id === r.createdBy)?.name ?? r.createdBy} · {new Date(r.updatedAt).toLocaleString()}
                </span>
                <div className="flex gap-2">
                  {user && allowedActions(r.status, user.role).map((a) => (
                    <button key={a} disabled={busy} onClick={() => act(r.id, a)}
                      className={`rounded-md px-3 py-1.5 text-sm capitalize disabled:opacity-50 ${ACTION_STYLE[a]}`}>{a}</button>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </section>

        {user?.role === "CREATOR" && <CreateForm api={api} onCreated={load} />}
      </div>
    </main>
  );
}

function CreateForm({ api, onCreated }: {
  api: <T>(path: string, init?: RequestInit) => Promise<T | null>;
  onCreated: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState<"" | "create" | "extract">("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy("create");
    if (await api("/api/requests", { method: "POST", body: JSON.stringify({ title, description }) })) {
      setTitle(""); setDescription(""); await onCreated();
    }
    setBusy("");
  }

  async function extract() {
    setBusy("extract");
    const out = await api<{ title: string; description: string }>("/api/extract", { method: "POST", body: JSON.stringify({ text: freeText }) });
    if (out) { setTitle(out.title); setDescription(out.description); }
    setBusy("");
  }

  return (
    <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-6">
      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="mb-1 font-medium">Draft with AI</h2>
        <p className="mb-2 text-xs text-stone-500">Paste a message or email; the LLM fills in the form below.</p>
        <textarea value={freeText} onChange={(e) => setFreeText(e.target.value)} rows={4} aria-label="Free text"
          placeholder="e.g. Hey, can we get 2 new monitors for the design team before Jan 10? Budget approx 40k."
          className="w-full rounded-md border border-stone-300 p-2 text-sm" />
        <button onClick={extract} disabled={!!busy}
          className="mt-2 w-full rounded-md border border-stone-300 py-2 text-sm hover:bg-stone-100 disabled:opacity-50">
          {busy === "extract" ? "Extracting…" : "Extract fields"}
        </button>
      </div>

      <form onSubmit={create} className="rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="mb-3 font-medium">New request</h2>
        <label className="mb-1 block text-xs font-medium text-stone-500" htmlFor="title">Title</label>
        <input id="title" value={title} onChange={(e) => setTitle(e.target.value)}
          className="mb-3 w-full rounded-md border border-stone-300 p-2 text-sm" />
        <label className="mb-1 block text-xs font-medium text-stone-500" htmlFor="desc">Description</label>
        <textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={5}
          className="mb-3 w-full rounded-md border border-stone-300 p-2 text-sm" />
        <button disabled={!!busy} className="w-full rounded-md bg-stone-900 py-2 text-sm text-white hover:bg-stone-700 disabled:opacity-50">
          {busy === "create" ? "Saving…" : "Save as draft"}
        </button>
      </form>
    </aside>
  );
}
