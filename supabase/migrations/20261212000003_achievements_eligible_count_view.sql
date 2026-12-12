CREATE OR REPLACE VIEW public.achievements_with_counts_view WITH (security_invoker = true) AS
SELECT
  a.*,
  CASE
    WHEN a.term_id IS NOT NULL THEN (
      SELECT COUNT(*)::INTEGER
      FROM public.reservations r
      WHERE r.term_id = a.term_id
    )
    ELSE (
      SELECT COUNT(*)::INTEGER
      FROM public.users u
    )
  END AS total_eligible_count
FROM public.achievements a;

GRANT SELECT ON public.achievements_with_counts_view TO authenticated;
