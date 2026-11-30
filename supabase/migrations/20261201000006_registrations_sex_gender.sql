-- ============================================================
-- Add sex and gender columns to registrations for onboarding
-- (synced into users.metadata on approval)
-- ============================================================

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS sex TEXT,
  ADD COLUMN IF NOT EXISTS gender TEXT;
