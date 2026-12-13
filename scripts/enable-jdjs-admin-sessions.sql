begin;

create table if not exists public.equipment_admin_sessions (
  session_hash text primary key,
  admin_id text not null,
  email text not null,
  access_token text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_equipment_admin_sessions_expiry
  on public.equipment_admin_sessions (expires_at);

alter table public.equipment_admin_sessions enable row level security;
revoke all on table public.equipment_admin_sessions from public, anon, authenticated;
grant select, insert, delete on table public.equipment_admin_sessions to service_role;

notify pgrst, 'reload schema';

commit;
