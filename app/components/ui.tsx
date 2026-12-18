"use client";

import { useEffect, useRef } from "react";
import type { Status } from "@/lib/workflow";
import type { User } from "@/lib/repo";

export type ApiError = { code: string; message: string; details?: { path: string; message: string }[] };
/** Calls the API; errors go to `onError` when given (e.g. inside a dialog), otherwise to the page-level toast. */
export type Api = <T>(path: string, init?: RequestInit, onError?: (e: ApiError | null) => void) => Promise<T | null>;

export const STATUS_LABEL: Record<Status, string> = {
  DRAFT: "Draft", SUBMITTED: "Waiting for review", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled",
};
const STATUS_STYLE: Record<Status, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SUBMITTED: "bg-blue-50 text-blue-700",
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-500",
};
const DOT: Record<Status, string> = {
  DRAFT: "bg-slate-400", SUBMITTED: "bg-blue-500", APPROVED: "bg-emerald-500", REJECTED: "bg-rose-500", CANCELLED: "bg-slate-300",
};

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`pill inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[status]}`}>
      <span className={`size-1.5 rounded-full ${DOT[status]}`} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

const AVATAR = ["bg-blue-600", "bg-violet-600", "bg-emerald-600", "bg-amber-600"];
export function Avatar({ user, size = "size-7" }: { user?: User; size?: string }) {
  const initials = user?.name.split(" ").map((p) => p[0]).join("").slice(0, 2) ?? "?";
  const color = AVATAR[[...(user?.id ?? "")].reduce((h, c) => (h * 32 + c.charCodeAt(0)) % 9973, 7) % AVATAR.length];
  return <span className={`${size} ${color} grid shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white`} aria-hidden>{initials}</span>;
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function timeAgo(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  for (const [unit, sec] of [["day", 86400], ["hour", 3600], ["minute", 60]] as const)
    if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), unit);
  return "just now";
}
export const fullDate = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** Native modal <dialog>: gives focus trapping, Escape-to-close and a backdrop for free. */
export function Dialog({ open, onClose, className, children, label }: {
  open: boolean; onClose: () => void; className: string; children: React.ReactNode; label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) { d.showModal(); d.querySelector<HTMLElement>("[data-autofocus]")?.focus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={`bg-white text-slate-900 ${className}`}>
      {children}
    </dialog>
  );
}

export function ErrorBox({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
      <p>{error.message}</p>
      {Array.isArray(error.details) && error.details.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">{error.details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>
      )}
    </div>
  );
}

export const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/10";
export const btn = {
  primary: "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50",
  secondary: "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50",
  danger: "inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50",
  success: "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50",
};
