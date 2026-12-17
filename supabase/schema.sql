-- Run once in the Supabase SQL editor. Replace <PASSWORD> before running.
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
insert into users values ('u_creator_1','Alice (Creator)','CREATOR'),('u_creator_2','Bob (Creator)','CREATOR'),('u_reviewer_1','Riya (Reviewer)','REVIEWER');
-- Least-privilege role used only by the Next.js server (no delete, no DDL).
create role app_user login password '<PASSWORD>' bypassrls;
grant usage on schema public to app_user;
grant select on users to app_user;
grant select, insert, update on requests to app_user;
