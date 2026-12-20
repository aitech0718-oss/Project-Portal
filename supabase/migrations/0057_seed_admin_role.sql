-- Drop restrictive profiles role check if present, confirm admin@rajalakshmi.edu.in, and grant 'admin' role
DO $$
DECLARE
  v_con text;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.profiles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%role%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

UPDATE auth.users
SET email_confirmed_at = COALESCE(email_confirmed_at, now())
WHERE email = 'admin@rajalakshmi.edu.in';

INSERT INTO public.profiles (id, role, email, full_name, department)
SELECT id, 'admin', email, 'Portal Administrator', 'Administration'
FROM auth.users
WHERE email = 'admin@rajalakshmi.edu.in'
ON CONFLICT (id) DO UPDATE SET role = 'admin', full_name = 'Portal Administrator', department = 'Administration';

INSERT INTO public.user_roles (user_id, role, is_active)
SELECT id, 'admin', true
FROM auth.users
WHERE email = 'admin@rajalakshmi.edu.in'
ON CONFLICT (user_id, role) DO UPDATE SET is_active = true;
