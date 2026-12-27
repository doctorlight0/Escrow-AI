-- Migration 002: Owner ID and full project JSONB persistence columns
-- Preserves 001_initial.sql tables while enabling full ProjectRecord round-trip.

ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'demo-developer';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS desired_functionality JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS technical_requirements JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS constraints_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS architecture_json JSONB;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS files_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS verification_json JSONB;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS verification_history_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS conversations_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS activities_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS active_job_json JSONB;

CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON projects(owner_id);
