import React, { useEffect, useState } from 'react';
import { Calendar, MapPin, Link as LinkIcon } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Meeting } from '@/types/database';

export function MeetingsPage() {
  const { teamId, student } = useAuth();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    supabase
      .from('meetings')
      .select('*')
      .eq('team_id', teamId)
      .order('meeting_date', { ascending: false })
      .then(({ data }) => {
        setMeetings((data || []) as Meeting[]);
        setLoading(false);
      });
  }, [teamId]);

  if (loading) return <LoadingState message="Loading team meetings..." />;

  const upcoming = meetings.filter((m) => m.status === 'scheduled');
  const history = meetings.filter((m) => m.status !== 'scheduled');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Supervisor Monitoring Sessions</h1>
        <p className="text-body-md text-[#6B6370]">
          Progress monitoring sessions scheduled by your Supervisor (separate from the 4 main reviews), with progress comments and monitoring attendance.
        </p>
      </div>

      {meetings.length === 0 ? (
        <EmptyState icon={Calendar} title="No Meetings Scheduled" description="Supervisor and team meetings will appear here." />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h2 className="font-headline text-title-md text-light-on-surface">Upcoming Meetings ({upcoming.length})</h2>
            {upcoming.map((m) => (
              <div key={m.id} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-headline text-title-md text-light-on-surface">{m.title}</h3>
                  <StatusBadge status={m.status} />
                </div>
                <p className="text-body-md text-light-on-surface-variant">{m.agenda || 'General progress review'}</p>
                <div className="flex flex-wrap items-center gap-4 text-label-md text-light-primary mt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4" />
                    {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}
                  </span>
                  {m.location_or_link && (
                    <span className="inline-flex items-center gap-1.5">
                      {m.location_or_link.startsWith('http') ? <LinkIcon className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                      {m.location_or_link}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {history.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="font-headline text-title-md text-light-on-surface">Meeting History ({history.length})</h2>
              {history.map((m) => {
                const myAtt = student?.id ? m.attendance_records?.[student.id] : undefined;
                return (
                  <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-label-lg text-[#3B0764] font-bold">{m.title}</p>
                      <div className="flex items-center gap-2">
                        {myAtt && <StatusBadge status={myAtt} label={`Monitoring: ${myAtt}`} />}
                        <StatusBadge status={m.status} />
                      </div>
                    </div>
                    <p className="text-body-md text-[#6B6370]">{m.notes || m.agenda}</p>
                    <p className="text-label-sm text-[#A16207] font-bold">{format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
