-- ============================================================
-- Add stored generated display_name & display_name_fl columns
-- directly on public.users so embedded PostgREST selects get
-- them with zero runtime computation.
-- ============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS display_name TEXT GENERATED ALWAYS AS (
    UPPER(BTRIM(
      COALESCE(BTRIM(last_name), '') ||
      CASE
        WHEN COALESCE(BTRIM(last_name), '') <> '' AND COALESCE(BTRIM(first_name), '') <> '' THEN ', '
        ELSE ''
      END ||
      COALESCE(BTRIM(first_name), '') ||
      CASE
        WHEN COALESCE(BTRIM(suffix), '') <> '' THEN ' ' || BTRIM(suffix)
        ELSE ''
      END
    ))
  ) STORED,
  ADD COLUMN IF NOT EXISTS display_name_fl TEXT GENERATED ALWAYS AS (
    UPPER(BTRIM(
      COALESCE(BTRIM(first_name), '') ||
      CASE
        WHEN COALESCE(BTRIM(first_name), '') <> '' AND COALESCE(BTRIM(last_name), '') <> '' THEN ' '
        ELSE ''
      END ||
      COALESCE(BTRIM(last_name), '') ||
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
  u.override_name,
  u.display_name,
  u.display_name_fl,
  u.student_no,
  CASE WHEN (SELECT auth.role() = 'service_role' OR public.is_officer()) THEN u.secondary_contact ELSE NULL END AS secondary_contact,
  CASE WHEN (SELECT auth.role() = 'service_role' OR public.is_officer()) THEN u.address ELSE NULL END AS address,
  u.college,
  u.degree_program,
  u.tags,
  CASE WHEN (SELECT auth.role() = 'service_role' OR public.is_officer()) THEN u.notes ELSE NULL END AS notes,
  u.created_at
FROM public.users u;
