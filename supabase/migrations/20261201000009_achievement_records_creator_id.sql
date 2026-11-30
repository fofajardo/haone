-- Rename achievement_records.recorder_id -> creator_id

ALTER TABLE public.achievement_records
  RENAME COLUMN recorder_id TO creator_id;
