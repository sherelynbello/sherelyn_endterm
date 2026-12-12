/**
 * Seed script for the JDJS Equipment Borrowing System.
 *
 * Usage:
 *   node scripts/seed.mjs
 *
 * Requires env vars (reads .env.local automatically):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * What it does (all idempotent — safe to re-run):
 *   1. Upserts the full equipment catalog (numeric_id conflict → skip)
 *   2. Creates demo auth users + member/admin profile rows:
 *        member: alex.rivera@jdjs.edu / password123
 *        admin:  admin@jdjs.edu / admin123
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Minimal .env.local parser (no dependency on dotenv)
for (const line of readFileSync(join(root, ".env.local"), "utf8").split("\n")) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (match && !process.env[match[1]]) {
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const EQUIPMENT = [
  [11, "Microscope", "Olympus CX23 Binocular", "SL-201", "Science Lab", "Science Lab · Optics Cabinet S1", 12, 10],
  [14, "Beaker & Flask Set", "Pyrex Glassware Set", "SL-204", "Science Lab", "Science Lab · Glassware Shelf S2", 15, 13],
  [19, "Safety Goggles", "3M Anti-Fog Lab Goggles", "SL-209", "Science Lab", "Science Lab · Safety Locker S4", 25, 20],
  [20, "Anatomy Model", "Human Torso Classroom Model", "SL-210", "Science Lab", "Science Lab · Biology Display S4", 3, 3],
  [84, "Solar System", "Manual Planetary Orrery Model", "SL-211", "Science Lab", "Science Lab · Astronomy Shelf S1", 3, 3],
  [85, "Lab Gown", "Protective Laboratory Gown", "SL-212", "Science Lab", "Science Lab · Safety Locker S4", 20, 18],
  [29, "Scoreboard", "Portable Whiteboard Scoreboard", "SR-301", "Sports Room", "Sports Room · Coach Desk S1", 3, 3],
  [22, "Volleyball", "Mikasa Official Volleyball", "SR-302", "Sports Room", "Sports Room · Ball Cage S1", 6, 5],
  [21, "Basketball", "Molten Official Size 7", "SR-303", "Sports Room", "Sports Room · Ball Cage S1", 12, 9],
  [25, "Soccer Ball", "Adidas Official Size 5", "SR-304", "Sports Room", "Sports Room · Ball Cage S1", 8, 7],
  [24, "Table Tennis", "Butterfly Paddles + Balls", "SR-305", "Sports Room", "Sports Room · Racket Locker S2", 8, 6],
  [23, "Badminton", "Yonex Rackets + Shuttlecocks", "SR-306", "Sports Room", "Sports Room · Racket Locker S2", 14, 11],
  [57, "Volleyball Net", "Official Tension Volleyball Net", "SR-307", "Sports Room", "Sports Room · Net Rack S2", 4, 4],
  [58, "Badminton Net", "Standard Court Badminton Net", "SR-308", "Sports Room", "Sports Room · Net Rack S2", 6, 5],
  [26, "Yoga Mat", "Non-Slip Exercise Mat", "SR-309", "Sports Room", "Sports Room · Mat Stack S3", 16, 14],
  [27, "Training Cones", "Agility Cones Set", "SR-310", "Sports Room", "Sports Room · Field Gear Bin S3", 6, 5],
  [28, "Stopwatch", "Casio Digital Stopwatch", "SR-311", "Sports Room", "Sports Room · Coach Desk S1", 10, 8],
  [59, "Chessboard", "Wooden Chessboard & Pieces", "SR-312", "Sports Room", "Sports Room · Board Games Shelf S4", 10, 9],
  [60, "Chess Timer", "DGT Digital Chess Clock", "SR-313", "Sports Room", "Sports Room · Board Games Shelf S4", 8, 7],
  [61, "Scrabble", "Classic Scrabble Board Game", "SR-314", "Sports Room", "Sports Room · Board Games Shelf S4", 8, 7],
  [62, "Jenga", "Classic Wooden Block Tower", "SR-315", "Sports Room", "Sports Room · Board Games Shelf S4", 8, 8],
  [63, "Jumping Ropes", "Adjustable Speed Jump Rope", "SR-316", "Sports Room", "Sports Room · Field Gear Bin S3", 15, 13],
  [64, "Hula Hoops", "Lightweight Fitness Hoop", "SR-317", "Sports Room", "Sports Room · Field Gear Bin S3", 12, 10],
  [65, "Frisbee", "Ultimate Sport Flying Disc", "SR-318", "Sports Room", "Sports Room · Field Gear Bin S3", 10, 9],
  [30, "Camera", "Canon EOS 1500D DSLR", "MS-401", "Media Studio", "Media Studio · Dry Cabinet M1", 5, 4],
  [31, "Camera Tripod", "Manfrotto Aluminum Tripod", "MS-402", "Media Studio", "Media Studio · Grip Rack M1", 6, 5],
  [32, "Camera Gimbal", "DJI RS 3 Mini Stabilizer", "MS-403", "Media Studio", "Media Studio · Dry Cabinet M1", 4, 3],
  [33, "Wireless Microphone", "Rode Wireless GO II", "MS-404", "Media Studio", "Media Studio · Audio Drawer M2", 6, 5],
  [36, "Projector", "Epson Classroom Projector", "MS-407", "Media Studio", "Media Studio · AV Shelf M3", 8, 6],
  [37, "Projector Screen", "100-Inch Tripod Screen", "MS-408", "Media Studio", "Media Studio · AV Shelf M3", 5, 4],
  [38, "Video Switcher", "Blackmagic ATEM Mini Pro", "MS-409", "Media Studio", "Media Studio · Control Desk M2", 3, 3],
  [67, "Speaker", "Studio Monitor Speaker Pair", "MS-410", "Media Studio", "Media Studio · Audio Shelf M2", 6, 5],
  [68, "Microphone", "Handheld Dynamic Microphone", "MS-411", "Media Studio", "Media Studio · Audio Drawer M2", 10, 8],
  [69, "HDMI Cable", "Braided High-Speed HDMI Cable", "MS-412", "Media Studio", "Media Studio · Cable Bin M3", 20, 18],
  [39, "First Aid Kit", "Emergency Responder Medical Bag", "DR-501", "DRRM", "DRRM · Readiness Locker D1", 8, 7],
  [40, "Spineboard", "Ferno Emergency Spineboard", "DR-502", "DRRM", "DRRM · Rescue Bay D1", 4, 4],
  [41, "Stretcher", "Folding Aluminum Stretcher", "DR-503", "DRRM", "DRRM · Rescue Bay D1", 4, 4],
  [42, "AED Kit", "AED Trainer + CPR Manikin", "DR-504", "DRRM", "DRRM · Medical Cabinet D1", 4, 3],
  [43, "Megaphone", "TOA 25W Shoulder Megaphone", "DR-505", "DRRM", "DRRM · Comms Shelf D2", 6, 5],
  [44, "Two-Way Radio", "Motorola Handheld Radio Pair", "DR-506", "DRRM", "DRRM · Comms Shelf D2", 10, 8],
  [45, "Safety Hard Hat", "3M Helmet + Reflective Vest", "DR-507", "DRRM", "DRRM · PPE Rack D2", 20, 18],
  [46, "Flashlight", "Fenix Rechargeable Searchlight", "DR-508", "DRRM", "DRRM · Gear Shelf D3", 8, 7],
  [47, "Rescue Rope", "Petzl 30m Rope + Carabiners", "DR-509", "DRRM", "DRRM · Rescue Bay D3", 4, 4],
  [66, "Emergency Whistle", "High-Decibel Aluminum Whistle", "DR-510", "DRRM", "DRRM · Readiness Locker D1", 25, 22],
  [83, "Wheelchair", "Folding Steel Medical Wheelchair", "DR-511", "DRRM", "DRRM · Rescue Bay D1", 4, 4],
  [70, "Chairs", "Stackable Monoblock Chairs", "MT-701", "Maintenance Room", "Maintenance Room · Storage Hallway G1", 60, 50],
  [71, "Tables", "Folding Rectangular Tables", "MT-702", "Maintenance Room", "Maintenance Room · Storage Hallway G1", 20, 16],
  [73, "Extension Cord", "Heavy-Duty 15m Power Extension", "MT-703", "Maintenance Room", "Maintenance Room · Electrical Bin G2", 15, 12],
  [75, "Toolbox", "General Maintenance Tool Kit", "MT-704", "Maintenance Room", "Maintenance Room · Tool Locker G3", 6, 5],
  [76, "Electric Fan", "Industrial Stand Fan", "MT-705", "Maintenance Room", "Maintenance Room · Storage Hallway G1", 10, 8],
  [72, "Ladder", "Aluminum Folding Step Ladder", "MT-706", "Maintenance Room", "Maintenance Room · Utility Bay G2", 6, 5],
  [78, "Campus Field", "JDJS University Open Sports Field", "CF-801", "Campus Facilities", "Sports Complex · Main Grounds", 1, 1],
  [79, "Audio Visual Room", "AVR Multimedia Theater (80 Seats)", "CF-802", "Campus Facilities", "Main Academic Building · 2nd Floor", 1, 1],
  [80, "Function Hall", "JDJS Grand Function Hall (200 Seats)", "CF-803", "Campus Facilities", "Student Center · 3rd Floor", 1, 1],
  [81, "Dining Hall", "University Banquet & Dining Hall", "CF-804", "Campus Facilities", "Campus Commons · Ground Floor", 1, 1],
  [82, "Dance Room", "Mirrored Dance & Rehearsal Studio", "CF-805", "Campus Facilities", "Cultural & PE Wing · 2nd Floor", 1, 1],
  [86, "Campus Gymnasium", "Main Indoor University Gymnasium", "CF-806", "Campus Facilities", "Sports Complex · Main Arena", 1, 1],
];

async function seedEquipment() {
  const rows = EQUIPMENT.map(
    ([numeric_id, name, brand_model, serial_code, category, storage_location, total_units, available_units]) => ({
      numeric_id,
      name,
      brand_model,
      serial_code,
      category,
      storage_location,
      condition: "Good",
      total_units,
      available_units,
    })
  );
  const { error } = await supabase
    .from("equipment")
    .upsert(rows, { onConflict: "numeric_id", ignoreDuplicates: true });
  if (error) throw error;
  console.log(`✓ equipment: ${rows.length} items upserted`);
}

async function ensureAuthUser(email, password) {
  // Find existing auth user by email via admin list (small user base)
  const { data: list, error: listError } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) throw listError;
  const existing = list.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );
  if (existing) return existing.id;

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user.id;
}

async function seedMember() {
  const email = "alex.rivera@jdjs.edu";
  const { data: existing } = await supabase
    .from("members")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existing) {
    console.log("✓ member: alex.rivera@jdjs.edu already exists, skipped");
    return;
  }
  const id = await ensureAuthUser(email, "password123");
  const { error } = await supabase.from("members").upsert(
    {
      id,
      email,
      full_name: "Alex Rivera",
      first_name: "Alex",
      last_name: "Rivera",
      middle_initial: "M.",
      extension: "None",
      sex: "Male",
      contact_number: "+639171234567",
      member_role: "Student",
      member_id: "2026-1234",
      course: "BS Information Systems",
      profile_completed: true,
      deactivated: false,
      id_verified: true,
    },
    { onConflict: "id" }
  );
  if (error) throw error;
  console.log("✓ member: alex.rivera@jdjs.edu / password123");
}

async function seedAdmin() {
  const email = "admin@jdjs.edu";
  const { data: existing } = await supabase
    .from("admins")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existing) {
    console.log("✓ admin: admin@jdjs.edu already exists, skipped");
    return;
  }
  const id = await ensureAuthUser(email, "admin123");
  const { error } = await supabase.from("admins").upsert(
    {
      id,
      email,
      full_name: "Elena Santos",
      department: "Equipment Control Office",
      admin_id: "ADM-0001",
      contact_number: "+639170001122",
      role_title: "Chief Equipment Administrator",
    },
    { onConflict: "id" }
  );
  if (error) throw error;
  console.log("✓ admin: admin@jdjs.edu / admin123");
}

try {
  await seedEquipment();
  await seedMember();
  await seedAdmin();
  console.log("Done. You can now log in with the demo accounts above.");
} catch (err) {
  console.error("Seed failed:", err.message ?? err);
  process.exit(1);
}
