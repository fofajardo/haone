-- Clear internal clearance URLs from accounts.ce_link so only legacy/external
-- links are stored, matching acknowledgment_receipts.receipt_url.
-- Internal /clearance/<ce_ref_no> links are derived dynamically on read.
UPDATE accounts
SET ce_link = NULL
WHERE (
  ce_link ~* '^https?://[^/]+/clearance/'
  OR ce_link ~* '^/clearance/'
)
  AND ce_ref_no IS NOT NULL
  AND BTRIM(ce_ref_no) NOT IN ('', 'N/A', '#N/A');
