-- ============================================================
-- Permission-Based Access Control (PBAC)
-- Adds users.permissions JSONB, SQL permission helpers,
-- backfills existing officers with ["*"], and updates RLS.
-- ============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill existing officers with superadmin wildcard so no one loses access
UPDATE public.users u
SET permissions = '["*"]'::jsonb
WHERE u.permissions = '[]'::jsonb
  AND EXISTS (SELECT 1 FROM public.officers o WHERE o.resident_id = u.id);

-- ── Permission Helper Functions ──────────────────────────────

CREATE OR REPLACE FUNCTION public.current_user_permissions()
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT permissions FROM public.users WHERE id = public.current_user_id()),
    '[]'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_perm TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_perms JSONB;
  v_prefix TEXT;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN TRUE;
  END IF;

  v_perms := public.current_user_permissions();
  IF jsonb_typeof(v_perms) <> 'array' OR jsonb_array_length(v_perms) = 0 THEN
    RETURN FALSE;
  END IF;

  IF v_perms ? '*' THEN
    RETURN TRUE;
  END IF;

  IF v_perms ? p_perm THEN
    RETURN TRUE;
  END IF;

  v_prefix := split_part(p_perm, ':', 1);
  IF v_prefix <> '' AND v_perms ? (v_prefix || ':*') THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.has_any_admin_permission()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(public.current_user_permissions()) AS elem
      WHERE elem <> '' AND left(elem, 1) <> '!'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_restricted(p_perm TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_perms JSONB;
  v_key TEXT;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN FALSE;
  END IF;

  v_perms := public.current_user_permissions();
  IF jsonb_typeof(v_perms) <> 'array' THEN
    RETURN FALSE;
  END IF;

  v_key := CASE WHEN left(p_perm, 1) = '!' THEN p_perm ELSE '!' || p_perm END;
  RETURN v_perms ? v_key;
END;
$$;

-- Supersede is_officer() to delegate to has_any_admin_permission()
CREATE OR REPLACE FUNCTION public.is_officer()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_any_admin_permission();
$$;

-- Update users_view to expose permissions (self or users:manage_permissions) and gate PII on users:read_pii
CREATE OR REPLACE VIEW public.users_view WITH (security_invoker = true) AS
SELECT
  u.id,
  u.email,
  u.last_name,
  u.first_name,
  u.middle_name,
  u.suffix,
  u.display_name,
  u.display_name_fl,
  u.student_no,
  u.college,
  u.degree_program,
  u.tags,
  CASE
    WHEN (SELECT auth.role() = 'service_role' OR public.has_permission('users:read_pii')) THEN u.metadata
    ELSE NULLIF(
      jsonb_strip_nulls(
        jsonb_build_object(
          'nickname', u.metadata->>'nickname',
          'lived_first_name', u.metadata->>'lived_first_name',
          'lived_last_name', u.metadata->>'lived_last_name',
          'fb_link', u.metadata->>'fb_link'
        )
      ),
      '{}'::JSONB
    )
  END AS metadata,
  u.created_at,
  CASE
    WHEN (SELECT auth.role() = 'service_role' OR public.has_permission('users:manage_permissions') OR u.id = public.current_user_id())
      THEN u.permissions
    ELSE '[]'::jsonb
  END AS permissions
FROM public.users u;

-- ── Granular RLS Policies ────────────────────────────────────

-- journal_groups
DROP POLICY IF EXISTS journal_groups_select ON public.journal_groups;
DROP POLICY IF EXISTS journal_groups_write ON public.journal_groups;
DROP POLICY IF EXISTS journal_groups_insert ON public.journal_groups;
DROP POLICY IF EXISTS journal_groups_update ON public.journal_groups;
DROP POLICY IF EXISTS journal_groups_delete ON public.journal_groups;

CREATE POLICY journal_groups_select ON public.journal_groups FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('transactions:read'))
    OR ((SELECT public.has_permission('transactions:read:own')) AND creator_id = (SELECT public.current_user_id()))
    OR resident_id = (SELECT public.current_user_id())
  );

