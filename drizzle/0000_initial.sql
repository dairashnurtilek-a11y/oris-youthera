CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, starts TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity >= 2), min_grade INTEGER NOT NULL, max_grade INTEGER NOT NULL, verified INTEGER NOT NULL, details TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, request_hash TEXT UNIQUE NOT NULL, token_hash TEXT UNIQUE NOT NULL, slot_id TEXT NOT NULL REFERENCES slots(id), nickname TEXT NOT NULL, grade INTEGER NOT NULL, contact TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','confirmed','visited','cancelled')), feedback_done INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bookings_slot_status ON bookings(slot_id,status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS feedback (learned TEXT NOT NULL, clear TEXT NOT NULL, next TEXT NOT NULL, demo INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, slot_id TEXT, message TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
