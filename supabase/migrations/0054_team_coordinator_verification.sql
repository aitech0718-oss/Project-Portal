-- Allocate a Verification Coordinator per team for Main Review upload verification
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS verification_coordinator_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Assign default Academic Project Coordinator to Team X for demo visualization
UPDATE public.teams
SET verification_coordinator_id = (
  SELECT id FROM public.profiles WHERE email = 'coordinator@rajalakshmi.edu.in' LIMIT 1
)
WHERE id = '4e6c12ad-a797-4290-bb0b-7f65bc090e11'
  AND verification_coordinator_id IS NULL;
