begin;

alter table public.equipment_requests
  add column if not exists decline_reason text,
  add column if not exists approved_by_name text;

create sequence if not exists public.request_seq start 1000;
create sequence if not exists public.account_request_seq start 1000;

select setval(
  'public.request_seq',
  greatest(
    (select last_value from public.request_seq),
    (select coalesce(max(substring(request_code from '^REQ-([0-9]+)$')::bigint), 999)
     from public.equipment_requests)
  ),
  true
);
select setval(
  'public.account_request_seq',
  greatest(
    (select last_value from public.account_request_seq),
    (select coalesce(max(substring(request_code from '^ACC-([0-9]+)$')::bigint), 999)
     from public.account_requests)
  ),
  true
);

create or replace function public.next_request_number()
returns bigint language sql as $$ select nextval('public.request_seq') $$;
create or replace function public.next_account_request_number()
returns bigint language sql as $$ select nextval('public.account_request_seq') $$;

grant select, insert, update, delete on table
  public.members, public.pending_signups, public.password_resets,
  public.equipment, public.equipment_requests, public.account_requests
  to service_role;
grant select, insert on table public.admins, public.audit_logs to service_role;
grant usage on sequence public.request_seq, public.account_request_seq to service_role;
grant execute on function public.next_request_number(), public.next_account_request_number()
  to service_role;

notify pgrst, 'reload schema';

commit;
