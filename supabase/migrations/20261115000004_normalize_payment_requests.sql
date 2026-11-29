-- Normalize payment_requests fee columns into items JSONB referencing fee_codes(id)
-- and remove payment_request_field bridge column from fee_codes.

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill items from legacy water_fee, assoc_fee, and misc columns
UPDATE public.payment_requests pr
SET items = COALESCE(
  (
    SELECT jsonb_agg(
      jsonb_build_object(
        'fee_code', fc.id,
        'value', CASE fc.payment_request_field
          WHEN 'waterFee' THEN COALESCE(pr.water_fee, 0)
          WHEN 'assocFee' THEN COALESCE(pr.assoc_fee, 0)
          WHEN 'misc' THEN COALESCE(pr.misc, 0)
          ELSE 0
        END
      )
    )
    FROM public.fee_codes fc
    WHERE fc.payment_request_field IN ('waterFee', 'assocFee', 'misc')
      AND (
        (fc.payment_request_field = 'waterFee' AND COALESCE(pr.water_fee, 0) <> 0) OR
        (fc.payment_request_field = 'assocFee' AND COALESCE(pr.assoc_fee, 0) <> 0) OR
        (fc.payment_request_field = 'misc' AND COALESCE(pr.misc, 0) <> 0)
      )
  ),
  '[]'::jsonb
);

ALTER TABLE public.payment_requests
  ALTER COLUMN resident_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS payment_requests_amounts_chk,
  DROP COLUMN IF EXISTS water_fee,
  DROP COLUMN IF EXISTS assoc_fee,
  DROP COLUMN IF EXISTS misc;

ALTER TABLE public.fee_codes
  DROP COLUMN IF EXISTS payment_request_field;
