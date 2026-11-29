-- Create fund_accounts table (replaces MOP_* constants and translateMop)
-- and migrate journal_groups.account_id -> nullable resident_id (drops fake SYSTEM_IDS users).

CREATE TABLE IF NOT EXISTS public.fund_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  short_label TEXT NOT NULL,
  handler_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  account_number TEXT,
  notes TEXT,
  qr_contents TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'RETIRED')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL
);

ALTER TABLE public.fund_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read fund_accounts"
  ON public.fund_accounts FOR SELECT
  USING (true);

CREATE POLICY "Officers can insert fund_accounts"
  ON public.fund_accounts FOR INSERT
  WITH CHECK (public.is_officer());

CREATE POLICY "Officers can update fund_accounts"
  ON public.fund_accounts FOR UPDATE
  USING (public.is_officer())
  WITH CHECK (public.is_officer());

CREATE POLICY "Officers can delete fund_accounts"
  ON public.fund_accounts FOR DELETE
  USING (public.is_officer());

-- Seed default fund accounts
INSERT INTO public.fund_accounts (code, label, short_label, status, sort_order) VALUES
  ('CASH', 'Cash', 'Cash', 'ACTIVE', 0),
  ('GCASH', 'G-Xchange / GCash', 'GCash', 'ACTIVE', 1),
  ('MAYA', 'Maya Philippines, Inc. / Maya Wallet', 'Maya', 'ACTIVE', 2)
ON CONFLICT (code) DO NOTHING;

-- Migrate any additional MOP_* constants into fund_accounts
INSERT INTO public.fund_accounts (code, label, short_label, status, sort_order)
SELECT
  UPPER(TRIM(COALESCE(NULLIF(value, ''), REPLACE(key, 'MOP_', '')))),
  COALESCE(NULLIF(TRIM(description), ''), UPPER(TRIM(COALESCE(NULLIF(value, ''), REPLACE(key, 'MOP_', ''))))),
  UPPER(TRIM(COALESCE(NULLIF(value, ''), REPLACE(key, 'MOP_', '')))),
  'ACTIVE',
  10
FROM public.constants
WHERE key LIKE 'MOP_%'
ON CONFLICT (code) DO NOTHING;

-- journal_groups: add fund_account_id, backfill from mop, drop mop
ALTER TABLE public.journal_groups
  ADD COLUMN IF NOT EXISTS fund_account_id UUID REFERENCES public.fund_accounts(id) ON DELETE RESTRICT;

UPDATE public.journal_groups jg
SET fund_account_id = fa.id
FROM public.fund_accounts fa
WHERE jg.mop IS NOT NULL
  AND UPPER(TRIM(jg.mop)) = fa.code;

ALTER TABLE public.journal_groups
  DROP COLUMN IF EXISTS mop;

CREATE INDEX IF NOT EXISTS journal_groups_fund_account_id_idx ON public.journal_groups (fund_account_id);

-- journal_groups: null out fake SYSTEM_IDS users, rename account_id -> resident_id
UPDATE public.journal_groups
SET account_id = NULL
WHERE account_id IN (
  '65eb6240-8200-48dd-a1b9-01c5994c77d7',
  '45ee82f7-103f-4607-80b8-6377a76441b7',
  '62383fc4-ce56-407e-adb0-962f0c77a132'
);

ALTER TABLE public.journal_groups
  ALTER COLUMN account_id DROP NOT NULL;

ALTER TABLE public.journal_groups
  RENAME COLUMN account_id TO resident_id;

-- Remove acknowledgment receipts for org-level transactions (no resident)
DELETE FROM public.acknowledgment_receipts ar
USING public.journal_groups jg
WHERE ar.group_id = jg.id
  AND jg.resident_id IS NULL;

-- payment_requests: add fund_account_id, backfill from mop, drop mop
ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS fund_account_id UUID REFERENCES public.fund_accounts(id) ON DELETE RESTRICT;

UPDATE public.payment_requests pr
SET fund_account_id = fa.id
FROM public.fund_accounts fa
WHERE pr.mop IS NOT NULL
  AND UPPER(TRIM(pr.mop)) = fa.code;

ALTER TABLE public.payment_requests
  DROP COLUMN IF EXISTS mop;

CREATE INDEX IF NOT EXISTS payment_requests_fund_account_id_idx ON public.payment_requests (fund_account_id);

-- Clean up legacy MOP_* constants
DELETE FROM public.constants WHERE key LIKE 'MOP_%';

-- Clean up fake SYSTEM_IDS users if no remaining references exist
DELETE FROM public.users
WHERE id IN (
  '65eb6240-8200-48dd-a1b9-01c5994c77d7',
  '45ee82f7-103f-4607-80b8-6377a76441b7',
  '62383fc4-ce56-407e-adb0-962f0c77a132'
)
AND NOT EXISTS (SELECT 1 FROM public.journal_groups jg WHERE jg.creator_id = users.id OR jg.resident_id = users.id)
AND NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.resident_id = users.id OR a.issuer_id = users.id);
