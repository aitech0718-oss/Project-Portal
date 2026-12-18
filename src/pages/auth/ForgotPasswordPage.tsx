import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { forgotPasswordSchema } from '@/lib/validation';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.errors[0].message);
      return;
    }
    setLoading(true);
    const { error: supaErr } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (supaErr) setError(supaErr.message);
    else setSent(true);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-light-surface-container-low">
      <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 sm:p-8 shadow-ambient">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-label-md text-light-primary hover:underline mb-5">
          <ArrowLeft className="w-4 h-4" />
          Back to Login
        </Link>
        <h1 className="font-headline text-headline-md text-light-on-surface">Reset Institutional Password</h1>
        <p className="text-body-md text-light-on-surface-variant mt-1">
          Enter your faculty, reviewer, or coordinator email to receive a password reset link.
        </p>

        {sent ? (
          <div className="mt-6 rounded-md bg-success-container border border-success/30 p-4 text-on-success-container flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-label-lg">Reset Link Dispatched</p>
              <p className="text-body-md mt-1">
                If an account exists for <span className="font-bold">{email}</span>, a password recovery link has been sent.
              </p>
            </div>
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
              <label htmlFor="reset-email" className="text-label-lg text-light-on-surface">
                Institutional Email
              </label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@university.edu"
                className="w-full px-3.5 py-2.5 rounded border border-light-outline-variant text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary/30 focus:border-light-primary"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Mail className="w-4 h-4" />
              <span>{loading ? 'Sending...' : 'Send Reset Link'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
