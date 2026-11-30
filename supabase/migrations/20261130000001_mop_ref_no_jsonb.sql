-- ============================================================
-- Migrate journal_groups.mop_ref_no from TEXT to JSONB
-- and rename column to payment_references
-- ============================================================
-- Converts legacy semicolon/colon/comma-delimited reference strings into
-- structured JSONB objects: { "ref": "...", "ref_2": "...", "instapay": "...", "url": "..." }
-- Strips empty / "N/A" placeholders, preserves URLs, detects swapped 6-digit InstaPay codes,
-- and handles multi-ref entries (e.g. MBAFF...;;20251030TLBPPHMM..., 1783661357607, 8D07 836E 9A1B;987287).

CREATE OR REPLACE FUNCTION pg_temp.add_refs(target JSONB, raw_ref TEXT)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  subparts TEXT[];
  sp TEXT;
  base_key TEXT;
  idx INT;
BEGIN
  IF raw_ref ~* '^https?://' THEN
    subparts := ARRAY[raw_ref];
  ELSE
    subparts := regexp_split_to_array(raw_ref, '[,_]');
  END IF;

  FOREACH sp IN ARRAY subparts LOOP
    sp := btrim(sp);
    IF sp <> '' AND upper(sp) <> 'N/A' THEN
      IF sp ~* '^MBA' THEN
        base_key := 'lbp';
      ELSIF sp ~* '^BPI DEPOSIT' THEN
        base_key := 'bpi_otc';
      ELSIF sp ~* '^BN-' THEN
        base_key := 'bdo';
      ELSIF sp ~ '^[0-9A-Fa-f]{4} [0-9A-Fa-f]{4} [0-9A-Fa-f]{4}$' THEN
        base_key := 'maya';
      ELSE
        base_key := 'ref';
      END IF;

      IF NOT (target ? base_key) THEN
        target := target || jsonb_build_object(base_key, sp);
      ELSE
        idx := 2;
        WHILE target ? (base_key || '_' || idx::TEXT) LOOP
          idx := idx + 1;
        END LOOP;
        target := target || jsonb_build_object(base_key || '_' || idx::TEXT, sp);
      END IF;
    END IF;
  END LOOP;

  RETURN target;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.parse_mop_ref_no(raw_val TEXT)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  cleaned TEXT;
  parts TEXT[];
  tok TEXT;
  valid_tokens TEXT[] := ARRAY[]::TEXT[];
  p0 TEXT;
  p1 TEXT;
  result JSONB := '{}'::JSONB;
  is_bank_ref_1 BOOLEAN;
  is_6digit_0 BOOLEAN;
  is_6digit_1 BOOLEAN;
BEGIN
  IF raw_val IS NULL THEN
    RETURN NULL;
  END IF;

  cleaned := btrim(raw_val);
  IF cleaned = '' OR upper(cleaned) = 'N/A' THEN
    RETURN NULL;
  END IF;

  -- Split on ';' if present, else URL check, else ':' if present, else single/comma value
  IF position(';' IN cleaned) > 0 THEN
    parts := string_to_array(cleaned, ';');
  ELSIF cleaned ~* '^https?://' THEN
    RETURN jsonb_build_object('url', cleaned);
  ELSIF position(':' IN cleaned) > 0 THEN
    parts := string_to_array(cleaned, ':');
  ELSE
    result := pg_temp.add_refs(result, cleaned);
    IF result = '{}'::JSONB THEN
      RETURN NULL;
    END IF;
    RETURN result;
  END IF;

  -- Case A: 3+ slots (e.g., double-semicolon "MBAFF...;;20251030TLBPPHMM...")
  IF array_length(parts, 1) >= 3 THEN
    FOREACH tok IN ARRAY parts LOOP
      tok := btrim(tok);
      IF tok <> '' AND upper(tok) <> 'N/A' THEN
        valid_tokens := array_append(valid_tokens, tok);
      END IF;
    END LOOP;

    IF array_length(valid_tokens, 1) IS NULL THEN
      RETURN NULL;
    END IF;

    FOREACH tok IN ARRAY valid_tokens LOOP
      IF tok ~ '^\d{6}$' AND NOT (result ? 'instapay') THEN
        result := result || jsonb_build_object('instapay', tok);
      ELSE
        result := pg_temp.add_refs(result, tok);
      END IF;
    END LOOP;

    IF result = '{}'::JSONB THEN
      RETURN NULL;
    END IF;
    RETURN result;
  END IF;

  -- Case B: 2 slots [p0, p1]
  p0 := btrim(COALESCE(parts[1], ''));
  p1 := btrim(COALESCE(parts[2], ''));
  IF upper(p0) = 'N/A' THEN p0 := ''; END IF;
  IF upper(p1) = 'N/A' THEN p1 := ''; END IF;

  IF p0 = '' AND p1 = '' THEN
    RETURN NULL;
  END IF;

  is_bank_ref_1 := (p1 ~* '^MBA') OR (length(p1) >= 10 AND p1 ~ '[A-Za-z]');
  is_6digit_0 := p0 ~ '^\d{6}$';
  is_6digit_1 := p1 ~ '^\d{6}$';

  IF p0 <> '' AND p1 = '' THEN
    result := pg_temp.add_refs(result, p0);
  ELSIF p0 = '' AND p1 <> '' THEN
    IF is_bank_ref_1 THEN
      result := pg_temp.add_refs(result, p1);
    ELSE
      result := result || jsonb_build_object('instapay', p1);
    END IF;
  ELSE
    -- Both p0 and p1 present
    IF is_6digit_0 AND NOT is_6digit_1 THEN
      -- Swapped: 6-digit InstaPay in slot 0, actual ref in slot 1
      result := pg_temp.add_refs(result, p1);
      result := result || jsonb_build_object('instapay', p0);
    ELSIF is_bank_ref_1 THEN
      -- Both are bank/transfer reference numbers (no InstaPay)
      result := pg_temp.add_refs(result, p0);
      result := pg_temp.add_refs(result, p1);
    ELSE
      result := pg_temp.add_refs(result, p0);
      result := result || jsonb_build_object('instapay', p1);
    END IF;
  END IF;

  IF result = '{}'::JSONB THEN
    RETURN NULL;
  END IF;
  RETURN result;
END;
$$;

ALTER TABLE public.journal_groups
  ALTER COLUMN mop_ref_no TYPE JSONB
  USING pg_temp.parse_mop_ref_no(mop_ref_no);

ALTER TABLE public.journal_groups
  RENAME COLUMN mop_ref_no TO payment_references;
