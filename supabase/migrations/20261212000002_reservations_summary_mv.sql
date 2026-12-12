DROP VIEW IF EXISTS public.reservations_summary_view;
DROP MATERIALIZED VIEW IF EXISTS public.reservations_summary_mv;

CREATE MATERIALIZED VIEW public.reservations_summary_mv AS
WITH fee_totals AS (
  SELECT
    jg.resident_id,
    jg.term_id,
    j.fee_code::TEXT AS fee_code_id,
    COALESCE(SUM(
      CASE
        WHEN UPPER(COALESCE(jg.type, '')) NOT LIKE '%WAIVED%' THEN j.value
        ELSE 0
      END
    ), 0)::NUMERIC AS paid,
    COALESCE(SUM(
      CASE
        WHEN UPPER(COALESCE(jg.type, '')) LIKE '%WAIVED%' THEN j.value
        ELSE 0
      END
    ), 0)::NUMERIC AS waived
  FROM public.journal_groups jg
  JOIN public.journal j ON j.group_id = jg.id
  WHERE jg.resident_id IS NOT NULL
    AND jg.term_id IS NOT NULL
  GROUP BY jg.resident_id, jg.term_id, j.fee_code::TEXT
),
term_fee_base AS (
  SELECT
    fs.term_id,
    COALESCE(SUM(COALESCE(fs.amount, 0)), 0)::NUMERIC AS total_base
  FROM public.fee_codes fc
  LEFT JOIN public.fee_schedule fs ON fs.fee_code_id = fc.id
  WHERE fc.is_mandatory = TRUE
  GROUP BY fs.term_id
),
res_fin AS (
  SELECT
    r.id AS reservation_id,
    COALESCE(tb.total_base, 0)::NUMERIC AS total_base,
    COALESCE(SUM(COALESCE(ft.paid, 0)), 0)::NUMERIC AS paid,
    COALESCE(SUM(COALESCE(ft.waived, 0)), 0)::NUMERIC AS waived,
    COALESCE(
      jsonb_object_agg(
        fc.id::TEXT,
        jsonb_build_object(
          'base', COALESCE(fs.amount, 0),
          'paid', COALESCE(ft.paid, 0),
          'waived', COALESCE(ft.waived, 0),
          'balance', COALESCE(fs.amount, 0) - COALESCE(ft.paid, 0) - COALESCE(ft.waived, 0),
          'collectionPeriods', GREATEST(1, COALESCE(fs.collection_periods, 1))
        )
      ) FILTER (WHERE fc.id IS NOT NULL),
      '{}'::jsonb
    ) AS fee_balances
  FROM public.reservations r
  LEFT JOIN term_fee_base tb ON tb.term_id = r.term_id
  LEFT JOIN public.fee_codes fc ON fc.is_mandatory = TRUE
  LEFT JOIN public.fee_schedule fs
    ON fs.term_id = r.term_id
   AND fs.fee_code_id = fc.id
  LEFT JOIN fee_totals ft
    ON ft.resident_id = r.resident_id
   AND ft.term_id = r.term_id
   AND ft.fee_code_id = fc.id::TEXT
  GROUP BY r.id, tb.total_base
)
SELECT
  r.id,
  r.resident_id,
  r.term_id,
  r.room,
  r.bed,
  r.ce_ref_no,
  r.ce_issued,
  r.ce_link,
  r.notes,
  r.issuer_id,
  r.check_in_date,
  r.type,
  r.created_at,
  u.email,
  u.display_name,
  u.display_name_fl,
  u.student_no,
  u.college,
  u.degree_program,
  COALESCE(rf.total_base, 0)::NUMERIC AS total_base,
  COALESCE(rf.paid, 0)::NUMERIC AS paid,
  COALESCE(rf.waived, 0)::NUMERIC AS waived,
  (COALESCE(rf.total_base, 0) - COALESCE(rf.paid, 0) - COALESCE(rf.waived, 0))::NUMERIC AS bal,
  (COALESCE(rf.total_base, 0) - COALESCE(rf.paid, 0) - COALESCE(rf.waived, 0)) <= 0 AS is_fully_paid,
  COALESCE(rf.fee_balances, '{}'::jsonb) AS fee_balances
FROM public.reservations r
LEFT JOIN public.users u ON u.id = r.resident_id
LEFT JOIN res_fin rf ON rf.reservation_id = r.id;

CREATE UNIQUE INDEX reservations_summary_mv_id_uidx
  ON public.reservations_summary_mv (id);

CREATE INDEX reservations_summary_mv_created_id_idx
  ON public.reservations_summary_mv (created_at ASC, id ASC);

CREATE INDEX reservations_summary_mv_term_created_id_idx
  ON public.reservations_summary_mv (term_id, created_at ASC, id ASC);

CREATE OR REPLACE FUNCTION public.refresh_reservations_summary_mv()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.reservations_summary_mv;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_reservations_summary_mv() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_reservations_summary_mv() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_reservations_summary(
  p_term_id INTEGER DEFAULT NULL,
  p_resident_id UUID DEFAULT NULL
)
RETURNS SETOF public.reservations_summary_mv
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.*
  FROM public.reservations_summary_mv m
  WHERE (p_term_id IS NULL OR m.term_id = p_term_id)
    AND (p_resident_id IS NULL OR m.resident_id = p_resident_id)
    AND (
      m.resident_id = (SELECT public.current_user_id())
      OR (
        ((SELECT public.has_permission('reservations:read')) OR (SELECT public.has_permission('reservations:manage')))
        AND (SELECT public.can_read_term(m.term_id))
      )
    )
  ORDER BY m.created_at ASC, m.id ASC;
$$;

REVOKE ALL ON FUNCTION public.get_reservations_summary(INTEGER, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_reservations_summary(INTEGER, UUID) TO authenticated;

REVOKE ALL ON public.reservations_summary_mv FROM anon, authenticated;
