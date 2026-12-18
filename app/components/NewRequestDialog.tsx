"use client";

import { useRef, useState } from "react";
import type { RequestRow } from "@/lib/repo";
import { btn, Dialog, ErrorBox, input, type Api, type ApiError } from "./ui";

export function NewRequestDialog({ open, onClose, api, onCreated }: {
  open: boolean; onClose: () => void; api: Api; onCreated: (r: RequestRow, submitted: boolean) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} label="New request"
      className="modal m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl p-0 shadow-2xl">
      <Form api={api} onClose={onClose} onCreated={onCreated} />
    </Dialog>
  );
}

function Form({ api, onClose, onCreated }: { api: Api; onClose: () => void; onCreated: (r: RequestRow, submitted: boolean) => void }) {
  const [mode, setMode] = useState<"write" | "ai">("write");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"" | "draft" | "submit" | "extract">("");
  const [error, setError] = useState<ApiError | null>(null);
  const [filledByAi, setFilledByAi] = useState(false);
  const inFlight = useRef(false); // sync guard: `busy` state lags behind rapid clicks

  async function call<T>(path: string, body: unknown) {
    const r = await api<T>(path, { method: "POST", body: JSON.stringify(body) }, setError);
    return r;
  }

  async function once(kind: typeof busy, work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(kind);
    try { await work(); } finally { inFlight.current = false; setBusy(""); }
  }

  const extract = () => once("extract", async () => {
    const out = await call<{ title: string; description: string }>("/api/extract", { text: message });
    if (out) { setTitle(out.title); setDescription(out.description); setFilledByAi(true); setMode("write"); }
  });

  const save = (submit: boolean) => once(submit ? "submit" : "draft", async () => {
    const r = await call<RequestRow>("/api/requests", { title, description });
    if (r && submit) {
      const s = await call<RequestRow>(`/api/requests/${r.id}/transition`, { action: "submit" });
      onCreated(s ?? r, !!s);
    } else if (r) onCreated(r, false);
  });

  const t = title.trim().length, d = description.trim().length;
  return (
    <div className="flex max-h-[90dvh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <h2 className="text-lg font-semibold">New request</h2>
        <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">
          <svg viewBox="0 0 20 20" className="size-5" fill="currentColor"><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg>
        </button>
      </div>

      <div className="flex gap-1 border-b border-slate-200 px-6" role="tablist">
        {([["write", "Write it yourself"], ["ai", "Fill from a message"]] as const).map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`-mb-px border-b-2 px-1 py-3 text-sm font-medium mr-4 ${mode === m ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {l}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <ErrorBox error={error} />
        {mode === "ai" ? (
          <div>
            <label htmlFor="msg" className="mb-1.5 block text-sm font-medium text-slate-700">Paste an email or chat message</label>
            <textarea id="msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={7} maxLength={4000} className={input}
              placeholder="Hi, the design team needs two 27-inch monitors before 10 Jan. The current ones flicker. Budget is about ₹40,000." />
            <p className="mt-2 text-xs text-slate-500">AI pulls out a title and description. You can edit both before saving.</p>
          </div>
        ) : (
          <>
            {filledByAi && <p className="rounded-lg bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800">Filled in by AI from your message. Check it before saving.</p>}
            <Field id="title" label="Title" n={t} min={3} max={120}>
              <input id="title" value={title} onChange={(e) => { setTitle(e.target.value); setError(null); }} maxLength={120} className={input}
                placeholder="Buy two monitors for the design team" data-autofocus />
            </Field>
            <Field id="desc" label="Description" n={d} min={10} max={2000}>
              <textarea id="desc" value={description} onChange={(e) => { setDescription(e.target.value); setError(null); }} rows={6} maxLength={2000} className={input}
                placeholder="What do you need, why, by when, and roughly what will it cost?" />
            </Field>
          </>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
        {mode === "ai" ? (
          <button onClick={extract} disabled={!!busy || message.trim().length < 10} className={btn.primary}>
            {busy === "extract" ? <><Spinner /> Reading message…</> : "Fill in the form"}
          </button>
        ) : (
          <>
            <button onClick={() => save(false)} disabled={!!busy} className={btn.secondary}>{busy === "draft" ? <><Spinner /> Saving…</> : "Save as draft"}</button>
            <button onClick={() => save(true)} disabled={!!busy} className={btn.primary}>{busy === "submit" ? <><Spinner /> Submitting…</> : "Submit for review"}</button>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ id, label, n, min, max, children }: { id: string; label: string; n: number; min: number; max: number; children: React.ReactNode }) {
  const short = n > 0 && n < min;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">{label}</label>
        <span className={`text-xs tabular-nums ${short ? "text-rose-600" : "text-slate-400"}`}>{short ? `At least ${min} characters, ` : ""}{n}/{max}</span>
      </div>
      {children}
    </div>
  );
}

export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />;
}
