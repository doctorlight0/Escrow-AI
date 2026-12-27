-- Migration 003: Consolidate project ownership columns
--
-- 001_initial.sql created projects.user_id (UUID FK to users).
-- 002_project_jsonb.sql added projects.owner_id (TEXT, default 'demo-developer').
--
-- The application code exclusively uses owner_id for all ownership queries.
-- user_id is retained for backward compatibility but is not referenced by code.
--
-- This migration copies any user_id value into owner_id where owner_id is still
-- at its default, ensuring a single canonical ownership value per row. It does
-- not drop user_id to avoid breaking existing databases or external consumers.

-- Copy user_id into owner_id where owner_id is still the default and user_id is set.
UPDATE projects
SET owner_id = user_id::text
WHERE owner_id = 'demo-developer'
  AND user_id IS NOT NULL;

-- Document owner_id as the canonical ownership field.
COMMENT ON COLUMN projects.owner_id IS 'Canonical project owner identity. user_id is retained for backward compatibility only.';
COMMENT ON COLUMN projects.user_id IS 'Deprecated. Use owner_id for ownership checks; this column is not referenced by application code.';
