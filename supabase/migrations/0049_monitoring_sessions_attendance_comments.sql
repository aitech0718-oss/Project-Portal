-- Add separate attendance_records jsonb to meetings for Supervisor Monitoring Sessions
-- so monitoring attendance stays completely separate from main 4 review attendance.

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS attendance_records jsonb NOT NULL DEFAULT '{}'::jsonb;
