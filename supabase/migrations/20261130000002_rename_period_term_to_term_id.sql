-- ============================================================
-- Standardize all period / term columns to term_id INTEGER
-- referencing public.terms(term_id)
-- ============================================================

-- Helper to safely parse text term_id to INTEGER (empty / non-numeric -> NULL)
CREATE OR REPLACE FUNCTION pg_temp.parse_term_id(val TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  cleaned TEXT;
BEGIN
  IF val IS NULL THEN
    RETURN NULL;
  END IF;
  cleaned := btrim(val);
  IF cleaned ~ '^\d+$' THEN
    RETURN cleaned::INTEGER;
  END IF;
  RETURN NULL;
END;
$$;

-- Drop dependent view/function before altering achievement_records.term
DROP VIEW IF EXISTS public.public_achievements;
DROP FUNCTION IF EXISTS public.get_public_achievements();

-- 1. accounts.period -> term_id (NOT NULL)
ALTER TABLE public.accounts
  RENAME COLUMN period TO term_id;
ALTER TABLE public.accounts
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);
ALTER TABLE public.accounts
  RENAME CONSTRAINT accounts_resident_period_uniq TO accounts_resident_term_id_uniq;
ALTER INDEX IF EXISTS public.accounts_period RENAME TO accounts_term_id_idx;

-- 2. journal_groups.period -> term_id (nullable)
ALTER TABLE public.journal_groups
  RENAME COLUMN period TO term_id;
ALTER TABLE public.journal_groups
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.journal_groups
  ADD CONSTRAINT journal_groups_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);
ALTER INDEX IF EXISTS public.journal_groups_period_idx RENAME TO journal_groups_term_id_idx;

-- 3. officers.term -> term_id (nullable)
ALTER TABLE public.officers
  RENAME COLUMN term TO term_id;
ALTER TABLE public.officers
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.officers
  ADD CONSTRAINT officers_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);

-- 4. achievements.term -> term_id (nullable)
ALTER TABLE public.achievements
  RENAME COLUMN term TO term_id;
ALTER TABLE public.achievements
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.achievements
  ADD CONSTRAINT achievements_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);

-- 5. achievement_records.term -> term_id (nullable)
ALTER TABLE public.achievement_records
  RENAME COLUMN term TO term_id;
ALTER TABLE public.achievement_records
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.achievement_records
  ADD CONSTRAINT achievement_records_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);

-- 6. registrations.term -> term_id (nullable)
ALTER TABLE public.registrations
  RENAME COLUMN term TO term_id;
ALTER TABLE public.registrations
  ALTER COLUMN term_id TYPE INTEGER USING pg_temp.parse_term_id(term_id);
ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_term_id_fkey FOREIGN KEY (term_id) REFERENCES public.terms(term_id);
ALTER INDEX IF EXISTS public.registrations_term_idx RENAME TO registrations_term_id_idx;

-- Recreate get_public_achievements() + public_achievements view with term_id
CREATE OR REPLACE FUNCTION public.get_public_achievements()
RETURNS TABLE (
  id UUID,
  resident_id UUID,
  display_name TEXT,
  display_name_fl TEXT,
  date TEXT,
  term_id INTEGER,
  achievement_id TEXT,
  name TEXT,
  description TEXT,
  icon TEXT,
  extra_url TEXT,
  points NUMERIC,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    r.id,
    r.account_id AS resident_id,
    d.display_name,
    d.display_name_fl,
    r.date,
    r.term_id,
    r.achievement_id,
    a.name,
    a.description,
    a.icon,
    a.extra_url,
    a.points,
    r.created_at
  FROM public.achievement_records r
  JOIN public.achievements a ON a.id = r.achievement_id
  JOIN public.get_resident_directory() d ON d.id = r.account_id
  LEFT JOIN public.user_settings s ON s.resident_id = r.account_id
  WHERE auth.role() = 'authenticated'
    AND COALESCE(s.is_public_achievement_list, TRUE);
$$;

CREATE OR REPLACE VIEW public.public_achievements WITH (security_invoker = true) AS
SELECT * FROM public.get_public_achievements();

-- Update can_access_laundry() to use terms.is_active + accounts.term_id
CREATE OR REPLACE FUNCTION public.can_access_laundry()
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_term_id INTEGER;
  v_type TEXT;
BEGIN
  SELECT term_id INTO v_term_id FROM public.terms WHERE is_active = TRUE LIMIT 1;
  IF v_term_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT type INTO v_type
  FROM public.accounts
  WHERE resident_id = public.current_user_id() AND term_id = v_term_id;

  RETURN COALESCE(UPPER(BTRIM(v_type)) IN ('STUDENT', 'BOOTCAMP', 'TRANSIENT'), FALSE);
END;
$$;

-- Update registrations_guard_trg() to use term_id
CREATE OR REPLACE FUNCTION public.registrations_guard_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') <> 'authenticated' OR public.is_officer() THEN
    RETURN NEW;
  END IF;

  NEW.timestamp := NOW();
  NEW.decline_reason := NULL;

  IF COALESCE(NEW.evaluated, FALSE) AND NOT (
    UPPER(COALESCE(NEW.account_type, '')) = 'ALUMNUS'
    AND EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.resident_id = public.current_user_id()
        AND a.term_id IS DISTINCT FROM NEW.term_id
    )
  ) THEN
    NEW.evaluated := FALSE;
  END IF;

  RETURN NEW;
END;
$$;
