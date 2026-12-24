import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Eye, FileText, Download, Search, CheckCircle2, AlertCircle, LayoutGrid, List } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToExcel } from '@/services/exportService';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSchedule, ReviewSubmission, ReviewUploadRequirement, Team } from '@/types/database';

interface VerifiedUploadsViewProps {
  teams: Team[];
  title: string;
  subtitle: string;
}

export function VerifiedUploadsView({ teams, title, subtitle }: VerifiedUploadsViewProps) {
  const toast = useToast();
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [requirements, setRequirements] = useState<ReviewUploadRequirement[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [supMap, setSupMap] = useState<Record<string, string>>({});
  const [revMap, setRevMap] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'missing'>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    const tIds = teams.map((t) => t.id);
    if (tIds.length === 0) {
      setSubmissions([]);
      setLoading(false);
      return;
    }
    const [subRes, reqRes, schRes, sRes, rRes] = await Promise.all([
      supabase
        .from('review_submissions')
        .select('*')
        .in('team_id', tIds)
        .eq('stage', stage)
        .eq('status', 'approved'),
      supabase.from('review_upload_requirements').select('*, template:templates(*)').eq('stage', stage).order('created_at'),
      supabase.from('review_schedules').select('*').eq('stage', stage).eq('is_published', true),
      supabase.from('supervisor_allocations').select('team_id, faculty:faculty(profile:profiles(full_name))').in('team_id', tIds),
      supabase
        .from('reviewer_allocations')
        .select('team_id, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(full_name)')
        .in('team_id', tIds)
        .eq('reviewer_type', 'internal'),
    ]);

    const spMap: Record<string, string> = {};
    ((sRes.data || []) as unknown as Array<{ team_id: string; faculty?: { profile?: { full_name?: string } } }>).forEach((r) => {
      if (r.faculty?.profile?.full_name) spMap[r.team_id] = r.faculty.profile.full_name;
    });
    const rvMap: Record<string, string> = {};
    ((rRes.data || []) as unknown as Array<{ team_id: string; reviewer_profile?: { full_name?: string } }>).forEach((r) => {
      if (r.reviewer_profile?.full_name) rvMap[r.team_id] = r.reviewer_profile.full_name;
    });

    setSupMap(spMap);
    setRevMap(rvMap);
    setSubmissions((subRes.data || []) as ReviewSubmission[]);
    setRequirements((reqRes.data || []) as ReviewUploadRequirement[]);
    setSchedules((schRes.data || []) as ReviewSchedule[]);
    setLoading(false);
  }, [teams, stage]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_submissions', 'review_upload_requirements', 'teams'], load);

  const openPreview = async (sub: ReviewSubmission, teamCode: string) => {
    try {
      const url = await getSignedFileUrl('review-submissions', sub.file_path);
      setPreviewTitle(`${teamCode} — Stage ${sub.stage} (${sub.file_name})`);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (e) {
      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to open PDF.');
    }
  };

  const slots = useMemo(() => {
    if (requirements.length > 0) return requirements;
    return [
      {
        id: '__default__',
        stage,
        title: 'Review PDF',
        is_required: true,
        created_at: '',
      } as ReviewUploadRequirement,
    ];
  }, [requirements, stage]);

  const findSubForSlot = (teamId: string, reqId: string) => {
    if (reqId === '__default__') {
      return submissions.find((s) => s.team_id === teamId && !s.requirement_id) || submissions.find((s) => s.team_id === teamId) || null;
    }
    return submissions.find((s) => s.team_id === teamId && s.requirement_id === reqId) || null;
  };

  const groupedSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filteredTeams = [...teams]
      .filter((t) => {
        if (q) {
          const hit =
            t.team_code.toLowerCase().includes(q) ||
            t.team_name.toLowerCase().includes(q) ||
            (supMap[t.id] || '').toLowerCase().includes(q) ||
            (revMap[t.id] || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (statusFilter !== 'all') {
          const hasAll = slots.every((sl) => Boolean(findSubForSlot(t.id, sl.id)));
          if (statusFilter === 'verified' && !hasAll) return false;
          if (statusFilter === 'missing' && hasAll) return false;
        }
        return true;
      })
      .sort((a, b) => a.team_code.localeCompare(b.team_code));

    const map = new Map<string, Team[]>();
    filteredTeams.forEach((t) => {
      const key = `${t.department || 'IT'} ${t.section || 'A'}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [teams, search, statusFilter, slots, submissions, supMap, revMap]);

  if (loading) return <LoadingState message="Loading Coordinator-verified uploads..." />;

  const stageSch = schedules[0] || null;
  const stageLabel = stage === 0 ? '0th Review' : stage === 1 ? '1st Review' : stage === 2 ? '2nd Review' : '3rd Review';
  const totalSlots = teams.length * slots.length;
  const verifiedSlots = teams.reduce(
    (acc, t) => acc + slots.filter((sl) => Boolean(findSubForSlot(t.id, sl.id))).length,
    0
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">{title}</h1>
          <p className="text-body-md text-[#6B6370]">{subtitle}</p>
        </div>
        <button
          type="button"
          disabled={teams.length === 0}
          onClick={() => {
            const headers = ['Section', 'Team', 'Supervisor', 'Reviewer', ...slots.map((s) => s.title)];
            const rows = groupedSections.flatMap(([sec, secTeams]) =>
              secTeams.map((t) => [
                sec,
                t.team_code,
                supMap[t.id] || 'Unassigned',
                revMap[t.id] || 'Unassigned',
                ...slots.map((sl) => findSubForSlot(t.id, sl.id)?.file_name || 'Missing'),
              ])
            );
            exportToExcel(`verified_uploads_stage_${stage}`, `${stageLabel} Verified Uploads`, headers, rows);
          }}
          className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 self-start disabled:opacity-45"
        >
          <Download className="w-3.5 h-3.5" /> Export Excel
        </button>
      </div>

      {/* Stage Pill Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([
            [0, '0th Review'],
            [1, '1st Review'],
            [2, '2nd Review'],
            [3, '3rd Review'],
          ] as const).map(([st, lbl]) => (
            <button
              key={st}
              type="button"
              onClick={() => setStage(st)}
              className={`px-4 py-2 rounded-full text-label-md font-semibold transition-colors ${
                stage === st
                  ? 'bg-[#681B91] text-white shadow-sm'
                  : 'bg-white border border-[#E5E0EB] text-[#3B0764] hover:border-[#681B91]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        {stageSch?.scheduled_date && (
          <span className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
            Scheduled: {format(new Date(stageSch.scheduled_date), 'dd MMM yyyy')}
          </span>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-label-sm text-[#6B6370]">Assigned Teams</p>
            <p className="font-headline text-headline-sm font-bold text-[#3B0764] mt-0.5">{teams.length}</p>
          </div>
          <span className="w-9 h-9 rounded-xl bg-[#EFE2FA] text-[#681B91] flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-[#BBF7D0] rounded-2xl p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-label-sm text-[#15803D] font-semibold">Coordinator Verified</p>
            <p className="font-headline text-headline-sm font-bold text-[#15803D] mt-0.5">{verifiedSlots}</p>
          </div>
          <span className="w-9 h-9 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-[#FDE68A] rounded-2xl p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-label-sm text-[#B45309] font-semibold">Missing / Awaiting Verify</p>
            <p className="font-headline text-headline-sm font-bold text-[#B45309] mt-0.5">
              {Math.max(0, totalSlots - verifiedSlots)}
            </p>
          </div>
          <span className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
            <AlertCircle className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Filter & View Bar */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team code, name, supervisor, or reviewer..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-sm text-[#3B0764] focus:outline-none focus:border-[#681B91]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'verified' | 'missing')}
          className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
        >
          <option value="all">All Statuses</option>
          <option value="verified">All Verified</option>
          <option value="missing">Missing Uploads</option>
        </select>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
              viewMode === 'cards' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
              viewMode === 'table' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            <List className="w-3.5 h-3.5" /> Table
          </button>
        </div>
      </div>

      {groupedSections.length === 0 ? (
        <EmptyState icon={FileText} title="No Teams Found" description="No assigned teams match the selected filters." />
      ) : (
        <div className="flex flex-col gap-6">
          {groupedSections.map(([sectionLabel, secTeams]) => (
            <div key={sectionLabel} className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-headline text-title-sm text-[#3B0764] font-bold tracking-wide">{sectionLabel}</h2>
                <span className="text-label-sm text-[#6B6370]">{secTeams.length} team(s)</span>
              </div>

              {viewMode === 'cards' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {secTeams.map((t) => {
                    const verifiedCount = slots.filter((sl) => Boolean(findSubForSlot(t.id, sl.id))).length;
                    return (
                      <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-mono-sm font-bold text-[#681B91] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                                {t.team_code}
                              </span>
                              <span className="text-label-lg font-bold text-[#3B0764]">{t.team_name}</span>
                            </div>
                            <p className="text-body-sm text-[#6B6370] mt-1">
                              Supervisor: <span className="text-[#3B0764] font-medium">{supMap[t.id] || 'Unassigned'}</span> &bull; Reviewer:{' '}
                              <span className="text-[#3B0764] font-medium">{revMap[t.id] || 'Unassigned'}</span>
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                              verifiedCount === slots.length ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {verifiedCount}/{slots.length} Verified
                          </span>
                        </div>

                        <div className="flex flex-col gap-2 pt-2 border-t border-[#EFEAF4]">
                          {slots.map((sl) => {
                            const sub = findSubForSlot(t.id, sl.id);
                            return (
                              <div
                                key={sl.id}
                                className="p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-label-md font-bold text-[#3B0764]">{sl.title}</p>
                                  <p className="text-[11px] text-[#6B6370] truncate">
                                    {sub ? sub.file_name : 'Missing or awaiting Coordinator verification'}
                                  </p>
                                </div>
                                {sub ? (
                                  <button
                                    type="button"
                                    onClick={() => openPreview(sub, t.team_code)}
                                    className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 shrink-0"
                                  >
                                    <Eye className="w-3.5 h-3.5" /> Preview
                                  </button>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11px] font-bold shrink-0">
                                    Missing
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                        <th className="px-4 py-3">Team</th>
                        <th className="px-4 py-3">Supervisor</th>
                        <th className="px-4 py-3">Reviewer</th>
                        {slots.map((sl) => (
                          <th key={sl.id} className="px-4 py-3">{sl.title}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
                      {secTeams.map((t) => (
                        <tr key={t.id} className="hover:bg-[#FAF5FF]/40">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-[#681B91] block">{t.team_code}</span>
                            <span className="text-[11px] text-[#6B6370]">{t.team_name}</span>
                          </td>
                          <td className="px-4 py-3 text-[#3B0764] whitespace-nowrap">{supMap[t.id] || 'Unassigned'}</td>
                          <td className="px-4 py-3 text-[#3B0764] whitespace-nowrap">{revMap[t.id] || 'Unassigned'}</td>
                          {slots.map((sl) => {
                            const sub = findSubForSlot(t.id, sl.id);
                            return (
                              <td key={sl.id} className="px-4 py-3">
                                {sub ? (
                                  <button
                                    type="button"
                                    onClick={() => openPreview(sub, t.team_code)}
                                    className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-[#681B91] hover:text-white inline-flex items-center gap-1"
                                  >
                                    <Eye className="w-3.5 h-3.5" /> Preview
                                  </button>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11px] font-bold">
                                    Missing
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} />
    </div>
  );
}
