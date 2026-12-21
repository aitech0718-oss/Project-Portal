import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Inbox, ShieldCheck } from 'lucide-react';

export type LoadingVariant = 'auth' | 'dashboard' | 'marks' | 'table' | 'default';

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-light-surface border border-light-outline-variant rounded-md p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-12 h-12 rounded-full bg-light-surface-container flex items-center justify-center text-light-primary">
        <Icon className="w-6 h-6" />
      </div>
      <div className="max-w-md">
        <h3 className="font-headline text-title-md text-light-on-surface">{title}</h3>
        <p className="text-body-md text-light-on-surface-variant mt-1">{description}</p>
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

function LogoBoundaryBadge({
  size = 'md',
  showShield = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  showShield?: boolean;
}) {
  const dims =
    size === 'lg'
      ? { outer: 'w-24 h-24', inner: 'w-16 h-16', img: 'w-11 h-11', badge: 'w-6 h-6' }
      : size === 'md'
      ? { outer: 'w-16 h-16', inner: 'w-11 h-11', img: 'w-7 h-7', badge: 'w-5 h-5' }
      : { outer: 'w-11 h-11', inner: 'w-8 h-8', img: 'w-5 h-5', badge: 'w-4 h-4' };

  return (
    <div className={`relative ${dims.outer} flex items-center justify-center shrink-0`}>
      {/* Soft breathing boundary aura */}
      <div
        className="absolute inset-0 rounded-full border-2 border-[#681B91]/20 bg-[#EFE2FA]/45 animate-portal-pulse-ring"
        aria-hidden="true"
      />
      {/* Rotating primary conic boundary arc */}
      <div
        className="absolute inset-0.5 rounded-full animate-portal-orbit"
        style={{
          background:
            'conic-gradient(from 0deg, #681B91 0deg, #A855F7 85deg, rgba(104, 27, 145, 0.12) 140deg, rgba(104, 27, 145, 0.08) 360deg)',
          WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))',
          mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))',
        }}
        aria-hidden="true"
      />
      {/* Counter-rotating subtle dashed inner boundary */}
      <div
        className="absolute inset-2 rounded-full border border-dashed border-[#681B91]/30 animate-portal-orbit-slow"
        aria-hidden="true"
      />
      {/* Center logo container */}
      <div
        className={`relative ${dims.inner} rounded-full bg-white border border-[#E5E0EB] shadow-sm flex items-center justify-center overflow-hidden`}
      >
        <img
          src="/app-icon.png"
          alt="Project Portal"
          className={`${dims.img} object-contain`}
        />
      </div>
      {showShield && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 ${dims.badge} rounded-full bg-[#681B91] text-white border-2 border-white flex items-center justify-center shadow-sm`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
        </span>
      )}
    </div>
  );
}

function inferLoadingVariant(message: string): LoadingVariant {
  const m = message.toLowerCase();
  if (m.includes('credential') || m.includes('workspace') || m.includes('authoriz') || m.includes('verif')) {
    return 'auth';
  }
  if (m.includes('dashboard') || m.includes('analytics') || m.includes('overview')) {
    return 'dashboard';
  }
  if (m.includes('mark') || m.includes('evaluat') || m.includes('review')) {
    return 'marks';
  }
  if (
    m.includes('team') ||
    m.includes('project') ||
    m.includes('attendance') ||
    m.includes('submission') ||
    m.includes('student') ||
    m.includes('faculty') ||
    m.includes('template') ||
    m.includes('instruction') ||
    m.includes('meeting') ||
    m.includes('task') ||
    m.includes('discussion')
  ) {
    return 'table';
  }
  return 'default';
}

