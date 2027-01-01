import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  UserCheck,
  ClipboardCheck,
  GraduationCap,
  ArrowRight,
  CheckSquare,
  LogOut,
} from 'lucide-react';
import { useAuth, getRoleHomePath } from '@/contexts/AuthContext';
import type { PortalRole } from '@/types/database';
import { LoadingState } from '@/components/ui/EmptyState';

const ROLE_META: Record<
  PortalRole,
  {
    title: string;
    subtitle: string;
    description: string;
    Icon: typeof GraduationCap;
  }
> = {
  admin: {
    title: 'Admin',
    subtitle: 'Full Portal Administration',
    description: 'Configure academic years, portal settings, Coordinator accounts, panel allocations, overall marks finalization, and system reports.',
    Icon: ShieldCheck,
  },
  coordinator: {
    title: 'Coordinator',
    subtitle: 'Assigned Section Management',
    description: 'Manage your assigned section teams, verify Main Review uploads, monitor attendance, and review marks.',
    Icon: ShieldCheck,
  },
  super_coordinator: {
    title: 'Super Coordinator',
    subtitle: 'Cross-Section Academic Coordination',
    description: 'Oversee all teams across Sections A–E (team-wise, section-wise, roll-wise), schedule Main Reviews, and monitor marks & uploads.',
    Icon: ShieldCheck,
  },
  supervisor: {
    title: 'Supervisor',
    subtitle: 'Assigned Faculty Role',
    description: 'Guide assigned student teams, mark daily attendance, post instructions, and enter supervisor marks.',
    Icon: UserCheck,
  },
  reviewer: {
    title: 'Reviewer',
    subtitle: 'Assigned Evaluation Role',
    description: 'Evaluate allotted teams across 0th–3rd review stages, preview submitted PDFs, and submit criterion marks.',
    Icon: ClipboardCheck,
  },
  student: {
    title: 'Student',
    subtitle: 'Academic Capstone Role',
    description: 'Form or join a team, claim an available project, upload review PDFs, and track marks & remarks.',
    Icon: GraduationCap,
  },
};

export function RoleSelectorPage() {
  const { session, profile, roles, activeRole, switchRole, signOut, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !session) {
      navigate('/login', { replace: true });
    } else if (!loading && session && roles.length === 1) {
      navigate(getRoleHomePath(roles[0]), { replace: true });
    }
  }, [loading, session, roles, navigate]);

  if (loading || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF5FC]">
        <div className="w-full max-w-md">
          <LoadingState variant="auth" message="Loading authorized workspaces..." />
        </div>
      </div>
    );
  }

  const handleOpen = (role: PortalRole) => {
    switchRole(role);
    navigate(getRoleHomePath(role));
  };

  return (
    <div className="min-h-screen bg-[#FAF8FC] flex flex-col justify-between p-4 sm:p-8">
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 my-auto">
        {/* Top Regal Purple Banner matching reference */}
        <div className="rounded-2xl bg-gradient-to-r from-[#681B91] to-[#4B106E] text-white p-6 sm:p-8 shadow-ambient flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold tracking-wider uppercase">
              <CheckSquare className="w-3.5 h-3.5" />
              {roles.length} Authorized Role{roles.length === 1 ? '' : 's'}
            </span>
            <h1 className="font-display text-headline-md sm:text-display-md text-white">
              Welcome, {profile?.full_name || 'Portal User'}
            </h1>
            <p className="font-body text-body-md sm:text-body-lg text-white/85 max-w-2xl">
              Select which institutional workspace you want to open. You can switch roles anytime from the sidebar without signing out.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/login');
            }}
            className="self-start sm:self-center px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-label-md inline-flex items-center gap-2 shrink-0 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>

        {/* 2-Column Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {roles.map((r) => {
            const meta = ROLE_META[r];
            const Icon = meta.Icon;
            const isActive = activeRole === r;
            return (
              <div
                key={r}
                className={`bg-light-surface rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all shadow-card ${
                  isActive
                    ? 'border-2 border-light-primary ring-2 ring-light-primary/10'
                    : 'border border-light-outline-variant hover:border-light-primary/60'
                }`}
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-[#EFE2FA] text-[#5B1682] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-headline text-title-md text-[#3B0764]">{meta.title}</h2>
                        <p className="text-label-md text-[#A16207] font-bold">{meta.subtitle}</p>
                      </div>
                    </div>
                    {isActive && (
                      <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] text-label-sm font-bold">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-body-md text-[#6B6370] leading-relaxed">{meta.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpen(r)}
                  className="w-full py-3 px-4 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Open {meta.title} Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
