"use client";

import { useCallback, useEffect, useState } from "react";
import { allowedActions, type Action, type Status } from "@/lib/workflow";
import type { RequestEvent, RequestRow, User } from "@/lib/repo";
import { Avatar, btn, Dialog, ErrorBox, fullDate, input, StatusPill, timeAgo, type Api, type ApiError } from "./ui";
import { Spinner } from "./NewRequestDialog";

type Detail = RequestRow & { events: RequestEvent[] };

const DOT: Record<Status, string> = { DRAFT: "bg-slate-400", SUBMITTED: "bg-blue-600", APPROVED: "bg-emerald-500", REJECTED: "bg-rose-500", CANCELLED: "bg-slate-300" };

const VERB: Record<RequestEvent["action"], string> = {
  create: "created the draft", submit: "submitted it for review", approve: "approved it", reject: "rejected it", cancel: "cancelled it",
};

export function RequestDrawer({ id, open, onClose, api, me, users, onChanged }: {
  id: string | null; open: boolean; onClose: () => void; api: Api; me: User; users: User[]; onChanged: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} label="Request details"
      className="drawer m-0 ml-auto h-dvh max-h-dvh w-full max-w-lg p-0 shadow-2xl sm:rounded-l-2xl">
      {id && <Body key={id} id={id} api={api} me={me} users={users} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function Body({ id, api, me, users, onClose, onChanged }: {
  id: string; api: Api; me: User; users: User[]; onClose: () => void; onChanged: () => void;
}) {
  const [r, setR] = useState<Detail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [intent, setIntent] = useState<Action | null>(null); // action awaiting confirmation / reason
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const userOf = (uid: string) => users.find((u) => u.id === uid);

  const load = useCallback(() => api<Detail>(`/api/requests/${id}`, undefined, setError).then((d) => d && setR(d)), [api, id]);
  useEffect(() => { load(); }, [load]);

  async function run(action: Action) {
    setBusy(true);
    const out = await api<RequestRow>(`/api/requests/${id}/transition`, { method: "POST", body: JSON.stringify({ action, note }) }, setError);
    if (out) { setIntent(null); setNote(""); onChanged(); }
    await load(); // also refreshes after a 409 so the drawer shows the real current state
    setBusy(false);
  }

  if (!r) return (
    <div className="flex h-full flex-col p-6">
      <Header onClose={onClose} />
      {error ? <ErrorBox error={error} /> : <div className="space-y-3"><div className="h-7 w-2/3 animate-pulse rounded bg-slate-100" /><div className="h-24 animate-pulse rounded bg-slate-100" /></div>}
    </div>
  );

  const actions = allowedActions(r.status, me.role);
  const owner = userOf(r.createdBy);
  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto p-6">
        <Header onClose={onClose} />
        <StatusPill status={r.status} />
        <h2 className="mt-3 text-xl font-semibold leading-snug break-words">{r.title}</h2>
        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          <Avatar user={owner} size="size-5" /> {owner?.name ?? r.createdBy}, {timeAgo(r.createdAt)}
        </div>
        <p className="mt-5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-700">{r.description}</p>

        <Track events={r.events} status={r.status} />

        <h3 className="mb-3 mt-8 text-sm font-semibold text-slate-900">History</h3>
        <ol className="relative space-y-5 border-l border-slate-200 pl-5">
          {r.events.map((e) => (
            <li key={e.id} className="relative">
              <span className={`absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-white ${DOT[e.toStatus]}`} aria-hidden />
              <p className="text-sm text-slate-700"><span className="font-medium text-slate-900">{userOf(e.actorId)?.name ?? e.actorId}</span> {VERB[e.action]}</p>
              <time className="text-xs text-slate-400" dateTime={e.createdAt} title={fullDate(e.createdAt)}>{fullDate(e.createdAt)}</time>
              {e.note && <blockquote className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">“{e.note}”</blockquote>}
            </li>
          ))}
        </ol>
      </div>

      {(actions.length > 0 || error) && (
        <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-4 sm:px-6">
          <ErrorBox error={error} />
          {intent && (intent === "reject" || intent === "approve") && (
            <div>
              <label htmlFor="note" className="mb-1.5 block text-sm font-medium text-slate-700">
                {intent === "reject" ? "Why are you rejecting it?" : "Note for the creator (optional)"}
              </label>
              <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className={input} autoFocus
                placeholder={intent === "reject" ? "e.g. Over this quarter's budget. Resubmit in April." : "e.g. Go ahead, order through procurement."} />
            </div>
          )}
          {intent === "cancel" && <p className="text-sm text-slate-700">Cancel this request? This can&apos;t be undone.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {intent ? (
              <>
                <button onClick={() => { setIntent(null); setNote(""); setError(null); }} disabled={busy} className={btn.secondary}>Back</button>
                <button onClick={() => run(intent)} disabled={busy || (intent === "reject" && !note.trim())}
                  className={intent === "approve" ? btn.success : btn.danger}>
                  {busy && <Spinner />}{intent === "approve" ? "Approve request" : intent === "reject" ? "Reject request" : "Cancel request"}
                </button>
              </>
            ) : actions.map((a) => (
              a === "submit"
                ? <button key={a} onClick={() => run(a)} disabled={busy} className={btn.primary}>{busy && <Spinner />}Submit for review</button>
                : <button key={a} onClick={() => setIntent(a)} disabled={busy} className={a === "approve" ? btn.success : a === "reject" ? btn.secondary : btn.secondary}>
                    {a === "approve" ? "Approve" : a === "reject" ? "Reject" : "Cancel request"}
                  </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Header({ onClose }: { onClose: () => void }) {
  return (
    <div className="mb-5 flex justify-end">
      <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close details">
        <svg viewBox="0 0 20 20" className="size-5" fill="currentColor"><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg>
      </button>
    </div>
  );
}

/** The workflow path: Draft → Submitted → outcome, lit up as far as this request has travelled. */
function Track({ events, status }: { events: RequestEvent[]; status: Status }) {
  const reached = new Set(events.map((e) => e.toStatus));
  const end: Status = status === "REJECTED" || status === "CANCELLED" ? status : "APPROVED";
  const steps: Status[] = status === "CANCELLED" && !reached.has("SUBMITTED") ? ["DRAFT", "CANCELLED"] : ["DRAFT", "SUBMITTED", end];
  const tone = (s: Status) => s === "REJECTED" ? "bg-rose-500" : s === "CANCELLED" ? "bg-slate-400" : s === "APPROVED" ? "bg-emerald-500" : "bg-blue-600";
  const name: Record<Status, string> = { DRAFT: "Draft", SUBMITTED: "Submitted", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" };
  return (
    <ol className="mt-7 flex items-start rounded-xl border border-slate-200 p-4" aria-label="Workflow progress">
      {steps.map((s, i) => {
        const on = reached.has(s);
        const current = s === status;
        return (
          <li key={s} className="flex flex-1 flex-col items-center gap-2 text-center">
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "" : on ? tone(s) : "bg-slate-200"}`} />
              <span className={`grid size-6 shrink-0 place-items-center rounded-full text-white ${on ? tone(s) : "border-2 border-dashed border-slate-300 bg-white"} ${current ? "ring-4 ring-offset-0 " + (s === "SUBMITTED" ? "ring-blue-100" : s === "APPROVED" ? "ring-emerald-100" : s === "REJECTED" ? "ring-rose-100" : "ring-slate-100") : ""}`}>
                {on && <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor"><path d="M12.7 4.3a1 1 0 0 1 0 1.4l-5.5 5.5a1 1 0 0 1-1.4 0L3.3 8.7a1 1 0 1 1 1.4-1.4l1.8 1.8 4.8-4.8a1 1 0 0 1 1.4 0Z" /></svg>}
              </span>
              <span className={`h-0.5 flex-1 ${i === steps.length - 1 ? "" : reached.has(steps[i + 1]) ? tone(steps[i + 1]) : "bg-slate-200"}`} />
            </div>
            <span className={`text-xs ${current ? "font-semibold text-slate-900" : on ? "text-slate-600" : "text-slate-400"}`}>
              {!on && s === "APPROVED" ? "Decision" : name[s]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
