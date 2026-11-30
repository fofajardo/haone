-- ============================================================
-- Single-query RPC for Admin Dashboard summary stats
-- Returns: active_residents, pending_receipts, total_collected, collection_rate
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats(p_term_id INTEGER)
RETURNS TABLE (
  active_residents INTEGER,
  pending_receipts INTEGER,
  total_collected NUMERIC,
  collection_rate NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mandatory_base AS (
    SELECT COALESCE(SUM(fs.amount), 0)::NUMERIC AS total_base
    FROM public.fee_codes fc
    LEFT JOIN public.fee_schedule fs
      ON fs.fee_code_id = fc.id AND fs.term_id = p_term_id
    WHERE fc.is_mandatory = TRUE
  ),
  active_accts AS (
    SELECT a.resident_id
    FROM public.accounts a
    WHERE a.term_id = p_term_id
      AND COALESCE(a.bed, '') NOT LIKE '%(%'
  ),
  acct_payments AS (
    SELECT
      aa.resident_id,
      COALESCE(SUM(
        CASE
          WHEN UPPER(COALESCE(jg.type, '')) NOT LIKE '%WAIVED%' AND fc.is_mandatory
          THEN j.value
          ELSE 0
        END
      ), 0)::NUMERIC AS paid,
      COALESCE(SUM(
        CASE
          WHEN UPPER(COALESCE(jg.type, '')) LIKE '%WAIVED%' AND fc.is_mandatory
          THEN j.value
          ELSE 0
        END
      ), 0)::NUMERIC AS waived
    FROM active_accts aa
    LEFT JOIN public.journal_groups jg
      ON jg.resident_id = aa.resident_id AND jg.term_id = p_term_id
    LEFT JOIN public.journal j
      ON j.group_id = jg.id
    LEFT JOIN public.fee_codes fc
      ON fc.id::TEXT = j.fee_code::TEXT
    GROUP BY aa.resident_id
  ),
  acct_summary AS (
    SELECT
      COUNT(*)::INTEGER AS active_residents,
      COALESCE(SUM(ap.paid), 0)::NUMERIC AS total_collected,
      CASE
        WHEN COUNT(*) > 0 THEN
          (COUNT(*) FILTER (
            WHERE (SELECT total_base FROM mandatory_base) - ap.paid - ap.waived <= 0
          )::NUMERIC / COUNT(*)::NUMERIC) * 100
        ELSE 0::NUMERIC
      END AS collection_rate
    FROM acct_payments ap
  ),
  pending_summary AS (
    SELECT COUNT(*)::INTEGER AS pending_receipts
    FROM public.journal_groups jg
    LEFT JOIN public.acknowledgment_receipts ar ON ar.group_id = jg.id
    WHERE jg.term_id = p_term_id
      AND jg.resident_id IS NOT NULL
      AND ar.date_issued IS NULL
      AND (
        ar.id IS NOT NULL
        OR jg.type IN ('COLLECTION', 'COLLECTION_OTHERS')
      )
  )
  SELECT
    a.active_residents,
    p.pending_receipts,
    a.total_collected,
    a.collection_rate
  FROM acct_summary a
  CROSS JOIN pending_summary p;
$$;
