CREATE INDEX IF NOT EXISTS registrations_email_term_ts_idx
  ON public.registrations (email, term_id, timestamp DESC);
