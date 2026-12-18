// Data access. Uses Postgres (Supabase) when DATABASE_URL is set, otherwise an in-memory store
// so the app runs locally with zero infrastructure.
import postgres from "postgres";
import type { Action, Role, Status } from "./workflow";

export type User = { id: string; name: string; role: Role };
export type RequestRow = {
  id: string; title: string; description: string; status: Status;
  createdBy: string; createdAt: string; updatedAt: string;
};
export type RequestEvent = {
  id: string; action: Action | "create"; fromStatus: Status | null; toStatus: Status;
  note: string | null; actorId: string; createdAt: string;
};
export type Change = { id: string; from: Status; to: Status; actorId: string; action: Action; note?: string };

export interface Repo {
  getUser(id: string): Promise<User | null>;
  listUsers(): Promise<User[]>;
  listRequests(filter: { createdBy?: string; excludeDraft?: boolean }): Promise<RequestRow[]>;
  getRequest(id: string): Promise<RequestRow | null>;
  listEvents(requestId: string): Promise<RequestEvent[]>;
  /** Creates a DRAFT and its "create" event atomically. */
  createRequest(data: { title: string; description: string; createdBy: string }): Promise<RequestRow>;
  /** Compare-and-set: only updates if status is still `from`, and records the event atomically. Returns null if it changed concurrently. */
  updateStatus(change: Change): Promise<RequestRow | null>;
}

const SEED_USERS: User[] = [
  { id: "u_creator_1", name: "Aarav Sharma", role: "CREATOR" },
  { id: "u_creator_2", name: "Priya Mehta", role: "CREATOR" },
  { id: "u_reviewer_1", name: "Riya Kapoor", role: "REVIEWER" },
];

export function memoryRepo(): Repo {
  const requests = new Map<string, RequestRow>();
  const events: (RequestEvent & { requestId: string })[] = [];
  const byNewest = (a: RequestRow, b: RequestRow) => b.updatedAt.localeCompare(a.updatedAt);
  const log = (requestId: string, e: Omit<RequestEvent, "id" | "createdAt">, at: string) =>
    events.push({ ...e, requestId, id: String(events.length + 1), createdAt: at });
  return {
    async getUser(id) { return SEED_USERS.find((u) => u.id === id) ?? null; },
    async listUsers() { return SEED_USERS; },
    async listRequests({ createdBy, excludeDraft }) {
      return [...requests.values()]
        .filter((r) => (!createdBy || r.createdBy === createdBy) && (!excludeDraft || r.status !== "DRAFT"))
        .sort(byNewest);
    },
    async getRequest(id) { return requests.get(id) ?? null; },
    async listEvents(requestId) {
      return events.filter((e) => e.requestId === requestId).map(({ requestId, ...e }) => (void requestId, e));
    },
    async createRequest(d) {
      const now = new Date().toISOString();
      const row: RequestRow = { id: crypto.randomUUID(), ...d, status: "DRAFT", createdAt: now, updatedAt: now };
      requests.set(row.id, row);
      log(row.id, { action: "create", fromStatus: null, toStatus: "DRAFT", note: null, actorId: d.createdBy }, now);
      return row;
    },
    async updateStatus({ id, from, to, actorId, action, note }) {
      const r = requests.get(id);
      if (!r || r.status !== from) return null;
      const now = new Date().toISOString();
      const next = { ...r, status: to, updatedAt: now };
      requests.set(id, next);
      log(id, { action, fromStatus: from, toStatus: to, note: note ?? null, actorId }, now);
      return next;
    },
  };
}

export function pgRepo(url: string): Repo {
  // prepare:false is required by Supabase's transaction pooler (port 6543).
  const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 10, idle_timeout: 20 });
  const cols = sql`id, title, description, status, created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"`;
  // shortcut: users are seed data, so they're cached per instance; drop the cache once users can be edited.
  let users: Promise<User[]> | null = null;
  const allUsers = () => (users ??= sql<User[]>`select id, name, role from users order by role, id`.then((u) => [...u]).catch((e) => { users = null; throw e; }));
  return {
    async getUser(id) { return (await allUsers()).find((u) => u.id === id) ?? null; },
    listUsers: allUsers,
    async listRequests({ createdBy, excludeDraft }) {
      return sql<RequestRow[]>`select ${cols} from requests where true
        ${createdBy ? sql`and created_by = ${createdBy}` : sql``}
        ${excludeDraft ? sql`and status <> 'DRAFT'` : sql``}
        order by updated_at desc`;
    },
    async getRequest(id) { return (await sql<RequestRow[]>`select ${cols} from requests where id = ${id}`)[0] ?? null; },
    async listEvents(requestId) {
      return sql<RequestEvent[]>`select id::text, action, from_status as "fromStatus", to_status as "toStatus", note,
        actor_id as "actorId", created_at as "createdAt" from request_events where request_id = ${requestId} order by created_at, id`;
    },
    async createRequest(d) {
      return sql.begin(async (tx) => {
        const [row] = await tx<RequestRow[]>`insert into requests (title, description, created_by)
          values (${d.title}, ${d.description}, ${d.createdBy}) returning ${cols}`;
        await tx`insert into request_events (request_id, actor_id, action, to_status) values (${row.id}, ${d.createdBy}, 'create', 'DRAFT')`;
        return row;
      }) as Promise<RequestRow>;
    },
    async updateStatus({ id, from, to, actorId, action, note }) {
      return sql.begin(async (tx) => {
        const [row] = await tx<RequestRow[]>`update requests set status = ${to}, updated_at = now()
          where id = ${id} and status = ${from} returning ${cols}`;
        if (!row) return null;
        await tx`insert into request_events (request_id, actor_id, action, from_status, to_status, note)
          values (${id}, ${actorId}, ${action}, ${from}, ${to}, ${note ?? null})`;
        return row;
      }) as Promise<RequestRow | null>;
    },
  };
}

const g = globalThis as unknown as { __repo?: Repo };
export const repo: Repo = (g.__repo ??= process.env.DATABASE_URL ? pgRepo(process.env.DATABASE_URL) : memoryRepo());
