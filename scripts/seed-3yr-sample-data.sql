-- JDJS University Equipment Borrowing System
-- 3-Year Historical Sample Data (Dec 2023 – Dec 2026)
-- Safe & idempotent: uses existing members and equipment rows in Supabase.
-- Run this in Supabase Dashboard → SQL Editor.

begin;

do $$
declare
  v_member_count int;
  v_eq_count int;
  v_idx int;
  v_member record;
  v_eq record;
  v_days_ago int;
  v_created_at timestamptz;
  v_start_date date;
  v_due_date date;
  v_req_type text;
  v_status text;
  v_code text;
  v_reason text;
  v_decline_reason text;
begin
  select count(*) into v_member_count from public.members;
  select count(*) into v_eq_count from public.equipment;

  if v_member_count = 0 or v_eq_count = 0 then
    raise exception 'Please ensure public.members and public.equipment have at least 1 row before seeding sample history.';
  end if;

  -- Generate 60 historical equipment & facility requests spread from 3 years ago (1095 days) up to today
  for v_idx in 1..60 loop
    -- Pick a member in round-robin order
    select id, email, full_name
      into v_member
      from public.members
     order by created_at asc
     offset ((v_idx - 1) % v_member_count)
     limit 1;

    -- Pick an equipment/facility item in round-robin order
    select id, name, category, storage_location
      into v_eq
      from public.equipment
     order by numeric_id asc
     offset ((v_idx * 3 - 1) % v_eq_count)
     limit 1;

    -- Spread dates evenly from ~1095 days ago (3 years) up to 0 days ago (today)
    v_days_ago := round(((60 - v_idx)::numeric / 59.0) * 1095)::int;
    v_created_at := now() - make_interval(days => v_days_ago, hours => (v_idx % 9) + 8);
    v_start_date := (v_created_at at time zone 'Asia/Manila')::date;
    v_due_date := v_start_date + ((v_idx % 3) + 1);

    if v_eq.category = 'Campus Facilities' then
      v_req_type := 'Request';
    elsif v_idx % 4 = 0 then
      v_req_type := 'Reserve';
    else
      v_req_type := 'Borrow';
    end if;

    -- Historical records (> 7 days old) are Returned or Declined so live inventory stays accurate;
    -- only the most recent items may be Returned/Declined.
    if v_idx % 7 = 0 then
      v_status := 'Declined';
      v_decline_reason := 'Schedule conflicted with an official university department activity.';
    else
      v_status := 'Returned';
      v_decline_reason := null;
    end if;

    v_reason := case (v_idx % 6)
      when 0 then 'Laboratory experiment & practicum'
      when 1 then 'PE / Intramurals practice session'
      when 2 then 'Student council & organization event'
      when 3 then 'Academic film & media documentation'
      when 4 then 'DRRM safety & first-aid drill'
      else 'Departmental classroom demonstration'
    end;

    v_code := 'HIST-' || lpad(v_idx::text, 4, '0');

    if exists (select 1 from public.equipment_requests where request_code = v_code) then
      continue;
    end if;

    insert into public.equipment_requests (
      request_code,
      borrower_name,
      email,
      member_id,
      equipment_id,
      equipment_name,
      category,
      storage_location,
      request_type,
      status,
      reason,
      letter_file_name,
      approved_by,
      approved_by_name,
      approved_at,
      decline_reason,
      start_date,
      due_date,
      pickup_time,
      due_time,
      created_at,
      updated_at
    )
    values (
      v_code,
      v_member.full_name,
      v_member.email,
      v_member.id,
      v_eq.id,
      v_eq.name,
      v_eq.category,
      v_eq.storage_location,
      v_req_type,
      v_status,
      v_reason,
      'request-letter-' || lower(v_code) || '.pdf',
      null,
      case when v_status = 'Returned' then 'Equipment Control Admin' else null end,
      case when v_status = 'Returned' then v_created_at + interval '45 minutes' else null end,
      v_decline_reason,
      v_start_date,
      v_due_date,
      '09:00',
      '16:00',
      v_created_at,
      v_created_at + interval '2 days'
    )
    on conflict (request_code) do nothing;

    insert into public.audit_logs (
      timestamp,
      actor_name,
      actor_email,
      actor_role,
      category,
      action,
      target,
      details
    )
    values (
      v_created_at,
      v_member.full_name,
      v_member.email,
      'Member',
      'Borrow',
      case
        when v_req_type = 'Reserve' then 'Reserve Request Submitted'
        when v_req_type = 'Request' then 'Facility Request Submitted'
        else 'Borrow Request Submitted'
      end,
      v_code || ' · ' || v_eq.name,
      v_start_date::text || ' → ' || v_due_date::text || ' — "' || v_reason || '"'
    );
  end loop;
end $$;

commit;
