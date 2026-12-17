// Data access. Uses Postgres (Supabase) when DATABASE_URL is set, otherwise an in-memory store
// so the app runs locally with zero infrastructure.
import postgres from "postgres";
import type { Role, Status } from "./workflow";

export type User = { id: string; name: string; role: Role };
export type RequestRow = {
  id: string; title: string; description: string; status: Status;
  createdBy: string; createdAt: string; updatedAt: string;
};

export interface Repo {
  getUser(id: string): Promise<User | null>;
  listUsers(): Promise<User[]>;
  listRequests(filter: { createdBy?: string; excludeDraft?: boolean }): Promise<RequestRow[]>;
  getRequest(id: string): Promise<RequestRow | null>;
  createRequest(data: { title: string; description: string; createdBy: string }): Promise<RequestRow>;
  /** Compare-and-set: only updates if status is still `from`. Returns null if it changed concurrently. */
  updateStatus(id: string, from: Status, to: Status): Promise<RequestRow | null>;
}

const SEED_USERS: User[] = [
  { id: "u_creator_1", name: "Alice (Creator)", role: "CREATOR" },
  { id: "u_creator_2", name: "Bob (Creator)", role: "CREATOR" },
  { id: "u_reviewer_1", name: "Riya (Reviewer)", role: "REVIEWER" },
];

function memoryRepo(): Repo {
  const requests = new Map<string, RequestRow>();
  const byNewest = (a: RequestRow, b: RequestRow) => b.createdAt.localeCompare(a.createdAt);
  return {
    async getUser(id) { return SEED_USERS.find((u) => u.id === id) ?? null; },
    async listUsers() { return SEED_USERS; },
    async listRequests({ createdBy, excludeDraft }) {
      return [...requests.values()]
        .filter((r) => (!createdBy || r.createdBy === createdBy) && (!excludeDraft || r.status !== "DRAFT"))
        .sort(byNewest);
    },
    async getRequest(id) { return requests.get(id) ?? null; },
    async createRequest(d) {
      const now = new Date().toISOString();
      const row: RequestRow = { id: crypto.randomUUID(), ...d, status: "DRAFT", createdAt: now, updatedAt: now };
      requests.set(row.id, row);
      return row;
    },
    async updateStatus(id, from, to) {
      const r = requests.get(id);
      if (!r || r.status !== from) return null;
      const next = { ...r, status: to, updatedAt: new Date().toISOString() };
      requests.set(id, next);
      return next;
    },
  };
}

function pgRepo(url: string): Repo {
  // prepare:false is required by Supabase's transaction pooler (port 6543).
  const sql = postgres(url, { prepare: false, max: 3 });
  const cols = sql`id, title, description, status, created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"`;
  return {
    async getUser(id) { return (await sql<User[]>`select id, name, role from users where id = ${id}`)[0] ?? null; },
    async listUsers() { return sql<User[]>`select id, name, role from users order by role, id`; },
    async listRequests({ createdBy, excludeDraft }) {
      return sql<RequestRow[]>`select ${cols} from requests where true
        ${createdBy ? sql`and created_by = ${createdBy}` : sql``}
        ${excludeDraft ? sql`and status <> 'DRAFT'` : sql``}
        order by created_at desc`;
    },
    async getRequest(id) { return (await sql<RequestRow[]>`select ${cols} from requests where id = ${id}`)[0] ?? null; },
    async createRequest(d) {
      return (await sql<RequestRow[]>`insert into requests (title, description, created_by)
        values (${d.title}, ${d.description}, ${d.createdBy}) returning ${cols}`)[0];
    },
    async updateStatus(id, from, to) {
      return (await sql<RequestRow[]>`update requests set status = ${to}, updated_at = now()
        where id = ${id} and status = ${from} returning ${cols}`)[0] ?? null;
    },
  };
}

const g = globalThis as unknown as { __repo?: Repo };
export const repo: Repo = (g.__repo ??= process.env.DATABASE_URL ? pgRepo(process.env.DATABASE_URL) : memoryRepo());
