-- JDJS Equipment Borrowing System — seed data
-- Paste into Supabase Dashboard → SQL Editor AFTER schema.sql.
-- Safe to re-run? Partially — auth.users/members/admins use fixed UUIDs and
-- ON CONFLICT DO NOTHING; requests/audit use fixed codes/ids too.

-- ============================================================
-- 1. Supabase Auth users (demo accounts)
--    Passwords are bcrypt-hashed via crypt(). Supabase Auth
--    requires a matching auth.identities row to log in.
-- ============================================================
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
) values
  ('00000000-0000-0000-0000-000000000000',
   '11111111-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'alex.rivera@jdjs.edu',
   crypt('password123', gen_salt('bf')),
   now(),
   '{"provider":"email","providers":["email"]}',
   '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000',
   '22222222-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'admin@jdjs.edu',
   crypt('admin123', gen_salt('bf')),
   now(),
   '{"provider":"email","providers":["email"]}',
   '{}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

insert into auth.identities (
  id, user_id, provider_id, identity_data, provider,
  last_sign_in_at, created_at, updated_at
) values
  (gen_random_uuid(),
   '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111111',
   '{"sub":"11111111-1111-4111-8111-111111111111","email":"alex.rivera@jdjs.edu"}',
   'email', now(), now(), now()),
  (gen_random_uuid(),
   '22222222-2222-4222-8222-222222222222',
   '22222222-2222-4222-8222-222222222222',
   '{"sub":"22222222-2222-4222-8222-222222222222","email":"admin@jdjs.edu"}',
   'email', now(), now(), now())
on conflict do nothing;

-- ============================================================
-- 2. Members & admins profiles
-- ============================================================
insert into public.members (
  id, email, full_name, first_name, last_name, middle_initial,
  extension, sex, contact_number, member_role, member_id, course,
  profile_completed, id_verified, deactivated, created_at
) values (
  '11111111-1111-4111-8111-111111111111',
  'alex.rivera@jdjs.edu',
  'Alex M. Rivera',
  'Alex', 'Rivera', 'M.',
  'None', 'Male', '+639171234567',
  'Student', '2026-1234', 'BS Information Systems',
  true, true, false, now()
) on conflict (id) do nothing;

insert into public.admins (
  id, email, full_name, department, admin_id, contact_number, role_title
) values (
  '22222222-2222-4222-8222-222222222222',
  'admin@jdjs.edu',
  'Elena Santos',
  'Equipment Control Office',
  'ADM-0001',
  '+639170001122',
  'Chief Equipment Administrator'
) on conflict (id) do nothing;

-- ============================================================
-- 3. Equipment catalog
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

-- ============================================================
-- 4. Sample equipment requests
--    equipment_id is resolved from numeric_id via subquery.
-- ============================================================
insert into public.equipment_requests (
  request_code, borrower_name, email, member_id, equipment_id,
  equipment_name, category, storage_location, request_type, status,
  reason, start_date, due_date, pickup_time, due_time, created_at
)
select
  'REQ-1001', 'Alex M. Rivera', 'alex.rivera@jdjs.edu',
  '11111111-1111-4111-8111-111111111111',
  e.id, e.name, e.category, e.storage_location,
  'Borrow', 'Pending',
  'Classroom presentation for IT Capstone defense.',
  current_date + 3, current_date + 4, null, null, now()
from public.equipment e where e.numeric_id = 11
on conflict (request_code) do nothing;

insert into public.equipment_requests (
  request_code, borrower_name, email, member_id, equipment_id,
  equipment_name, category, storage_location, request_type, status,
  reason, start_date, due_date, pickup_time, due_time, created_at
)
select
  'REQ-1002', 'Alex M. Rivera', 'alex.rivera@jdjs.edu',
  '11111111-1111-4111-8111-111111111111',
  e.id, e.name, e.category, e.storage_location,
  'Reserve', 'Pending',
  'Student council general assembly sound system.',
  current_date + 5, current_date + 5, '09:00', '16:00', now()
from public.equipment e where e.numeric_id = 67
on conflict (request_code) do nothing;

-- ============================================================
-- 5. Sample account action request
-- ============================================================
insert into public.account_requests (
  request_code, email, full_name, member_role, member_id,
  action, reasons, reason_note, status, created_at
) values (
  'ACC-1001', 'alex.rivera@jdjs.edu', 'Alex M. Rivera',
  'Student', '2026-1234',
  'deactivate',
  ARRAY['Graduated / Transferred'],
  null,
  'Pending', now() - interval '1 day'
) on conflict (request_code) do nothing;

-- ============================================================
-- 6. Sample audit log entries
-- ============================================================
insert into public.audit_logs
  (timestamp, actor_name, actor_email, actor_role, category, action, target, details)
values
  (now() - interval '2 days', 'Elena Santos', 'admin@jdjs.edu', 'Admin',
   'Borrow', 'Request Approved', 'REQ-0999 · Microscope',
   'Approved borrow request for a previous member.'),
  (now() - interval '1 day', 'Alex M. Rivera', 'alex.rivera@jdjs.edu', 'Member',
   'Borrow', 'Reserve Request Submitted', 'REQ-1002 · Speaker',
   'Submitted reservation request for Media Studio.'),
  (now(), 'System', 'system@jdjs.edu', 'System',
   'Inventory', 'Inventory Seeded', 'Equipment & Campus Facilities',
   'Initialized JDJS University equipment and venue catalog.');
