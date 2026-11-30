-- Rename accounts -> reservations, accounts.account_notes -> notes,
-- and registrations.account_type -> reservation_type.

ALTER TABLE public.accounts RENAME TO reservations;

ALTER TABLE public.reservations
  RENAME COLUMN account_notes TO notes;

ALTER INDEX IF EXISTS public.accounts_term_id_idx
  RENAME TO reservations_term_id_idx;

ALTER TABLE public.registrations
  RENAME COLUMN account_type TO reservation_type;

-- Recreate RLS policies on reservations
DROP POLICY IF EXISTS accounts_select ON public.reservations;
DROP POLICY IF EXISTS accounts_write ON public.reservations;

CREATE POLICY reservations_select ON public.reservations FOR SELECT TO authenticated
  USING ((SELECT is_officer()) OR resident_id = (SELECT current_user_id()));
CREATE POLICY reservations_write ON public.reservations FOR ALL TO authenticated
  USING ((SELECT is_officer())) WITH CHECK ((SELECT is_officer()));

-- Update can_access_laundry() to query public.reservations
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
  FROM public.reservations
  WHERE resident_id = public.current_user_id() AND term_id = v_term_id;

  RETURN COALESCE(UPPER(BTRIM(v_type)) IN ('STUDENT', 'BOOTCAMP', 'TRANSIENT'), FALSE);
END;
$$;

-- Update registrations_guard_trg() to use reservation_type and public.reservations
CREATE OR REPLACE FUNCTION public.registrations_guard_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') <> 'authenticated' OR public.is_officer() THEN
    RETURN NEW;
  END IF;

  NEW.timestamp := NOW();
  NEW.decline_reason := NULL;

  IF COALESCE(NEW.evaluated, FALSE) AND NOT (
    UPPER(COALESCE(NEW.reservation_type, '')) = 'ALUMNUS'
    AND EXISTS (
      SELECT 1 FROM public.reservations r
      WHERE r.resident_id = public.current_user_id()
        AND r.term_id IS DISTINCT FROM NEW.term_id
    )
  ) THEN
    NEW.evaluated := FALSE;
  END IF;

  RETURN NEW;
END;
$$;

-- Update get_admin_dashboard_stats() to query public.reservations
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
  active_reservations AS (
    SELECT r.resident_id
    FROM public.reservations r
    WHERE r.term_id = p_term_id
      AND COALESCE(r.bed, '') NOT LIKE '%(%'
  ),
  reservation_payments AS (
    SELECT
      ar.resident_id,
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
    FROM active_reservations ar
    LEFT JOIN public.journal_groups jg
      ON jg.resident_id = ar.resident_id AND jg.term_id = p_term_id
    LEFT JOIN public.journal j
      ON j.group_id = jg.id
    LEFT JOIN public.fee_codes fc
      ON fc.id::TEXT = j.fee_code::TEXT
    GROUP BY ar.resident_id
  ),
  reservation_summary AS (
    SELECT
      COUNT(*)::INTEGER AS active_residents,
      COALESCE(SUM(rp.paid), 0)::NUMERIC AS total_collected,
      CASE
        WHEN COUNT(*) > 0 THEN
          (COUNT(*) FILTER (
            WHERE (SELECT total_base FROM mandatory_base) - rp.paid - rp.waived <= 0
          )::NUMERIC / COUNT(*)::NUMERIC) * 100
        ELSE 0::NUMERIC
      END AS collection_rate
    FROM reservation_payments rp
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
    r.active_residents,
    p.pending_receipts,
    r.total_collected,
    r.collection_rate
  FROM reservation_summary r
  CROSS JOIN pending_summary p;
$$;
