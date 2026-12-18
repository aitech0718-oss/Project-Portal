import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { resetPasswordSchema } from '@/lib/validation';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.errors[0].message);
      return;
    }
    setLoading(true);
    const { error: supaErr } = await supabase.auth.updateUser({ password: parsed.data.password });
    setLoading(false);
    if (supaErr) setError(supaErr.message);
    else {
      setDone(true);
      setTimeout(() => navigate('/login'), 2000);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-light-surface-container-low">
      <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 sm:p-8 shadow-ambient">
        <h1 className="font-headline text-headline-md text-light-on-surface">Update Password</h1>
        <p className="text-body-md text-light-on-surface-variant mt-1">
          Choose a strong password for your Project Allotment Portal account.
        </p>

        {done ? (
          <div className="mt-6 rounded-md bg-success-container border border-success/30 p-4 text-on-success-container flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span className="text-body-md font-bold">Password updated. Redirecting to login...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            {error && (
              <div className="rounded-md bg-light-error-container border border-light-error/30 p-3 text-light-on-error-container text-body-md flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-pw" className="text-label-lg text-light-on-surface">New Password</label>
              <input
                id="new-pw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded border border-light-outline-variant text-body-md"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="confirm-pw" className="text-label-lg text-light-on-surface">Confirm Password</label>
              <input
                id="confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded border border-light-outline-variant text-body-md"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>{loading ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
