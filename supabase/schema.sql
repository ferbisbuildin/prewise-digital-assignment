-- Run in the Supabase SQL editor. Replace <PASSWORD> before running.
-- Re-runnable: it drops and recreates everything (all request data is lost).
begin;
drop table if exists request_events, requests, users cascade;
drop type if exists request_status, user_role cascade;
create type user_role as enum ('CREATOR','REVIEWER');
create type request_status as enum ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED');
create table users (id text primary key, name text not null, role user_role not null);
create table requests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  status request_status not null default 'DRAFT',
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on requests(created_by);
-- RLS on with no policies: the public REST API (anon key) cannot read or write anything.
alter table users enable row level security;
alter table requests enable row level security;
insert into users values ('u_creator_1','Aarav Sharma','CREATOR'),('u_creator_2','Priya Mehta','CREATOR'),('u_reviewer_1','Riya Kapoor','REVIEWER');
-- Least-privilege role used only by the Next.js server (no delete, no DDL).
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_user') then
    create role app_user login password '<PASSWORD>' bypassrls;
  end if;
end $$;
grant usage on schema public to app_user;
grant select on users to app_user;
grant select, insert, update on requests to app_user;

-- Audit trail: one row per create/transition, written in the same transaction as the change.
create table request_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references requests(id),
  actor_id text not null references users(id),
  action text not null check (action in ('create','submit','approve','reject','cancel')),
  from_status request_status,
  to_status request_status not null,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index on request_events(request_id, created_at);
alter table request_events enable row level security;
grant select, insert on request_events to app_user;
commit;