CREATE POLICY journal_groups_insert ON public.journal_groups FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_permission('transactions:create')));

CREATE POLICY journal_groups_update ON public.journal_groups FOR UPDATE TO authenticated
  USING (
    (SELECT public.has_permission('transactions:update'))
    OR (SELECT public.has_permission('transactions:audit'))
    OR ((SELECT public.has_permission('transactions:update:own')) AND creator_id = (SELECT public.current_user_id()))
  )
  WITH CHECK (
    (SELECT public.has_permission('transactions:update'))
    OR (SELECT public.has_permission('transactions:audit'))
    OR ((SELECT public.has_permission('transactions:update:own')) AND creator_id = (SELECT public.current_user_id()))
  );

CREATE POLICY journal_groups_delete ON public.journal_groups FOR DELETE TO authenticated
  USING ((SELECT public.has_permission('transactions:delete')));

-- journal (line items)
DROP POLICY IF EXISTS journal_select ON public.journal;
DROP POLICY IF EXISTS journal_write ON public.journal;

CREATE POLICY journal_select ON public.journal FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('transactions:read'))
    OR EXISTS (
      SELECT 1 FROM public.journal_groups g
      WHERE g.id = journal.group_id
        AND (
          g.resident_id = (SELECT public.current_user_id())
          OR ((SELECT public.has_permission('transactions:read:own')) AND g.creator_id = (SELECT public.current_user_id()))
        )
    )
  );

CREATE POLICY journal_write ON public.journal FOR ALL TO authenticated
  USING (
    (SELECT public.has_permission('transactions:create'))
    OR (SELECT public.has_permission('transactions:update'))
    OR (SELECT public.has_permission('transactions:delete'))
    OR (
      (SELECT public.has_permission('transactions:update:own'))
      AND EXISTS (
        SELECT 1 FROM public.journal_groups g
        WHERE g.id = journal.group_id AND g.creator_id = (SELECT public.current_user_id())
      )
    )
  )
  WITH CHECK (
    (SELECT public.has_permission('transactions:create'))
    OR (SELECT public.has_permission('transactions:update'))
    OR (SELECT public.has_permission('transactions:update:own'))
  );

-- acknowledgment_receipts
DROP POLICY IF EXISTS ack_receipts_select ON public.acknowledgment_receipts;
DROP POLICY IF EXISTS ack_receipts_write ON public.acknowledgment_receipts;

CREATE POLICY ack_receipts_select ON public.acknowledgment_receipts FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('transactions:read'))
    OR (SELECT public.has_permission('receipts:issue'))
    OR EXISTS (
      SELECT 1 FROM public.journal_groups g
      WHERE g.id = acknowledgment_receipts.group_id
        AND (
          g.resident_id = (SELECT public.current_user_id())
          OR ((SELECT public.has_permission('transactions:read:own')) AND g.creator_id = (SELECT public.current_user_id()))
        )
    )
  );

CREATE POLICY ack_receipts_write ON public.acknowledgment_receipts FOR ALL TO authenticated
  USING ((SELECT public.has_permission('receipts:issue')) OR (SELECT public.has_permission('transactions:create')))
  WITH CHECK ((SELECT public.has_permission('receipts:issue')) OR (SELECT public.has_permission('transactions:create')));

-- payment_requests (with !payment_requests:submit restriction)
DROP POLICY IF EXISTS payment_requests_select ON public.payment_requests;
DROP POLICY IF EXISTS payment_requests_insert ON public.payment_requests;
DROP POLICY IF EXISTS payment_requests_update ON public.payment_requests;
DROP POLICY IF EXISTS payment_requests_delete ON public.payment_requests;

CREATE POLICY payment_requests_select ON public.payment_requests FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('payment_requests:read'))
    OR (SELECT public.has_permission('payment_requests:review'))
    OR resident_id = (SELECT public.current_user_id())
  );

