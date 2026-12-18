import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { PortalRole } from '@/types/database';
import { LoadingState } from '@/components/ui/EmptyState';

export function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: PortalRole;
  children: React.ReactNode;
}) {
  const { session, roles, activeRole, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-light-surface-container-low">
        <div className="w-full max-w-md">
          <LoadingState message="Verifying portal credentials..." />
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (!roles.includes(allowedRole) || (activeRole && activeRole !== allowedRole)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}
