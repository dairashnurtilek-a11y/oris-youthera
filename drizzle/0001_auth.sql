CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, username TEXT NOT NULL, username_key TEXT NOT NULL UNIQUE,
  password_hash TEXT, password_salt TEXT, google_sub TEXT UNIQUE, created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_invites (
  code_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, consumed_at INTEGER
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_limits (
  key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS oauth_attempts (
  state_hash TEXT PRIMARY KEY, mode TEXT NOT NULL, account_id TEXT, verifier TEXT NOT NULL,
  nonce TEXT NOT NULL, expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS oauth_attempts_expiry ON oauth_attempts(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_bookings (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  PRIMARY KEY(account_id,booking_id)
);
