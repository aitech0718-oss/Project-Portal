import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';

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

export function LoadingState({ message = 'Loading portal data...' }: { message?: string }) {
  return (
    <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 flex flex-col items-center justify-center gap-3">
      <div className="w-8 h-8 border-3 border-light-primary/20 border-t-light-primary rounded-full animate-spin" />
      <p className="text-body-md text-light-on-surface-variant">{message}</p>
    </div>
  );
}
