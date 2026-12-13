-- JDJS Equipment Borrowing System — Supabase (Postgres) schema
-- Run in Supabase Dashboard → SQL Editor.
-- Auth is handled by Supabase Auth (auth.users); profiles live in public.members.

-- ============================================================
-- Auto-update updated_at
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ============================================================
-- Members (students / faculty / staff who borrow equipment)
-- id matches auth.users.id so Supabase Auth sessions map directly.
-- ============================================================
create table if not exists public.members (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text not null unique,
  full_name           text not null,
  last_name           text not null,
  first_name          text not null,
  middle_name         text,
  middle_initial      text,
  extension           text,
  sex                 text,
  birthdate           date,
  contact_number      text,
  member_role         text check (member_role in ('Student', 'Faculty', 'Staff')),
  member_id           text,
  course              text,
  profile_completed   boolean not null default false,
  avatar_url          text,
  id_card_url         text,
  id_verified         boolean not null default false,
  deactivated         boolean not null default false,
  deactivation_reasons text[],
  deactivation_note   text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_members_email on public.members (email);
create index if not exists idx_members_member_id on public.members (member_id);
create unique index if not exists idx_members_member_id_digits_unique
  on public.members ((regexp_replace(member_id, '\D', '', 'g')))
  where member_id is not null and regexp_replace(member_id, '\D', '', 'g') <> '';

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at
  before update on public.members
  for each row execute function public.set_updated_at();

-- ============================================================
-- Admins (also Supabase Auth users; role enforced in app)
-- ============================================================
create table if not exists public.admins (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text not null unique,
  full_name      text not null,
  department     text not null,
  admin_id       text,
  contact_number text,
  role_title     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

drop trigger if exists trg_admins_updated_at on public.admins;
create trigger trg_admins_updated_at
  before update on public.admins
  for each row execute function public.set_updated_at();

-- ============================================================
-- Pending signups (email verification codes)
-- ============================================================
create table if not exists public.pending_signups (
  id                uuid primary key default gen_random_uuid(),
  email             text not null unique,
  last_name         text not null,
  first_name        text not null,
  middle_initial    text,
  extension         text,
  sex               text,
  birthdate         date,
  contact_number    text,
  verification_code text not null,
  -- Temporary plaintext password held only until email verification
  -- completes and the Supabase Auth user is created. Row is deleted after.
  password          text not null,
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now()
);

-- ============================================================
-- Request code sequences (REQ-#### / ACC-####)
-- ============================================================
create sequence if not exists public.request_seq start 1000;
create sequence if not exists public.account_request_seq start 1000;

create or replace function public.next_request_number()
returns bigint language sql as $$ select nextval('public.request_seq') $$;

create or replace function public.next_account_request_number()
returns bigint language sql as $$ select nextval('public.account_request_seq') $$;

-- ============================================================
-- Password resets
-- ============================================================
create table if not exists public.password_resets (
  email      text primary key,
  code       text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Equipment catalog
-- ============================================================
create table if not exists public.equipment (
  id               uuid primary key default gen_random_uuid(),
  numeric_id       integer not null unique,
  name             text not null,
  brand_model      text,
  serial_code      text,
  category         text not null,
  storage_location text,
  condition        text not null default 'Good'
                   check (condition in ('Good', 'Under Maintenance', 'Needs Repair')),
  total_units      integer not null default 1 check (total_units >= 0),
  available_units  integer not null default 1 check (available_units >= 0),
  image_url        text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (available_units <= total_units)
);

create index if not exists idx_equipment_category on public.equipment (category);

drop trigger if exists trg_equipment_updated_at on public.equipment;
create trigger trg_equipment_updated_at
  before update on public.equipment
  for each row execute function public.set_updated_at();

-- ============================================================
-- Equipment requests (borrow / reserve / request)
-- ============================================================
create table if not exists public.equipment_requests (
  id                      uuid primary key default gen_random_uuid(),
  request_code            text not null unique,
  borrower_name           text not null,
  email                   text not null references public.members (email),
  member_id               uuid references public.members (id),
  equipment_id            uuid not null references public.equipment (id),
  equipment_name          text not null,
  category                text not null,
  storage_location        text,
  request_type            text not null default 'Borrow'
                          check (request_type in ('Borrow', 'Reserve', 'Request')),
  status                  text not null default 'Pending'
                          check (status in ('Pending', 'Approved', 'Declined', 'Returned')),
  reason                  text,
  letter_file_name        text,
  letter_file_url         text,
  signed_letter_file_name text,
  signed_letter_file_url  text,
  admin_signature_url     text,
  approved_by             text,
  approved_by_name        text,
  approved_at             timestamptz,
  decline_reason          text,
  start_date              date,
  due_date                date,
  pickup_time             text,
  due_time                text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists idx_requests_email on public.equipment_requests (email);
create index if not exists idx_requests_status on public.equipment_requests (status);
create index if not exists idx_requests_equipment on public.equipment_requests (equipment_id);

drop trigger if exists trg_requests_updated_at on public.equipment_requests;
create trigger trg_requests_updated_at
  before update on public.equipment_requests
  for each row execute function public.set_updated_at();

-- ============================================================
-- Account action requests (deactivate / delete member accounts)
-- ============================================================
create table if not exists public.account_requests (
  id            uuid primary key default gen_random_uuid(),
  request_code  text not null unique,
  email         text not null references public.members (email),
  full_name     text not null,
  member_role   text,
  member_id     text,
  action        text not null check (action in ('deactivate', 'delete')),
  reasons       text[] not null default '{}',
  reason_note   text,
  status        text not null default 'Pending'
                check (status in ('Pending', 'Approved', 'Declined')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists trg_account_requests_updated_at on public.account_requests;
create trigger trg_account_requests_updated_at
  before update on public.account_requests
  for each row execute function public.set_updated_at();

-- ============================================================
-- Audit log
-- ============================================================
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  timestamp   timestamptz not null default now(),
  actor_name  text not null,
  actor_email text not null,
  actor_role  text not null check (actor_role in ('Admin', 'Member', 'System')),
  category    text not null check (category in ('Borrow', 'Inventory', 'Account', 'Auth')),
  action      text not null,
  target      text not null,
  details     text
);

create index if not exists idx_audit_timestamp on public.audit_logs (timestamp desc);
create index if not exists idx_audit_actor on public.audit_logs (actor_email);

-- ============================================================
-- Storage bucket for avatars, ID cards, and signed letters
-- ============================================================
insert into storage.buckets (id, name, public)
values ('jdjs-files', 'jdjs-files', true)
on conflict (id) do nothing;

-- Members can upload/read their own folder: <member_id>/...
create policy "members manage own files"
on storage.objects for all
using (
  bucket_id = 'jdjs-files'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'jdjs-files'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- ============================================================
-- Row Level Security
-- Enable RLS, then lock down writes to the service role / server
-- (your API routes). Members may read their own rows.
-- ============================================================
alter table public.members            enable row level security;
alter table public.admins             enable row level security;
alter table public.pending_signups    enable row level security;
alter table public.password_resets    enable row level security;
alter table public.equipment          enable row level security;
alter table public.equipment_requests enable row level security;
alter table public.account_requests   enable row level security;
alter table public.audit_logs         enable row level security;

grant select, insert, update, delete on table
  public.members, public.pending_signups, public.password_resets,
  public.equipment, public.equipment_requests, public.account_requests
  to service_role;
grant select, insert on table public.admins, public.audit_logs to service_role;
grant usage on sequence public.request_seq, public.account_request_seq to service_role;
grant execute on function public.next_request_number(), public.next_account_request_number()
  to service_role;

-- Members: read own profile
create policy "members read own row"
on public.members for select
using (auth.uid() = id);

-- Members: read own requests
create policy "members read own requests"
on public.equipment_requests for select
using (auth.uid() = member_id);

-- Members: read own account requests
create policy "members read own account requests"
on public.account_requests for select
using (auth.uid() = (
  select id from public.members where email = account_requests.email
));

-- Everyone (anon + auth): read equipment catalog
create policy "public read equipment"
on public.equipment for select
using (true);

-- Everyone: read colleges/courses come from JDJS, not this DB.

-- NOTE: writes (insert/update/delete) are intentionally not granted to
-- anon/authenticated here — perform them from your Next.js API routes
-- using the Supabase service role key server-side.

-- ============================================================
-- Seed the equipment catalog (idempotent — safe to re-run)
-- ============================================================
insert into public.equipment
  (numeric_id, name, brand_model, serial_code, category, storage_location, condition, total_units, available_units)
values
  (11, 'Microscope', 'Olympus CX23 Binocular', 'SL-201', 'Science Lab', 'Science Lab · Optics Cabinet S1', 'Good', 12, 10),
  (14, 'Beaker & Flask Set', 'Pyrex Glassware Set', 'SL-204', 'Science Lab', 'Science Lab · Glassware Shelf S2', 'Good', 15, 13),
  (19, 'Safety Goggles', '3M Anti-Fog Lab Goggles', 'SL-209', 'Science Lab', 'Science Lab · Safety Locker S4', 'Good', 25, 20),
  (20, 'Anatomy Model', 'Human Torso Classroom Model', 'SL-210', 'Science Lab', 'Science Lab · Biology Display S4', 'Good', 3, 3),
  (84, 'Solar System', 'Manual Planetary Orrery Model', 'SL-211', 'Science Lab', 'Science Lab · Astronomy Shelf S1', 'Good', 3, 3),
  (85, 'Lab Gown', 'Protective Laboratory Gown', 'SL-212', 'Science Lab', 'Science Lab · Safety Locker S4', 'Good', 20, 18),
  (29, 'Scoreboard', 'Portable Whiteboard Scoreboard', 'SR-301', 'Sports Room', 'Sports Room · Coach Desk S1', 'Good', 3, 3),
  (22, 'Volleyball', 'Mikasa Official Volleyball', 'SR-302', 'Sports Room', 'Sports Room · Ball Cage S1', 'Good', 6, 5),
  (21, 'Basketball', 'Molten Official Size 7', 'SR-303', 'Sports Room', 'Sports Room · Ball Cage S1', 'Good', 12, 9),
  (25, 'Soccer Ball', 'Adidas Official Size 5', 'SR-304', 'Sports Room', 'Sports Room · Ball Cage S1', 'Good', 8, 7),
  (24, 'Table Tennis', 'Butterfly Paddles + Balls', 'SR-305', 'Sports Room', 'Sports Room · Racket Locker S2', 'Good', 8, 6),
  (23, 'Badminton', 'Yonex Rackets + Shuttlecocks', 'SR-306', 'Sports Room', 'Sports Room · Racket Locker S2', 'Good', 14, 11),
  (57, 'Volleyball Net', 'Official Tension Volleyball Net', 'SR-307', 'Sports Room', 'Sports Room · Net Rack S2', 'Good', 4, 4),
  (58, 'Badminton Net', 'Standard Court Badminton Net', 'SR-308', 'Sports Room', 'Sports Room · Net Rack S2', 'Good', 6, 5),
  (26, 'Yoga Mat', 'Non-Slip Exercise Mat', 'SR-309', 'Sports Room', 'Sports Room · Mat Stack S3', 'Good', 16, 14),
  (27, 'Training Cones', 'Agility Cones Set', 'SR-310', 'Sports Room', 'Sports Room · Field Gear Bin S3', 'Good', 6, 5),
  (28, 'Stopwatch', 'Casio Digital Stopwatch', 'SR-311', 'Sports Room', 'Sports Room · Coach Desk S1', 'Good', 10, 8),
  (59, 'Chessboard', 'Wooden Chessboard & Pieces', 'SR-312', 'Sports Room', 'Sports Room · Board Games Shelf S4', 'Good', 10, 9),
  (60, 'Chess Timer', 'DGT Digital Chess Clock', 'SR-313', 'Sports Room', 'Sports Room · Board Games Shelf S4', 'Good', 8, 7),
  (61, 'Scrabble', 'Classic Scrabble Board Game', 'SR-314', 'Sports Room', 'Sports Room · Board Games Shelf S4', 'Good', 8, 7),
  (62, 'Jenga', 'Classic Wooden Block Tower', 'SR-315', 'Sports Room', 'Sports Room · Board Games Shelf S4', 'Good', 8, 8),
  (63, 'Jumping Ropes', 'Adjustable Speed Jump Rope', 'SR-316', 'Sports Room', 'Sports Room · Field Gear Bin S3', 'Good', 15, 13),
  (64, 'Hula Hoops', 'Lightweight Fitness Hoop', 'SR-317', 'Sports Room', 'Sports Room · Field Gear Bin S3', 'Good', 12, 10),
  (65, 'Frisbee', 'Ultimate Sport Flying Disc', 'SR-318', 'Sports Room', 'Sports Room · Field Gear Bin S3', 'Good', 10, 9),
  (30, 'Camera', 'Canon EOS 1500D DSLR', 'MS-401', 'Media Studio', 'Media Studio · Dry Cabinet M1', 'Good', 5, 4),
  (31, 'Camera Tripod', 'Manfrotto Aluminum Tripod', 'MS-402', 'Media Studio', 'Media Studio · Grip Rack M1', 'Good', 6, 5),
  (32, 'Camera Gimbal', 'DJI RS 3 Mini Stabilizer', 'MS-403', 'Media Studio', 'Media Studio · Dry Cabinet M1', 'Good', 4, 3),
  (33, 'Wireless Microphone', 'Rode Wireless GO II', 'MS-404', 'Media Studio', 'Media Studio · Audio Drawer M2', 'Good', 6, 5),
  (36, 'Projector', 'Epson Classroom Projector', 'MS-407', 'Media Studio', 'Media Studio · AV Shelf M3', 'Good', 8, 6),
  (37, 'Projector Screen', '100-Inch Tripod Screen', 'MS-408', 'Media Studio', 'Media Studio · AV Shelf M3', 'Good', 5, 4),
  (38, 'Video Switcher', 'Blackmagic ATEM Mini Pro', 'MS-409', 'Media Studio', 'Media Studio · Control Desk M2', 'Good', 3, 3),
  (67, 'Speaker', 'Studio Monitor Speaker Pair', 'MS-410', 'Media Studio', 'Media Studio · Audio Shelf M2', 'Good', 6, 5),
  (68, 'Microphone', 'Handheld Dynamic Microphone', 'MS-411', 'Media Studio', 'Media Studio · Audio Drawer M2', 'Good', 10, 8),
  (69, 'HDMI Cable', 'Braided High-Speed HDMI Cable', 'MS-412', 'Media Studio', 'Media Studio · Cable Bin M3', 'Good', 20, 18),
  (39, 'First Aid Kit', 'Emergency Responder Medical Bag', 'DR-501', 'DRRM', 'DRRM · Readiness Locker D1', 'Good', 8, 7),
  (40, 'Spineboard', 'Ferno Emergency Spineboard', 'DR-502', 'DRRM', 'DRRM · Rescue Bay D1', 'Good', 4, 4),
  (41, 'Stretcher', 'Folding Aluminum Stretcher', 'DR-503', 'DRRM', 'DRRM · Rescue Bay D1', 'Good', 4, 4),
  (42, 'AED Kit', 'AED Trainer + CPR Manikin', 'DR-504', 'DRRM', 'DRRM · Medical Cabinet D1', 'Good', 4, 3),
  (43, 'Megaphone', 'TOA 25W Shoulder Megaphone', 'DR-505', 'DRRM', 'DRRM · Comms Shelf D2', 'Good', 6, 5),
  (44, 'Two-Way Radio', 'Motorola Handheld Radio Pair', 'DR-506', 'DRRM', 'DRRM · Comms Shelf D2', 'Good', 10, 8),
  (45, 'Safety Hard Hat', '3M Helmet + Reflective Vest', 'DR-507', 'DRRM', 'DRRM · PPE Rack D2', 'Good', 20, 18),
  (46, 'Flashlight', 'Fenix Rechargeable Searchlight', 'DR-508', 'DRRM', 'DRRM · Gear Shelf D3', 'Good', 8, 7),
  (47, 'Rescue Rope', 'Petzl 30m Rope + Carabiners', 'DR-509', 'DRRM', 'DRRM · Rescue Bay D3', 'Good', 4, 4),
  (66, 'Emergency Whistle', 'High-Decibel Aluminum Whistle', 'DR-510', 'DRRM', 'DRRM · Readiness Locker D1', 'Good', 25, 22),
  (83, 'Wheelchair', 'Folding Steel Medical Wheelchair', 'DR-511', 'DRRM', 'DRRM · Rescue Bay D1', 'Good', 4, 4),
  (70, 'Chairs', 'Stackable Monoblock Chairs', 'MT-701', 'Maintenance Room', 'Maintenance Room · Storage Hallway G1', 'Good', 60, 50),
  (71, 'Tables', 'Folding Rectangular Tables', 'MT-702', 'Maintenance Room', 'Maintenance Room · Storage Hallway G1', 'Good', 20, 16),
  (73, 'Extension Cord', 'Heavy-Duty 15m Power Extension', 'MT-703', 'Maintenance Room', 'Maintenance Room · Electrical Bin G2', 'Good', 15, 12),
  (75, 'Toolbox', 'General Maintenance Tool Kit', 'MT-704', 'Maintenance Room', 'Maintenance Room · Tool Locker G3', 'Good', 6, 5),
  (76, 'Electric Fan', 'Industrial Stand Fan', 'MT-705', 'Maintenance Room', 'Maintenance Room · Storage Hallway G1', 'Good', 10, 8),
  (72, 'Ladder', 'Aluminum Folding Step Ladder', 'MT-706', 'Maintenance Room', 'Maintenance Room · Utility Bay G2', 'Good', 6, 5),
  (78, 'Campus Field', 'JDJS University Open Sports Field', 'CF-801', 'Campus Facilities', 'Sports Complex · Main Grounds', 'Good', 1, 1),
  (79, 'Audio Visual Room', 'AVR Multimedia Theater (80 Seats)', 'CF-802', 'Campus Facilities', 'Main Academic Building · 2nd Floor', 'Good', 1, 1),
  (80, 'Function Hall', 'JDJS Grand Function Hall (200 Seats)', 'CF-803', 'Campus Facilities', 'Student Center · 3rd Floor', 'Good', 1, 1),
  (81, 'Dining Hall', 'University Banquet & Dining Hall', 'CF-804', 'Campus Facilities', 'Campus Commons · Ground Floor', 'Good', 1, 1),
  (82, 'Dance Room', 'Mirrored Dance & Rehearsal Studio', 'CF-805', 'Campus Facilities', 'Cultural & PE Wing · 2nd Floor', 'Good', 1, 1),
  (86, 'Campus Gymnasium', 'Main Indoor University Gymnasium', 'CF-806', 'Campus Facilities', 'Sports Complex · Main Arena', 'Good', 1, 1)
on conflict (numeric_id) do nothing;