export function LoadingState({
  message = 'Loading portal data...',
  variant,
}: {
  message?: string;
  variant?: LoadingVariant;
}) {
  const resolved = variant ?? inferLoadingVariant(message);

  if (resolved === 'auth') {
    return (
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-8 sm:p-10 shadow-card flex flex-col items-center justify-center text-center gap-5">
        <LogoBoundaryBadge size="lg" showShield />
        <div className="flex flex-col gap-1.5">
          <span className="inline-flex items-center justify-center self-center px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[11px] font-bold uppercase tracking-wider">
            Project Portal Security
          </span>
          <h2 className="font-headline text-title-md text-[#3B0764] mt-1">
            {message}
          </h2>
          <p className="text-body-sm text-[#6B6370]">
            Validating session, role permissions, and portal access
          </p>
        </div>
        <div className="w-full max-w-[240px] flex flex-col gap-2">
          <div className="h-1.5 w-full rounded-full bg-[#F3EFF6] overflow-hidden">
            <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#681B91] via-[#9333EA] to-[#681B91] animate-pulse" />
          </div>
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6B6370]">
            <span>Session</span>
            <span>Role Guard</span>
            <span>Workspace</span>
          </div>
        </div>
      </div>
    );
  }

  if (resolved === 'dashboard') {
    return (
      <div className="flex flex-col gap-5">
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex items-center gap-4">
          <LogoBoundaryBadge size="sm" />
          <div className="min-w-0">
            <p className="text-label-lg font-semibold text-[#3B0764]">{message}</p>
            <p className="text-body-sm text-[#6B6370]">Syncing real-time portal metrics and status...</p>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card animate-pulse">
              <div className="flex items-center justify-between mb-3">
                <div className="h-3 w-20 rounded bg-[#EFE2FA]" />
                <div className="w-8 h-8 rounded-full bg-[#F3EFF6]" />
              </div>
              <div className="h-7 w-14 rounded bg-[#E5E0EB] mb-2" />
              <div className="h-3 w-24 rounded bg-[#F3EFF6]" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[0, 1].map((i) => (
            <div key={i} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card h-48 animate-pulse flex flex-col justify-between">
              <div className="h-4 w-40 rounded bg-[#EFE2FA]" />
              <div className="h-24 w-full rounded-xl bg-[#FAF5FF]" />
              <div className="h-3 w-28 rounded bg-[#F3EFF6]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (resolved === 'marks') {
    return (
      <div className="flex flex-col gap-4">
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex items-center gap-4">
          <LogoBoundaryBadge size="md" />
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[11px] font-bold uppercase tracking-wider mb-1">
              Evaluation &amp; Rubrics
            </span>
            <p className="text-label-lg font-semibold text-[#3B0764]">{message}</p>
            <p className="text-body-sm text-[#6B6370]">Checking schedule, verification status, and criteria...</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-[#E5E0EB] rounded-xl p-4 animate-pulse flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="h-4 w-36 rounded bg-[#EFE2FA]" />
                <div className="h-7 w-16 rounded-md bg-[#F3EFF6]" />
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#F3EFF6]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (resolved === 'table') {
    return (
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 sm:p-6 shadow-card flex flex-col gap-4">
        <div className="flex items-center gap-3.5 pb-3 border-b border-[#F0ECF5]">
          <LogoBoundaryBadge size="sm" />
          <div>
            <p className="text-label-lg font-semibold text-[#3B0764]">{message}</p>
            <p className="text-body-sm text-[#6B6370]">Fetching latest records from Supabase...</p>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-[#FCFAFD] border border-[#F0ECF5] px-4 flex items-center justify-between animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#EFE2FA]" />
                <div className="flex flex-col gap-1.5">
                  <div className="h-3.5 w-36 rounded bg-[#E5E0EB]" />
                  <div className="h-2.5 w-24 rounded bg-[#F3EFF6]" />
                </div>
              </div>
              <div className="h-6 w-20 rounded-full bg-[#EFE2FA]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E5E0EB] rounded-2xl p-8 sm:p-10 shadow-card flex flex-col items-center justify-center gap-4 text-center">
      <LogoBoundaryBadge size="md" />
      <div>
        <p className="text-label-lg font-semibold text-[#3B0764]">{message}</p>
        <p className="text-body-sm text-[#6B6370] mt-0.5">Please wait a moment...</p>
      </div>
    </div>
  );
}