CREATE POLICY payment_requests_insert ON public.payment_requests FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_permission('payment_requests:review'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('payment_requests:submit'))
    )
  );

CREATE POLICY payment_requests_update ON public.payment_requests FOR UPDATE TO authenticated
  USING ((SELECT public.has_permission('payment_requests:review')))
  WITH CHECK ((SELECT public.has_permission('payment_requests:review')));

CREATE POLICY payment_requests_delete ON public.payment_requests FOR DELETE TO authenticated
  USING ((SELECT public.has_permission('payment_requests:review')));

-- laundry (with !laundry:reserve restriction)
DROP POLICY IF EXISTS laundry_select ON public.laundry;
DROP POLICY IF EXISTS laundry_insert ON public.laundry;
DROP POLICY IF EXISTS laundry_update ON public.laundry;
DROP POLICY IF EXISTS laundry_delete ON public.laundry;

CREATE POLICY laundry_select ON public.laundry FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('laundry:read'))
    OR (SELECT public.has_permission('laundry:manage'))
    OR (SELECT public.can_access_laundry())
  );

CREATE POLICY laundry_insert ON public.laundry FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_permission('laundry:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND (SELECT public.can_access_laundry())
      AND NOT (SELECT public.is_restricted('laundry:reserve'))
    )
  );

CREATE POLICY laundry_update ON public.laundry FOR UPDATE TO authenticated
  USING (
    (SELECT public.has_permission('laundry:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('laundry:reserve'))
    )
  )
  WITH CHECK (
    (SELECT public.has_permission('laundry:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('laundry:reserve'))
    )
  );

CREATE POLICY laundry_delete ON public.laundry FOR DELETE TO authenticated
  USING (
    (SELECT public.has_permission('laundry:manage'))
    OR resident_id = (SELECT public.current_user_id())
  );

-- fridge_items (with !fridge:use restriction)
DROP POLICY IF EXISTS fridge_insert ON public.fridge_items;
DROP POLICY IF EXISTS fridge_update ON public.fridge_items;
DROP POLICY IF EXISTS fridge_delete ON public.fridge_items;

CREATE POLICY fridge_insert ON public.fridge_items FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_permission('fridge:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('fridge:use'))
    )
  );

CREATE POLICY fridge_update ON public.fridge_items FOR UPDATE TO authenticated
  USING (
    (SELECT public.has_permission('fridge:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('fridge:use'))
    )
  )
  WITH CHECK (
    (SELECT public.has_permission('fridge:manage'))
    OR (
      resident_id = (SELECT public.current_user_id())
      AND NOT (SELECT public.is_restricted('fridge:use'))
    )
  );

CREATE POLICY fridge_delete ON public.fridge_items FOR DELETE TO authenticated
  USING (
    (SELECT public.has_permission('fridge:manage'))
    OR resident_id = (SELECT public.current_user_id())
  );
-- ============================================================
-- PBAC User Visibility & Term Scope Restrictions
-- - users:read (all users) vs users:read:active_term (active term residents + self) vs self only
-- - terms:read:all (all terms) vs active term only
-- - terms:set_active (can change active term)
-- ============================================================

CREATE OR REPLACE FUNCTION public.active_term_id()
RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT term_id FROM public.terms WHERE is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.can_read_term(p_term_id INTEGER)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    auth.role() = 'service_role'
    OR public.has_permission('terms:read:all')
    OR p_term_id IS NOT DISTINCT FROM public.active_term_id();
$$;

-- users SELECT: all users | active-term residents | self
DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('users:read'))
    OR id = (SELECT public.current_user_id())
    OR (
      (SELECT public.has_permission('users:read:active_term'))
      AND EXISTS (
        SELECT 1 FROM public.reservations r
        WHERE r.resident_id = users.id
          AND r.term_id = (SELECT public.active_term_id())
      )
    )
  );

