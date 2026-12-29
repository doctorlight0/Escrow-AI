-- Migration 004: Stellar wallet-only authentication schema alignment
--
-- EscrowAI authenticates exclusively via SEP-10 Stellar wallet challenges.
-- User identity is the verified Stellar public key (G...). The legacy
-- email/password columns are retained for backward compatibility but are no
-- longer required and must not be used to create authenticated sessions.

-- Make legacy email/password columns nullable so wallet-only users can be stored.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Default auth_mode to 'wallet' for new records.
ALTER TABLE users ALTER COLUMN auth_mode SET DEFAULT 'wallet';

-- Ensure a unique wallet identity column exists and is indexed.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_stellar_public_key_unique'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_stellar_public_key_unique UNIQUE (stellar_public_key);
  END IF;
EXCEPTION WHEN duplicate_object THEN
  -- Constraint already exists; ignore.
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_stellar_public_key ON users(stellar_public_key);

-- Backfill auth_mode for any existing rows that predate wallet-only auth.
UPDATE users SET auth_mode = 'wallet' WHERE auth_mode IS NULL OR auth_mode = 'standard';
