"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Status } from "@/lib/workflow";
import type { RequestRow, User } from "@/lib/repo";
import { Avatar, btn, StatusPill, STATUS_LABEL, timeAgo, type Api, type ApiError } from "./components/ui";
import { NewRequestDialog } from "./components/NewRequestDialog";
import { RequestDrawer } from "./components/RequestDrawer";

type Tab = Status | "ALL";
const TABS: Record<User["role"], Tab[]> = {
  CREATOR: ["ALL", "DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"],
  REVIEWER: ["SUBMITTED", "APPROVED", "REJECTED", "CANCELLED", "ALL"],
};
const TAB_LABEL = (t: Tab) => (t === "ALL" ? "All" : t === "DRAFT" ? "Drafts" : STATUS_LABEL[t]);
const ROLE_LABEL = { CREATOR: "Creator", REVIEWER: "Reviewer" };

type Toast = { kind: "ok" | "error"; text: string };

export default function Home() {
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("");
  const [requests, setRequests] = useState<RequestRow[] | null>(null);
  const [tab, setTab] = useState<Tab>("ALL");
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // kept after close so the drawer can animate out with its content
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formKey, setFormKey] = useState(0); // fresh form each time the dialog opens
  const [creating, setCreating] = useState(false);
  const [entered, setEntered] = useState(false); // list entrance plays once, on first data
  const me = users.find((u) => u.id === userId);

  const api: Api = useCallback(async <T,>(path: string, init?: RequestInit, onError?: (e: ApiError | null) => void) => {
    const fail = (e: ApiError) => (onError ? onError(e) : setToast({ kind: "error", text: e.message }));
    try {
      const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", "x-user-id": userId } });
      const body = await res.json().catch(() => null);
      if (!res.ok) { fail(body?.error ?? { code: "HTTP_" + res.status, message: `The server returned an error (${res.status}). Try again.` }); return null; }
      onError?.(null);
      return body.data as T;
    } catch {
      fail({ code: "NETWORK_ERROR", message: "Can't reach the server. Check your connection and try again." });
      return null;
    }
  }, [userId]);

  const load = useCallback(async () => {
    const d = await api<RequestRow[]>("/api/requests");
    if (d) setRequests(d);
  }, [api]);

  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then((b) => {
      const list: User[] = b.data ?? [];
      const saved = localStorage.getItem("userId");
      const id = list.some((u) => u.id === saved) ? saved! : list[0]?.id ?? "";
      setUsers(list);
      setUserId(id);
      setTab(list.find((u) => u.id === id)?.role === "REVIEWER" ? "SUBMITTED" : "ALL");
    }).catch(() => setToast({ kind: "error", text: "Can't load users. Refresh the page to try again." }));
  }, []);

  useEffect(() => {
    if (!userId) return;
    localStorage.setItem("userId", userId);
    let live = true; // a slow response for the previous user must not overwrite this user's list
    api<RequestRow[]>("/api/requests").then((d) => { if (live) setRequests(d ?? []); });
    return () => { live = false; };
  }, [userId, api]);

  // Back (gesture or button) closes an open overlay instead of leaving the app.
  const overlay = drawerOpen || creating;
  useEffect(() => {
    if (!overlay) return;
    history.pushState({ overlay: true }, "");
    const onPop = () => { setDrawerOpen(false); setCreating(false); };
    addEventListener("popstate", onPop);
    return () => {
      removeEventListener("popstate", onPop);
      if (history.state?.overlay) history.back(); // closed from the UI: drop our entry
    };
  }, [overlay]);

  useEffect(() => {
    if (toast?.kind !== "ok") return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  function openNew() { setFormKey((k) => k + 1); setCreating(true); }

  function switchUser(u: User) {
    if (u.id === userId) return;
    setUserId(u.id); setRequests(null); setDrawerOpen(false); setEntered(false); setQuery(""); setToast(null);
    setTab(u.role === "REVIEWER" ? "SUBMITTED" : "ALL");
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: requests?.length ?? 0 };
    for (const r of requests ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [requests]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (requests ?? []).filter((r) => (tab === "ALL" || r.status === tab) &&
      (!q || r.title.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)));
  }, [requests, tab, query]);

  const userOf = (id: string) => users.find((u) => u.id === id);

  return (
    <div className="flex-1">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-blue-600 text-sm font-bold text-white">P</span>
            <span className="font-semibold">Prewise Digital <span className="font-normal text-slate-500">Assignment</span></span>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Switch user">
            {users.map((u) => (
              <button key={u.id} role="radio" aria-checked={u.id === userId} onClick={() => switchUser(u)}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition ${u.id === userId ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                <Avatar user={u} size="size-6" />
                <span className="leading-tight">
                  <span className={`block font-medium ${u.id === userId ? "text-slate-900" : ""}`}>{u.name.split(" ")[0]}</span>
                  <span className="block text-[11px] text-slate-500">{ROLE_LABEL[u.role]}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight">{me?.role === "REVIEWER" ? "Review requests" : "My requests"}</h1>
            <p className="mt-1 text-slate-600">
              {me?.role === "REVIEWER"
                ? `${counts.SUBMITTED ?? 0} waiting for your decision.`
                : "Draft a request, submit it for review and follow it to a decision."}
            </p>
          </div>
          {me?.role === "CREATOR" && (
            <button onClick={() => openNew()} className={btn.primary}>
              <svg viewBox="0 0 20 20" className="size-4" fill="currentColor" aria-hidden><path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" /></svg>
              New request
            </button>
          )}
        </div>

        <div className="mt-7 flex flex-col gap-3 border-b border-slate-200 md:flex-row md:items-end md:justify-between">
          <div role="tablist" className="tabs -mb-px flex gap-5 overflow-x-auto" aria-label="Filter by status">
            {me && TABS[me.role].map((t) => (
              <button key={t} onClick={() => setTab(t)} role="tab" aria-selected={tab === t}
                className={`flex shrink-0 items-center gap-2 border-b-2 pb-3 text-sm font-medium ${tab === t ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                {TAB_LABEL(t)}
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${tab === t ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>{requests ? counts[t] ?? 0 : "·"}</span>
              </button>
            ))}
          </div>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search requests" aria-label="Search requests"
            className="mb-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/10 md:w-64" />
        </div>

        <section className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-busy={requests === null}>
          {requests === null ? (
            <ul className="divide-y divide-slate-100">{[0, 1, 2].map((i) => (
              <li key={i} className="space-y-2 p-5"><div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" /><div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" /></li>
            ))}</ul>
          ) : shown.length === 0 ? (
            <Empty tab={tab} role={me?.role} searching={!!query.trim()} onNew={() => openNew()} />
          ) : (
            <ul className={`divide-y divide-slate-100 ${entered ? "" : "enter"}`} onAnimationEnd={() => setEntered(true)}>
              {shown.map((r) => {
                const owner = userOf(r.createdBy);
                return (
                  <li key={r.id}>
                    <button onClick={() => { setOpenId(r.id); setDrawerOpen(true); }} className="row grid w-full gap-x-6 gap-y-2 px-5 py-4 text-left focus-visible:-outline-offset-2 sm:grid-cols-[1fr_auto]">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-900">{r.title}</span>
                        <span className="mt-0.5 block truncate text-sm text-slate-500">{r.description}</span>
                      </span>
                      <span className="flex items-center gap-4 sm:justify-end">
                        <StatusPill status={r.status} />
                        {me?.role === "REVIEWER" && <span className="hidden items-center gap-1.5 text-sm text-slate-600 md:flex"><Avatar user={owner} size="size-5" />{owner?.name.split(" ")[0]}</span>}
                        <time className="w-24 text-right text-xs text-slate-400" dateTime={r.updatedAt}>{timeAgo(r.updatedAt)}</time>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {me && (
        <>
          <RequestDrawer id={openId} open={drawerOpen} onClose={() => setDrawerOpen(false)} api={api} me={me} users={users}
            onChanged={() => load()} />
          <NewRequestDialog key={formKey} open={creating} onClose={() => setCreating(false)} api={api}
            onCreated={(r, submitted) => {
              setCreating(false);
              setToast({ kind: "ok", text: `${submitted ? "Submitted for review" : "Saved as draft"}: ${r.title}` });
              setTab("ALL"); setQuery("");
              load();
            }} />
        </>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {toast && (
          <div role={toast.kind === "error" ? "alert" : "status"}
            className={`toast pointer-events-auto flex max-w-lg items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${toast.kind === "ok" ? "bg-slate-900 text-white" : "border border-rose-200 bg-rose-50 text-rose-800"}`}>
            <span className="min-w-0 break-words">{toast.text}</span>
            <button onClick={() => setToast(null)} aria-label="Dismiss" className="opacity-60 hover:opacity-100">✕</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ tab, role, searching, onNew }: { tab: Tab; role?: User["role"]; searching: boolean; onNew: () => void }) {
  const text = searching ? "No requests match your search."
    : role === "REVIEWER" && tab === "SUBMITTED" ? "Nothing is waiting for review. New submissions will show up here."
    : tab === "ALL" && role === "CREATOR" ? "You haven't created any requests yet."
    : `No ${TAB_LABEL(tab).toLowerCase()} requests.`;
  return (
    <div className="px-6 py-16 text-center">
      <p className="text-slate-600">{text}</p>
      {role === "CREATOR" && tab === "ALL" && !searching && <button onClick={onNew} className={`${btn.primary} mt-4`}>Create your first request</button>}
    </div>
  );
}
