import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  tone?: 'purple' | 'success' | 'warning' | 'neutral';
  onClick?: () => void;
}

export function StatCard({ title, value, subtitle, icon: Icon, tone = 'purple', onClick }: StatCardProps) {
  const iconStyle = {
    purple: 'bg-[#EFE2FA] text-[#5B1682]',
    success: 'bg-[#DCFCE7] text-[#15803D]',
    warning: 'bg-[#FDE68A] text-[#78350F]',
    neutral: 'bg-[#F3EFF6] text-[#4D4351]',
  }[tone];

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-light-surface border border-light-outline-variant rounded-xl p-4 sm:p-5 shadow-card flex items-start justify-between gap-3 ${
        onClick ? 'hover:border-light-primary/60 transition-colors cursor-pointer' : ''
      }`}
    >
      <div className="min-w-0">
        <p className="text-label-md text-[#6B6370]">{title}</p>
        <p className="font-headline text-headline-md text-[#3B0764] mt-1 tabular-nums">{value}</p>
        {subtitle && <p className="text-body-md text-[#A16207] mt-1 truncate">{subtitle}</p>}
      </div>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconStyle}`}>
        <Icon className="w-5 h-5" />
      </div>
    </Tag>
  );
}
