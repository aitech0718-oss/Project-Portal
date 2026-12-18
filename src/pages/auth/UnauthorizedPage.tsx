import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth, getRoleHomePath } from '@/contexts/AuthContext';

export function UnauthorizedPage() {
  const { activeRole, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-light-surface-container-low">
      <div className="w-full max-w-lg bg-light-surface border border-light-outline-variant rounded-lg p-6 sm:p-8 shadow-ambient text-center flex flex-col items-center gap-4">
        <img
          src="/assets/unauthorized-illustration.png"
          alt="Access denied"
          className="w-44 h-44 object-contain rounded-md"
        />
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container text-label-md">
          <ShieldAlert className="w-4 h-4" />
          Unauthorized Access
        </div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Access Denied</h1>
        <p className="text-body-md text-light-on-surface-variant max-w-md">
          Your current institutional role does not have permission to view this workspace or resource.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
          {activeRole ? (
            <button
              type="button"
              onClick={() => navigate(getRoleHomePath(activeRole))}
              className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to My Dashboard
            </button>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/login');
            }}
            className="px-4 py-2.5 rounded border border-light-outline-variant text-label-lg text-light-on-surface hover:bg-light-surface-container"
          >
            Return to Login
          </button>
        </div>
      </div>
    </div>
  );
}
