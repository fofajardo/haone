-- ============================================================
-- Migrate users.override_name -> users.metadata.nickname
-- and drop override_name from users and registrations
-- ============================================================

-- 1. Backfill users.metadata.nickname from users.override_name (only if nickname not already set)
UPDATE public.users u
SET metadata = COALESCE(u.metadata, '{}'::JSONB) || jsonb_build_object('nickname', BTRIM(u.override_name))
WHERE u.override_name IS NOT NULL
  AND BTRIM(u.override_name) <> ''
  AND UPPER(BTRIM(u.override_name)) <> 'N/A'
  AND COALESCE(u.metadata->>'nickname', '') = '';

-- 2. Drop dependent view before dropping users.override_name
DROP VIEW IF EXISTS public.users_view;

-- 3. Drop override_name from users and registrations
ALTER TABLE public.users
  DROP COLUMN IF EXISTS override_name;

ALTER TABLE public.registrations
  RENAME COLUMN override_name TO nickname;

-- 4. Recreate public.users_view without override_name
CREATE OR REPLACE VIEW public.users_view WITH (security_invoker = true) AS
SELECT
  u.id,
  u.email,
  u.last_name,
  u.first_name,
  u.middle_name,
  u.suffix,
  u.display_name,
  u.display_name_fl,
  u.student_no,
  u.college,
  u.degree_program,
  u.tags,
  CASE
    WHEN (SELECT auth.role() = 'service_role' OR public.is_officer()) THEN u.metadata
    ELSE NULLIF(
      jsonb_strip_nulls(
        jsonb_build_object(
          'nickname', u.metadata->>'nickname',
          'fb_link', u.metadata->>'fb_link'
        )
      ),
      '{}'::JSONB
    )
  END AS metadata,
  u.created_at
FROM public.users u;
