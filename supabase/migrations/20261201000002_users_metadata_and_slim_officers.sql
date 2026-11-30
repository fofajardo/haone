-- ============================================================
-- Add users.metadata JSONB, migrate user PII (secondary_contact,
-- address, notes) and officer profile fields (nickname, fb_link,
-- birthday) into users.metadata, and drop officers.name.
-- ============================================================

-- 1. Add metadata column to public.users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS metadata JSONB;

-- Helper to parse secondary_contact (supports comma/semicolon-separated emails, phones, etc.)
CREATE OR REPLACE FUNCTION pg_temp.parse_secondary_contact(raw_val TEXT)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  parts TEXT[];
  tok TEXT;
  base_key TEXT;
  idx INT;
  result JSONB := '{}'::JSONB;
BEGIN
  IF raw_val IS NULL OR BTRIM(raw_val) = '' OR UPPER(BTRIM(raw_val)) = 'N/A' THEN
    RETURN '{}'::JSONB;
  END IF;

  parts := regexp_split_to_array(raw_val, '[,;]');
  FOREACH tok IN ARRAY parts LOOP
    tok := BTRIM(tok);
    IF tok = '' OR UPPER(tok) = 'N/A' THEN
      CONTINUE;
    END IF;

    IF POSITION('@' IN tok) > 0 THEN
      base_key := 'alt_email';
    ELSIF tok ~ '^[+\d\s\-().]{7,}$' THEN
      base_key := 'phone';
    ELSE
      base_key := 'secondary_contact';
    END IF;

    IF NOT (result ? base_key) THEN
      result := result || jsonb_build_object(base_key, tok);
    ELSE
      idx := 2;
      WHILE result ? (base_key || '_' || idx::TEXT) LOOP
        idx := idx + 1;
      END LOOP;
      result := result || jsonb_build_object(base_key || '_' || idx::TEXT, tok);
    END IF;
  END LOOP;

  RETURN result;
END;
$$;

-- 2. Backfill users.metadata from users (secondary_contact, address, notes)
UPDATE public.users u
SET metadata = NULLIF(
  jsonb_strip_nulls(
    COALESCE(u.metadata, '{}'::JSONB) ||
    pg_temp.parse_secondary_contact(u.secondary_contact) ||
    jsonb_build_object(
      'address',
      CASE
        WHEN u.address IS NOT NULL
          AND BTRIM(u.address) <> ''
          AND UPPER(BTRIM(u.address)) <> 'N/A'
        THEN BTRIM(u.address)
        ELSE NULL
      END,
      'notes',
      CASE
        WHEN u.notes IS NOT NULL
          AND BTRIM(u.notes) <> ''
          AND UPPER(BTRIM(u.notes)) <> 'N/A'
        THEN BTRIM(u.notes)
        ELSE NULL
      END
    )
  ),
  '{}'::JSONB
);

-- 3. Backfill users.metadata from officers (nickname, fb_link, birthday — latest term wins)
WITH latest_officer_meta AS (
  SELECT
    resident_id,
    (ARRAY_AGG(BTRIM(nickname) ORDER BY term_id DESC NULLS LAST, created_at DESC)
      FILTER (WHERE nickname IS NOT NULL AND BTRIM(nickname) <> '' AND UPPER(BTRIM(nickname)) <> 'N/A'))[1] AS nickname,
    (ARRAY_AGG(BTRIM(fb_link) ORDER BY term_id DESC NULLS LAST, created_at DESC)
      FILTER (WHERE fb_link IS NOT NULL AND BTRIM(fb_link) <> '' AND UPPER(BTRIM(fb_link)) <> 'N/A'))[1] AS fb_link,
    (ARRAY_AGG(birthday::TEXT ORDER BY term_id DESC NULLS LAST, created_at DESC)
      FILTER (WHERE birthday IS NOT NULL))[1] AS birthday
  FROM public.officers
  WHERE resident_id IS NOT NULL
  GROUP BY resident_id
)
UPDATE public.users u
SET metadata = NULLIF(
  jsonb_strip_nulls(
    COALESCE(u.metadata, '{}'::JSONB) ||
    jsonb_build_object(
      'nickname', lom.nickname,
      'fb_link', lom.fb_link,
      'birthday', lom.birthday
    )
  ),
  '{}'::JSONB
)
FROM latest_officer_meta lom
WHERE u.id = lom.resident_id
  AND (lom.nickname IS NOT NULL OR lom.fb_link IS NOT NULL OR lom.birthday IS NOT NULL);

-- 4. Drop dependent view before dropping migrated columns
DROP VIEW IF EXISTS public.users_view;

-- 5. Drop migrated columns from users and officers
ALTER TABLE public.users
  DROP COLUMN IF EXISTS secondary_contact,
  DROP COLUMN IF EXISTS address,
  DROP COLUMN IF EXISTS notes;

ALTER TABLE public.officers
  DROP COLUMN IF EXISTS name,
  DROP COLUMN IF EXISTS nickname,
  DROP COLUMN IF EXISTS fb_link,
  DROP COLUMN IF EXISTS birthday;

-- 6. Recreate public.users_view with metadata redaction for non-officers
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

-- 7. Public officers RPC for resident-facing directory (exposes only public metadata)
CREATE OR REPLACE FUNCTION public.get_public_officers(p_term_id INTEGER)
RETURNS TABLE (
  id UUID,
  resident_id UUID,
  "position" TEXT,
  name TEXT,
  nickname TEXT,
  fb_link TEXT,
  term_id INTEGER,
  committee TEXT,
  status TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id,
    o.resident_id,
    o.position,
    u.display_name AS name,
    u.metadata->>'nickname' AS nickname,
    u.metadata->>'fb_link' AS fb_link,
    o.term_id,
    o.committee,
    o.status,
    o.created_at
  FROM public.officers o
  LEFT JOIN public.users u ON u.id = o.resident_id
  WHERE auth.role() = 'authenticated'
    AND o.status = 'ACTIVE'
    AND o.term_id = p_term_id
  ORDER BY o.created_at ASC, o.id ASC;
$$;
