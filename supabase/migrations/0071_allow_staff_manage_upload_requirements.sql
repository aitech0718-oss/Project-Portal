-- 0071: Allow Supervisor & Reviewer (as well as Admin & Coordinator) to manage review_upload_requirements

DROP POLICY IF EXISTS "Staff manage review_upload_requirements" ON public.review_upload_requirements;
CREATE POLICY "Staff manage review_upload_requirements"
  ON public.review_upload_requirements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  );
