DROP VIEW IF EXISTS public.achievement_records_view;

CREATE OR REPLACE FUNCTION public.get_achievement_records_view()
RETURNS TABLE (
  id UUID,
  creator_id UUID,
  resident_id UUID,
  date TIMESTAMPTZ,
  achievement_id UUID,
  term_id INTEGER,
  created_at TIMESTAMPTZ,
  is_public BOOLEAN,
  display_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ar.id,
    ar.creator_id,
    ar.resident_id,
    ar.date,
    ar.achievement_id,
    ar.term_id,
    ar.created_at,
    COALESCE(s.is_public_achievement_list, FALSE) AS is_public,
    CASE
      WHEN COALESCE(s.is_public_achievement_list, FALSE)
        OR ar.resident_id = (SELECT public.current_user_id())
        OR (SELECT public.has_permission('achievements:manage'))
      THEN d.display_name
      ELSE NULL
    END AS display_name
  FROM public.achievement_records ar
  LEFT JOIN public.get_resident_directory() d ON d.id = ar.resident_id
  LEFT JOIN public.user_settings s ON s.resident_id = ar.resident_id
  WHERE auth.role() = 'authenticated';
$$;

REVOKE ALL ON FUNCTION public.get_achievement_records_view() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_achievement_records_view() TO authenticated;

CREATE VIEW public.achievement_records_view WITH (security_invoker = true) AS
SELECT * FROM public.get_achievement_records_view();

GRANT SELECT ON public.achievement_records_view TO authenticated;
