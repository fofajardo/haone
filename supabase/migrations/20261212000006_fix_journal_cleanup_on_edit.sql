CREATE OR REPLACE FUNCTION public.cleanup_journal_group_trg()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.skip_journal_cleanup', TRUE) = 'true' THEN
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.journal WHERE group_id = OLD.group_id) THEN
    DELETE FROM public.journal_groups WHERE id = OLD.group_id;
  END IF;
  RETURN OLD;
END;
$$;
