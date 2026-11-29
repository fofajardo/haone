-- Redact secondary_contact, address, and notes in users_view for non-officer residents
-- (even on their own row). Officers and service_role continue to see full values.

CREATE OR REPLACE VIEW public.users_view WITH (security_invoker = true) AS
SELECT
  id,
  email,
  last_name,
  first_name,
  middle_name,
  suffix,
  override_name,
  CASE
    WHEN override_name IS NOT NULL AND TRIM(override_name) <> '' THEN TRIM(override_name)
    ELSE TRIM(CONCAT(
      CASE WHEN last_name IS NOT NULL AND TRIM(last_name) <> '' THEN CONCAT(TRIM(last_name), ', ') ELSE '' END,
      TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(suffix), '')))
    ))
  END AS display_name,
  CASE
    WHEN override_name IS NOT NULL AND TRIM(override_name) <> '' THEN TRIM(override_name)
    ELSE TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(middle_name), ''), NULLIF(TRIM(last_name), ''), NULLIF(TRIM(suffix), '')))
  END AS display_name_fl,
  student_no,
  CASE
    WHEN auth.role() = 'service_role' OR public.is_officer() THEN secondary_contact
    ELSE NULL
  END AS secondary_contact,
  CASE
    WHEN auth.role() = 'service_role' OR public.is_officer() THEN address
    ELSE NULL
  END AS address,
  college,
  degree_program,
  tags,
  CASE
    WHEN auth.role() = 'service_role' OR public.is_officer() THEN notes
    ELSE NULL
  END AS notes,
  created_at
FROM public.users;
