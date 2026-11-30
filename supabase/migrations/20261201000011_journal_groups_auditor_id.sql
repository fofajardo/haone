-- Replace journal_groups.was_audited (BOOLEAN) with auditor_id (UUID, nullable)
-- Backfill existing audited rows with 00000000-0000-0000-0000-000000000000.

ALTER TABLE public.journal_groups
  ADD COLUMN IF NOT EXISTS auditor_id UUID;

UPDATE public.journal_groups
SET auditor_id = '00000000-0000-0000-0000-000000000000'::UUID
WHERE was_audited = TRUE AND auditor_id IS NULL;

ALTER TABLE public.journal_groups
  DROP COLUMN IF EXISTS was_audited;

-- Update save_journal_entry RPC to use auditor_id instead of was_audited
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
      auditor_id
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
      NULLIF(p_group->>'auditor_id', '')::UUID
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
      auditor_id = CASE WHEN p_group ? 'auditor_id' THEN NULLIF(p_group->>'auditor_id', '')::UUID ELSE auditor_id END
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
