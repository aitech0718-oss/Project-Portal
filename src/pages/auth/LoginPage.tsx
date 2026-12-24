import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  AlertCircle,
  Info,
  ShieldCheck,
  ArrowRightCircle,
  Mail,
  Lock,
} from 'lucide-react';
import { useAuth, getRoleHomePath } from '@/contexts/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { universalLoginSchema } from '@/lib/validation';

export function LoginPage() {
  const { session, activeRole, roles, signInUniversal } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    try {
      const reason = localStorage.getItem('pap_forced_logout_reason');
      if (reason) {
        localStorage.removeItem('pap_forced_logout_reason');
        return reason;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (submitting || !session || !activeRole) return;
    if (roles.length > 1) {
      navigate('/select-role', { replace: true });
    } else {
      navigate(getRoleHomePath(activeRole), { replace: true });
    }
  }, [session, activeRole, roles.length, submitting, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = universalLoginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.errors[0].message);
      return;
    }

    setSubmitting(true);
    const res = await signInUniversal(parsed.data.identifier, parsed.data.password);
    setSubmitting(false);

    if (res.error) {
      setErrorMsg(res.error);
    } else if (res.rolesCount && res.rolesCount > 1) {
      navigate('/select-role', { replace: true });
    } else if (res.redirectRole) {
      navigate(getRoleHomePath(res.redirectRole), { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-[#FCFBF8] flex flex-col items-center justify-between px-4 py-6 sm:py-10">
      {/* Top Institutional Brand Header */}
      <div className="w-full max-w-xl mx-auto flex flex-col items-center text-center pt-2">
        <img
          src="/assets/rec-logo.png"
          alt="Rajalakshmi Engineering College"
          className="h-14 sm:h-16 w-auto object-contain mix-blend-multiply select-none"
        />

        <div className="w-full flex items-center justify-center gap-4 mt-4">
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#E5C158] to-[#D4A738]" />
          <span className="font-headline text-title-md sm:text-headline-md text-light-primary tracking-tight whitespace-nowrap">
            Project Portal
          </span>
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#E5C158] to-[#D4A738]" />
        </div>
        <p className="font-body text-body-md text-light-on-surface-variant mt-1">
          Academic Capstone &amp; Research
        </p>
      </div>

      {/* Centered Universal Authentication Card */}
      <main className="w-full max-w-[480px] mx-auto my-6 bg-light-surface border border-light-outline-variant/80 rounded-xl shadow-ambient p-5 sm:p-8 flex flex-col gap-5">
        <div className="text-center flex flex-col gap-1">
          <h1 className="font-display text-headline-md sm:text-headline-lg text-[#241332]">
            Sign in to your portal
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Enter your institutional email or roll number / faculty ID and password.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-md bg-light-error-container border border-light-error/30 p-3 flex items-start gap-2.5 text-light-on-error-container text-body-md"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-identifier" className="text-label-lg text-[#241332]">
              Email or Roll Number / Faculty ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-light-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. 2116241001001 or name@rajalakshmi.edu.in"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/30 focus:border-light-primary"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="text-label-lg text-[#241332]">
                Password
              </label>
              <Link to="/forgot-password" className="text-label-md text-light-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-light-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-11 py-2.5 rounded-md border border-light-outline-variant bg-light-surface text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/30 focus:border-light-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-light-on-surface-variant hover:text-light-on-surface"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!isSupabaseConfigured && (
            <div className="rounded-md bg-[#FFFDF7] border border-[#E5C158] p-3.5 flex items-start gap-2">
              <Info className="w-4 h-4 text-light-primary shrink-0 mt-0.5" />
              <p className="text-label-sm font-normal text-light-on-surface-variant">
                Running in local demo mode. Configure <code className="font-mono">.env</code> to sign in against live Supabase.
              </p>
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 text-label-sm font-normal text-light-on-surface-variant text-center">
            <ShieldCheck className="w-4 h-4 text-light-primary shrink-0" />
            <span>Your workspace is assigned automatically based on your verified institutional role.</span>
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-md bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ArrowRightCircle className="w-4 h-4" />
            <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>
      </main>

      {/* Bottom Institutional Footer */}
      <footer className="w-full max-w-xl mx-auto flex items-center justify-center gap-4 pb-2">
        <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#E5C158]" />
        <span className="font-body text-label-sm font-normal text-light-primary whitespace-nowrap">
          Rajalakshmi Engineering College | Project Portal
        </span>
        <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#E5C158]" />
      </footer>
    </div>
  );
}
