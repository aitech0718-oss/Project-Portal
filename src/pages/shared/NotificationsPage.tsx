import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import type { NotificationItem, PortalRole } from '@/types/database';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';

function getNotificationRoute(category: NotificationItem['category'], role: PortalRole | null): string {
  const r = role || 'student';
  if (r === 'student') {
    if (category === 'review' || category === 'submission') return '/student/reviews';
    if (category === 'instruction') return '/student/instructions';
    if (category === 'allocation') return '/student/team-details';
    return '/student/dashboard';
  }
  if (r === 'supervisor') {
    if (category === 'review') return '/supervisor/reviews';
    if (category === 'submission') return '/supervisor/submissions';
    if (category === 'instruction') return '/supervisor/instructions';
    if (category === 'allocation') return '/supervisor/my-teams';
    return '/supervisor/dashboard';
  }
  if (r === 'reviewer') {
    if (category === 'review') return '/reviewer/schedule';
    if (category === 'submission') return '/reviewer/submissions';
    if (category === 'allocation') return '/reviewer/allotted-teams';
    return '/reviewer/dashboard';
  }
  // coordinator
  if (category === 'review') return '/coordinator/review-scheduling';
  if (category === 'submission') return '/coordinator/submissions';
  if (category === 'allocation') return '/coordinator/teams';
  return '/coordinator/dashboard';
}

export function NotificationsPage() {
  const { user, activeRole } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [{ data: notifs }, { data: reads }] = await Promise.all([
      supabase.from('notifications').select('*').order('created_at', { ascending: false }),
      supabase.from('notification_reads').select('notification_id').eq('user_id', user.id),
    ]);
    const readSet = new Set(((reads || []) as Array<{ notification_id: string }>).map((r) => r.notification_id));
    setItems(((notifs || []) as NotificationItem[]).map((n) => ({ ...n, is_read: readSet.has(n.id) })));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    if (!user) return;
    const { error } = await supabase
      .from('notification_reads')
      .upsert({ notification_id: id, user_id: user.id }, { onConflict: 'notification_id,user_id' });
    if (error) toast.error('Could not update notification', error.message);
    else load();
  };

  const markAllRead = async () => {
    if (!user) return;
    const unread = items.filter((n) => !n.is_read);
    if (!unread.length) return;
    const { error } = await supabase.from('notification_reads').upsert(
      unread.map((n) => ({ notification_id: n.id, user_id: user.id })),
      { onConflict: 'notification_id,user_id' }
    );
    if (error) toast.error('Failed to mark all read', error.message);
    else {
      toast.success('All notifications marked as read');
      load();
    }
  };

  const openNotification = async (item: NotificationItem) => {
    if (user && !item.is_read) {
      await supabase
        .from('notification_reads')
        .upsert({ notification_id: item.id, user_id: user.id }, { onConflict: 'notification_id,user_id' });
    }
    navigate(getNotificationRoute(item.category, activeRole));
  };

  const visible = filter === 'unread' ? items.filter((i) => !i.is_read) : items;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Notifications</h1>
          <p className="text-body-md text-light-on-surface-variant">
            Review reminders, submission updates, and institutional announcements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}
            className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-label-md text-light-on-surface hover:bg-light-surface-container"
          >
            {filter === 'all' ? 'Show Unread Only' : 'Show All'}
          </button>
          <button
            type="button"
            onClick={markAllRead}
            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No Notifications"
          description={filter === 'unread' ? 'You have read all your notifications.' : 'No notifications have been issued yet.'}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((item) => (
            <div
              key={item.id}
              onClick={() => openNotification(item)}
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors hover:border-light-primary ${
                item.is_read
                  ? 'bg-white border-[#E5E0EB]'
                  : 'bg-[#FAF6FD] border-light-primary/40'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={item.category} />
                  {!item.is_read && <span className="w-2 h-2 rounded-full bg-light-primary" />}
                  <span className="text-label-md text-[#6B6370]">
                    {format(new Date(item.created_at), 'dd MMM yyyy, hh:mm a')}
                  </span>
                </div>
                <h3 className="font-headline text-title-md text-[#3B0764] mt-1.5">{item.title}</h3>
                <p className="text-body-md text-[#6B6370] mt-1">{item.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {!item.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(item.id)}
                    className="px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-label-sm text-[#3B0764] hover:bg-[#F3EFF6]"
                  >
                    Mark Read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNotification(item)}
                  className="px-3.5 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1"
                >
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
