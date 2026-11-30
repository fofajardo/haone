-- ============================================================
-- Atomic save_journal_entry RPC + DB-enforced AR invariants
-- ============================================================

-- 1. Auto-delete AR if a journal_group's resident_id becomes NULL
CREATE OR REPLACE FUNCTION public.cleanup_ar_on_null_resident_trg()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.resident_id IS NULL THEN
    DELETE FROM public.acknowledgment_receipts WHERE group_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_journal_groups_cleanup_ar ON public.journal_groups;
CREATE TRIGGER trg_journal_groups_cleanup_ar
  AFTER UPDATE OF resident_id ON public.journal_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_ar_on_null_resident_trg();

-- 2. Block creating/updating AR for org-level (resident_id IS NULL) journal_groups
CREATE OR REPLACE FUNCTION public.guard_ar_resident_trg()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.journal_groups
    WHERE id = NEW.group_id AND resident_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Acknowledgment receipts require a resident-linked transaction';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ar_require_resident ON public.acknowledgment_receipts;
CREATE TRIGGER trg_ar_require_resident
  BEFORE INSERT OR UPDATE ON public.acknowledgment_receipts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_ar_resident_trg();

-- 3. Atomic RPC: saves journal_groups + journal items + acknowledgment_receipts in 1 transaction
CREATE OR REPLACE FUNCTION public.save_journal_entry(
  p_group JSONB,
  p_items JSONB DEFAULT NULL,
  p_receipt JSONB DEFAULT NULL,
  p_clear_receipt BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_group_id UUID := COALESCE(NULLIF(p_group->>'id', '')::UUID, gen_random_uuid());
  v_exists BOOLEAN;
  v_resident_id UUID;
  v_receipt_id UUID;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.journal_groups WHERE id = v_group_id) INTO v_exists;

  IF NOT v_exists THEN
    INSERT INTO public.journal_groups (
      id,
      date,
      creator_id,
      resident_id,
      fund_account_id,
      term_id,
      type,
      notes,
      notes_private,
      payment_references,
      was_audited
    ) VALUES (
      v_group_id,
      COALESCE(NULLIF(p_group->>'date', '')::DATE, CURRENT_DATE),
      NULLIF(p_group->>'creator_id', '')::UUID,
      NULLIF(p_group->>'resident_id', '')::UUID,
      NULLIF(p_group->>'fund_account_id', '')::UUID,
      NULLIF(p_group->>'term_id', '')::INTEGER,
      p_group->>'type',
      COALESCE(p_group->>'notes', ''),
      COALESCE(p_group->>'notes_private', ''),
      CASE WHEN p_group ? 'payment_references' THEN p_group->'payment_references' ELSE NULL END,
      COALESCE((p_group->>'was_audited')::BOOLEAN, FALSE)
    );
  ELSE
    UPDATE public.journal_groups
    SET
      date = CASE WHEN p_group ? 'date' THEN NULLIF(p_group->>'date', '')::DATE ELSE date END,
      creator_id = CASE WHEN p_group ? 'creator_id' THEN NULLIF(p_group->>'creator_id', '')::UUID ELSE creator_id END,
      resident_id = CASE WHEN p_group ? 'resident_id' THEN NULLIF(p_group->>'resident_id', '')::UUID ELSE resident_id END,
      fund_account_id = CASE WHEN p_group ? 'fund_account_id' THEN NULLIF(p_group->>'fund_account_id', '')::UUID ELSE fund_account_id END,
      term_id = CASE WHEN p_group ? 'term_id' THEN NULLIF(p_group->>'term_id', '')::INTEGER ELSE term_id END,
      type = CASE WHEN p_group ? 'type' THEN p_group->>'type' ELSE type END,
      notes = CASE WHEN p_group ? 'notes' THEN p_group->>'notes' ELSE notes END,
      notes_private = CASE WHEN p_group ? 'notes_private' THEN p_group->>'notes_private' ELSE notes_private END,
      payment_references = CASE WHEN p_group ? 'payment_references' THEN p_group->'payment_references' ELSE payment_references END,
      was_audited = CASE WHEN p_group ? 'was_audited' THEN (p_group->>'was_audited')::BOOLEAN ELSE was_audited END
    WHERE id = v_group_id;
  END IF;

  IF p_items IS NOT NULL THEN
    DELETE FROM public.journal WHERE group_id = v_group_id;
    INSERT INTO public.journal (id, group_id, fee_code, value)
    SELECT
      COALESCE(NULLIF(item->>'id', '')::UUID, gen_random_uuid()),
      v_group_id,
      item->>'fee_code',
      COALESCE((item->>'value')::NUMERIC, 0)
    FROM jsonb_array_elements(p_items) AS item;
  END IF;

  SELECT resident_id INTO v_resident_id FROM public.journal_groups WHERE id = v_group_id;

  IF p_clear_receipt OR v_resident_id IS NULL THEN
    DELETE FROM public.acknowledgment_receipts WHERE group_id = v_group_id;
  ELSIF p_receipt IS NOT NULL THEN
    v_receipt_id := COALESCE(NULLIF(p_receipt->>'id', '')::UUID, gen_random_uuid());
    INSERT INTO public.acknowledgment_receipts (id, group_id, date_issued, receipt_url)
    VALUES (
      v_receipt_id,
      v_group_id,
      NULLIF(p_receipt->>'date_issued', '')::DATE,
      NULLIF(BTRIM(COALESCE(p_receipt->>'receipt_url', '')), '')
    )
    ON CONFLICT (group_id) DO UPDATE SET
      id = CASE WHEN p_receipt ? 'id' AND NULLIF(p_receipt->>'id', '') IS NOT NULL THEN EXCLUDED.id ELSE acknowledgment_receipts.id END,
      date_issued = CASE WHEN p_receipt ? 'date_issued' THEN EXCLUDED.date_issued ELSE acknowledgment_receipts.date_issued END,
      receipt_url = CASE WHEN p_receipt ? 'receipt_url' THEN EXCLUDED.receipt_url ELSE acknowledgment_receipts.receipt_url END;
  END IF;

  RETURN v_group_id;
END;
$$;
