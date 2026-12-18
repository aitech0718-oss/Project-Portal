import React from 'react';

const STATUS_MAP: Record<string, string> = {
  available: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  approved: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  verified: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  completed: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  present: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  resolved: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  finalized: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  active: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  open: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',

  allocated: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  locked: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  claimed: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  submitted: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  scheduled: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  in_progress: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',
  internal: 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]',

  pending: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  under_review: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  revision_requested: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  needs_revision: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  late: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  ongoing: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',
  external: 'bg-[#FDE68A] text-[#78350F] border-[#FCD34D]',

  absent: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  rejected: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  cancelled: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',

  archived: 'bg-[#F3EFF6] text-[#4D4351] border-[#D0C2D2]',
  closed: 'bg-[#F3EFF6] text-[#4D4351] border-[#D0C2D2]',
  todo: 'bg-[#F3EFF6] text-[#4D4351] border-[#D0C2D2]',
  excused: 'bg-[#F3EFF6] text-[#4D4351] border-[#D0C2D2]',
  inactive: 'bg-[#F3EFF6] text-[#4D4351] border-[#D0C2D2]',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const key = status.toLowerCase();
  const cls = STATUS_MAP[key] || 'bg-[#EFE2FA] text-[#5B1682] border-[#DFC4F5]';
  const text = label || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span className={`inline-flex items-center px-3 py-0.5 rounded-full text-label-sm font-bold border whitespace-nowrap ${cls}`}>
      {text}
    </span>
  );
}
