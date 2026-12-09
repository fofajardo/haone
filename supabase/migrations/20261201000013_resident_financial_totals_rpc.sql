-- ============================================================
-- Single-query view for resident reservations + financial summary
-- Uses LEFT JOIN LATERAL + composite indexes so term_id / LIMIT
-- filter reservations FIRST before touching journal_groups/journal.
-- ============================================================

DROP FUNCTION IF EXISTS public.get_resident_financial_totals(INTEGER, UUID);

CREATE INDEX IF NOT EXISTS journal_groups_resident_term_idx
  ON public.journal_groups (resident_id, term_id);

CREATE INDEX IF NOT EXISTS journal_group_id_idx
  ON public.journal (group_id);

CREATE OR REPLACE VIEW public.reservations_summary_view WITH (security_invoker = true) AS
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
  COALESCE(fin.total_base, 0)::NUMERIC AS total_base,
  COALESCE(fin.paid, 0)::NUMERIC AS paid,
  COALESCE(fin.waived, 0)::NUMERIC AS waived,
  (COALESCE(fin.total_base, 0) - COALESCE(fin.paid, 0) - COALESCE(fin.waived, 0))::NUMERIC AS bal,
  (COALESCE(fin.total_base, 0) - COALESCE(fin.paid, 0) - COALESCE(fin.waived, 0)) <= 0 AS is_fully_paid,
  COALESCE(fin.fee_balances, '{}'::jsonb) AS fee_balances
FROM public.reservations r
LEFT JOIN public.users u ON u.id = r.resident_id
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(COALESCE(fs.amount, 0)), 0)::NUMERIC AS total_base,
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
  FROM public.fee_codes fc
  LEFT JOIN public.fee_schedule fs
    ON fs.term_id = r.term_id
   AND fs.fee_code_id = fc.id
  LEFT JOIN LATERAL (
    SELECT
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
    WHERE jg.resident_id = r.resident_id
      AND jg.term_id = r.term_id
      AND j.fee_code::TEXT = fc.id::TEXT
  ) ft ON TRUE
  WHERE fc.is_mandatory = TRUE
) fin ON TRUE;
