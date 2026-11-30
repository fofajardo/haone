-- ============================================================
-- Update users.display_name and users.display_name_fl generated
-- columns to prefer metadata.lived_first_name / lived_last_name
-- over legal first_name / last_name.
-- ============================================================

DROP VIEW IF EXISTS public.users_view;

ALTER TABLE public.users
  DROP COLUMN IF EXISTS display_name,
  DROP COLUMN IF EXISTS display_name_fl;

ALTER TABLE public.users
  ADD COLUMN display_name TEXT GENERATED ALWAYS AS (
    UPPER(BTRIM(
      COALESCE(NULLIF(BTRIM(metadata->>'lived_last_name'), ''), BTRIM(last_name), '') ||
      CASE
        WHEN COALESCE(NULLIF(BTRIM(metadata->>'lived_last_name'), ''), BTRIM(last_name), '') <> ''
         AND COALESCE(NULLIF(BTRIM(metadata->>'lived_first_name'), ''), BTRIM(first_name), '') <> ''
        THEN ', '
        ELSE ''
      END ||
      COALESCE(NULLIF(BTRIM(metadata->>'lived_first_name'), ''), BTRIM(first_name), '') ||
      CASE
        WHEN COALESCE(BTRIM(suffix), '') <> '' THEN ' ' || BTRIM(suffix)
        ELSE ''
      END
    ))
  ) STORED,
  ADD COLUMN display_name_fl TEXT GENERATED ALWAYS AS (
    UPPER(BTRIM(
      COALESCE(NULLIF(BTRIM(metadata->>'lived_first_name'), ''), BTRIM(first_name), '') ||
      CASE
        WHEN COALESCE(NULLIF(BTRIM(metadata->>'lived_first_name'), ''), BTRIM(first_name), '') <> ''
         AND COALESCE(NULLIF(BTRIM(metadata->>'lived_last_name'), ''), BTRIM(last_name), '') <> ''
        THEN ' '
        ELSE ''
      END ||
      COALESCE(NULLIF(BTRIM(metadata->>'lived_last_name'), ''), BTRIM(last_name), '') ||
      CASE
        WHEN COALESCE(BTRIM(suffix), '') <> '' THEN ' ' || BTRIM(suffix)
        ELSE ''
      END
    ))
  ) STORED;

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
          'lived_first_name', u.metadata->>'lived_first_name',
          'lived_last_name', u.metadata->>'lived_last_name',
          'fb_link', u.metadata->>'fb_link'
        )
      ),
      '{}'::JSONB
    )
  END AS metadata,
  u.created_at
FROM public.users u;