-- reservations SELECT: respect term scope for admin reads
DROP POLICY IF EXISTS reservations_select ON public.reservations;
CREATE POLICY reservations_select ON public.reservations FOR SELECT TO authenticated
  USING (
    resident_id = (SELECT public.current_user_id())
    OR (
      ((SELECT public.has_permission('reservations:read')) OR (SELECT public.has_permission('reservations:manage')))
      AND (SELECT public.can_read_term(reservations.term_id))
    )
  );

-- journal_groups SELECT: respect term scope for admin reads
DROP POLICY IF EXISTS journal_groups_select ON public.journal_groups;
CREATE POLICY journal_groups_select ON public.journal_groups FOR SELECT TO authenticated
  USING (
    resident_id = (SELECT public.current_user_id())
    OR (
      (
        (SELECT public.has_permission('transactions:read'))
        OR ((SELECT public.has_permission('transactions:read:own')) AND creator_id = (SELECT public.current_user_id()))
      )
      AND (SELECT public.can_read_term(journal_groups.term_id))
    )
  );

-- registrations SELECT: respect term scope for admin reads
DROP POLICY IF EXISTS registrations_select ON public.registrations;
CREATE POLICY registrations_select ON public.registrations FOR SELECT TO authenticated
  USING (
    email = (SELECT LOWER(BTRIM(COALESCE(auth.jwt()->>'email', ''))))
    OR (
      ((SELECT public.has_permission('registrations:read')) OR (SELECT public.has_permission('registrations:review')))
      AND (SELECT public.can_read_term(registrations.term_id))
    )
  );

-- terms write: require terms:set_active or fees:manage
DROP POLICY IF EXISTS terms_write ON public.terms;
CREATE POLICY terms_write ON public.terms FOR ALL TO authenticated
  USING ((SELECT public.has_permission('terms:set_active')) OR (SELECT public.has_permission('fees:manage')))
  WITH CHECK ((SELECT public.has_permission('terms:set_active')) OR (SELECT public.has_permission('fees:manage')));
-- ============================================================
-- Remaining Granular PBAC RLS Policies
-- Covers: users (write), officers, announcements, achievements,
-- achievement_records, fee_codes, fee_schedule, fund_accounts,
-- constants, and banned account blocking (!app:ban).
-- ============================================================

-- users write
DROP POLICY IF EXISTS users_insert ON public.users;
DROP POLICY IF EXISTS users_update ON public.users;
DROP POLICY IF EXISTS users_delete ON public.users;
DROP POLICY IF EXISTS users_write ON public.users;

CREATE POLICY users_insert ON public.users FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_permission('users:create')));

CREATE POLICY users_update ON public.users FOR UPDATE TO authenticated
  USING (
    (SELECT public.has_permission('users:update'))
    OR (SELECT public.has_permission('users:manage_permissions'))
    OR (id = (SELECT public.current_user_id()) AND NOT (SELECT public.is_restricted('profile:edit')))
  )
  WITH CHECK (
    (SELECT public.has_permission('users:update'))
    OR (SELECT public.has_permission('users:manage_permissions'))
    OR (id = (SELECT public.current_user_id()) AND NOT (SELECT public.is_restricted('profile:edit')))
  );

CREATE POLICY users_delete ON public.users FOR DELETE TO authenticated
  USING ((SELECT public.has_permission('users:delete')));

-- officers
DROP POLICY IF EXISTS officers_select ON public.officers;
DROP POLICY IF EXISTS officers_write ON public.officers;

CREATE POLICY officers_select ON public.officers FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY officers_write ON public.officers FOR ALL TO authenticated
  USING ((SELECT public.has_permission('officers:manage')))
  WITH CHECK ((SELECT public.has_permission('officers:manage')));

-- announcements
DROP POLICY IF EXISTS announcements_select ON public.announcements;
DROP POLICY IF EXISTS announcements_write ON public.announcements;

