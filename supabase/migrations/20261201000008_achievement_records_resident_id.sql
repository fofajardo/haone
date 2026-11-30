-- Rename achievement_records.account_id -> resident_id

DROP VIEW IF EXISTS public.public_achievements;
DROP FUNCTION IF EXISTS public.get_public_achievements();

ALTER TABLE public.achievement_records
  RENAME COLUMN account_id TO resident_id;

ALTER INDEX IF EXISTS public.achievement_records_account_id
  RENAME TO achievement_records_resident_id;

DROP POLICY IF EXISTS ach_records_select ON public.achievement_records;
CREATE POLICY ach_records_select ON public.achievement_records FOR SELECT TO authenticated
  USING ((SELECT is_officer()) OR resident_id = (SELECT current_user_id()));  -- Everyone else uses public_achievements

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
    r.resident_id,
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
  JOIN public.get_resident_directory() d ON d.id = r.resident_id
  LEFT JOIN public.user_settings s ON s.resident_id = r.resident_id
  WHERE auth.role() = 'authenticated'
    AND COALESCE(s.is_public_achievement_list, TRUE);
$$;

CREATE OR REPLACE VIEW public.public_achievements WITH (security_invoker = true) AS
SELECT * FROM public.get_public_achievements();
