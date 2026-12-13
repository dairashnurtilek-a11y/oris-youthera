-- Apply to the dedicated Oris project only. The Data API is disabled.
-- All application tables are isolated from anonymous/authenticated client roles.
CREATE SCHEMA IF NOT EXISTS oris;
REVOKE ALL ON SCHEMA oris FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS oris.slots (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, starts TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity >= 2), min_grade INTEGER NOT NULL, max_grade INTEGER NOT NULL, verified INTEGER NOT NULL, details TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oris.bookings (id TEXT PRIMARY KEY, request_hash TEXT UNIQUE NOT NULL, token_hash TEXT UNIQUE NOT NULL, slot_id TEXT NOT NULL REFERENCES oris.slots(id), nickname TEXT NOT NULL, grade INTEGER NOT NULL, contact TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','confirmed','visited','cancelled')), feedback_done INTEGER NOT NULL DEFAULT 0, created TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS bookings_slot_status ON oris.bookings(slot_id,status);
CREATE TABLE IF NOT EXISTS oris.feedback (learned TEXT NOT NULL, clear TEXT NOT NULL, next TEXT NOT NULL, demo INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oris.reports (id TEXT PRIMARY KEY, slot_id TEXT, message TEXT NOT NULL, created TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS oris.accounts (id TEXT PRIMARY KEY, username TEXT NOT NULL, username_key TEXT NOT NULL UNIQUE, password_hash TEXT, password_salt TEXT, google_sub TEXT UNIQUE, created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS oris.auth_sessions (token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES oris.accounts(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON oris.auth_sessions(expires_at);
CREATE TABLE IF NOT EXISTS oris.auth_invites (code_hash TEXT PRIMARY KEY, expires_at BIGINT NOT NULL, consumed_at BIGINT);
CREATE TABLE IF NOT EXISTS oris.auth_limits (key TEXT PRIMARY KEY, expires_at BIGINT NOT NULL, attempts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS auth_limits_expiry ON oris.auth_limits(expires_at);
CREATE TABLE IF NOT EXISTS oris.oauth_attempts (state_hash TEXT PRIMARY KEY, mode TEXT NOT NULL, account_id TEXT, verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS oauth_attempts_expiry ON oris.oauth_attempts(expires_at);
CREATE TABLE IF NOT EXISTS oris.account_bookings (account_id TEXT NOT NULL REFERENCES oris.accounts(id) ON DELETE CASCADE, booking_id TEXT NOT NULL UNIQUE REFERENCES oris.bookings(id) ON DELETE CASCADE, PRIMARY KEY(account_id,booking_id));
REVOKE ALL ON ALL TABLES IN SCHEMA oris FROM PUBLIC, anon, authenticated;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['slots','bookings','feedback','reports','accounts','auth_sessions','auth_invites','auth_limits','oauth_attempts','account_bookings'] LOOP
    EXECUTE format('ALTER TABLE oris.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;