CREATE POLICY announcements_select ON public.announcements FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('announcements:read_hidden'))
    OR (SELECT public.has_permission('announcements:manage'))
    OR (is_admin_only = FALSE AND is_unlisted = FALSE)
  );

CREATE POLICY announcements_write ON public.announcements FOR ALL TO authenticated
  USING ((SELECT public.has_permission('announcements:manage')))
  WITH CHECK ((SELECT public.has_permission('announcements:manage')));

-- achievements
DROP POLICY IF EXISTS achievements_write ON public.achievements;
CREATE POLICY achievements_write ON public.achievements FOR ALL TO authenticated
  USING ((SELECT public.has_permission('achievements:manage')))
  WITH CHECK ((SELECT public.has_permission('achievements:manage')));

-- achievement_records
DROP POLICY IF EXISTS ach_records_select ON public.achievement_records;
DROP POLICY IF EXISTS ach_records_write ON public.achievement_records;

CREATE POLICY ach_records_select ON public.achievement_records FOR SELECT TO authenticated
  USING (
    (SELECT public.has_permission('achievements:read'))
    OR (SELECT public.has_permission('achievements:award'))
    OR (resident_id = (SELECT public.current_user_id()) AND NOT (SELECT public.is_restricted('achievements:view')))
  );

CREATE POLICY ach_records_write ON public.achievement_records FOR ALL TO authenticated
  USING ((SELECT public.has_permission('achievements:award')) OR (SELECT public.has_permission('achievements:manage')))
  WITH CHECK ((SELECT public.has_permission('achievements:award')) OR (SELECT public.has_permission('achievements:manage')));

-- fee_codes, fee_schedule, fund_accounts
DROP POLICY IF EXISTS fee_codes_write ON public.fee_codes;
CREATE POLICY fee_codes_write ON public.fee_codes FOR ALL TO authenticated
  USING ((SELECT public.has_permission('fees:manage')))
  WITH CHECK ((SELECT public.has_permission('fees:manage')));

DROP POLICY IF EXISTS fee_schedule_write ON public.fee_schedule;
CREATE POLICY fee_schedule_write ON public.fee_schedule FOR ALL TO authenticated
  USING ((SELECT public.has_permission('fees:manage')))
  WITH CHECK ((SELECT public.has_permission('fees:manage')));

DROP POLICY IF EXISTS fund_accounts_write ON public.fund_accounts;
CREATE POLICY fund_accounts_write ON public.fund_accounts FOR ALL TO authenticated
  USING ((SELECT public.has_permission('fees:manage')))
  WITH CHECK ((SELECT public.has_permission('fees:manage')));

-- constants
DROP POLICY IF EXISTS constants_write ON public.constants;
CREATE POLICY constants_write ON public.constants FOR ALL TO authenticated
  USING ((SELECT public.has_permission('settings:manage')))
  WITH CHECK ((SELECT public.has_permission('settings:manage')));

-- reservations write
DROP POLICY IF EXISTS reservations_write ON public.reservations;
CREATE POLICY reservations_write ON public.reservations FOR ALL TO authenticated
  USING (
    (SELECT public.has_permission('reservations:manage'))
    OR (SELECT public.has_permission('reservations:clearance'))
    OR (SELECT public.has_permission('reservations:delist'))
  )
  WITH CHECK (
    (SELECT public.has_permission('reservations:manage'))
    OR (SELECT public.has_permission('reservations:clearance'))
    OR (SELECT public.has_permission('reservations:delist'))
  );

-- registrations update/delete
DROP POLICY IF EXISTS registrations_update ON public.registrations;
DROP POLICY IF EXISTS registrations_delete ON public.registrations;
CREATE POLICY registrations_update ON public.registrations FOR UPDATE TO authenticated
  USING ((SELECT public.has_permission('registrations:review')))
  WITH CHECK ((SELECT public.has_permission('registrations:review')));
CREATE POLICY registrations_delete ON public.registrations FOR DELETE TO authenticated
  USING ((SELECT public.has_permission('registrations:review')));
