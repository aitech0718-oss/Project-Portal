-- Add document upload support for Supervisor Monitoring Sessions (meetings)
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS document_name text,
  ADD COLUMN IF NOT EXISTS document_path text,
  ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS uploaded_at timestamptz;
