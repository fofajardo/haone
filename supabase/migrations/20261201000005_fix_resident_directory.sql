-- ============================================================
-- Update get_resident_directory() & resident_directory view:
-- remove dropped u.override_name and use stored u.display_name
-- / u.display_name_fl (which already respect lived names).
-- ============================================================

DROP VIEW IF EXISTS public.fridge_items_view;
DROP VIEW IF EXISTS public.resident_directory;
DROP FUNCTION IF EXISTS public.get_resident_directory();

CREATE OR REPLACE FUNCTION public.get_resident_directory()
RETURNS TABLE (
  id UUID,
  email TEXT,
  last_name TEXT,
  first_name TEXT,
  middle_name TEXT,
  suffix TEXT,
  display_name TEXT,
  display_name_fl TEXT,
  tags TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.email,
    u.last_name,
    u.first_name,
    u.middle_name,
    u.suffix,
    u.display_name,
    u.display_name_fl,
    u.tags
  FROM public.users u
  WHERE auth.role() = 'authenticated';
$$;

CREATE OR REPLACE VIEW public.resident_directory WITH (security_invoker = true) AS
SELECT * FROM public.get_resident_directory();

CREATE OR REPLACE VIEW public.fridge_items_view WITH (security_invoker = true) AS
SELECT
  f.*,
  d.display_name    AS resident_display_name,
  d.display_name_fl AS resident_display_name_fl
FROM public.fridge_items f
LEFT JOIN public.resident_directory d ON d.id = f.resident_id;
