import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Eye, Download, FileText, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { getSignedFileUrl } from '@/services/storageService';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Project, ReviewSubmission, Team } from '@/types/database';

interface VerifiedUploadsViewProps {
  teams: Team[];
  title: string;
  subtitle: string;
}

export function VerifiedUploadsView({ teams, title, subtitle }: VerifiedUploadsViewProps) {
  const toast = useToast();
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [projectMap, setProjectMap] = useState<Record<string, Project>>({});
  const [supMap, setSupMap] = useState<Record<string, string>>({});
  const [revMap, setRevMap] = useState<Record<string, string>>({});
  const [stageFilter, setStageFilter] = useState<string>('all');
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
    const [subRes, allocRes, sRes, rRes] = await Promise.all([
      supabase
        .from('review_submissions')
        .select('*')
        .in('team_id', tIds)
        .eq('status', 'approved')
        .order('stage'),
      supabase.from('project_allocations').select('team_id, project:projects(*)').in('team_id', tIds),
      supabase.from('supervisor_allocations').select('team_id, faculty:faculty(profile:profiles(full_name))').in('team_id', tIds),
      supabase
        .from('reviewer_allocations')
        .select('team_id, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(full_name)')
        .in('team_id', tIds)
        .eq('reviewer_type', 'internal'),
    ]);

    const pMap: Record<string, Project> = {};
    ((allocRes.data || []) as unknown as Array<{ team_id: string; project?: Project }>).forEach((a) => {
      if (a.project) pMap[a.team_id] = a.project;
    });
    const spMap: Record<string, string> = {};
    ((sRes.data || []) as unknown as Array<{ team_id: string; faculty?: { profile?: { full_name?: string } } }>).forEach((r) => {
      if (r.faculty?.profile?.full_name) spMap[r.team_id] = r.faculty.profile.full_name;
    });
    const rvMap: Record<string, string> = {};
    ((rRes.data || []) as unknown as Array<{ team_id: string; reviewer_profile?: { full_name?: string } }>).forEach((r) => {
      if (r.reviewer_profile?.full_name) rvMap[r.team_id] = r.reviewer_profile.full_name;
    });

    setProjectMap(pMap);
    setSupMap(spMap);
    setRevMap(rvMap);
    setSubmissions((subRes.data || []) as ReviewSubmission[]);
    setLoading(false);
  }, [teams]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_submissions', 'teams', 'project_allocations'], load);

  const groupedSections = useMemo(() => {
    const sortedTeams = [...teams].sort((a, b) => a.team_code.localeCompare(b.team_code));
    const map = new Map<string, Team[]>();
    sortedTeams.forEach((t) => {
      const key = `${t.department || 'IT'} ${t.section || 'A'}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [teams]);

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

  if (loading) return <LoadingState message="Loading Coordinator-verified uploads..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">{title}</h1>
          <p className="text-body-md text-[#6B6370]">{subtitle}</p>
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-[#D9D2E3] bg-white text-body-md text-[#3B0764] self-start"
        >
          <option value="all">All Review Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
      </div>

      {teams.length === 0 ? (
        <EmptyState icon={FileText} title="No Assigned Teams" description="No teams are assigned to you yet." />
      ) : (
        <div className="flex flex-col gap-6">
          {groupedSections.map(([sectionLabel, secTeams]) => (
            <div key={sectionLabel} className="flex flex-col gap-3">
              <h2 className="font-headline text-title-sm text-[#3B0764] font-bold tracking-wide px-1">
                {sectionLabel}
              </h2>
              <div className="flex flex-col gap-3">
                {secTeams.map((t) => {
                  const proj = projectMap[t.id];
                  const teamSubs = submissions.filter(
                    (s) => s.team_id === t.id && (stageFilter === 'all' || String(s.stage) === stageFilter)
                  );
                  return (
                    <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <p className="text-label-lg text-[#3B0764]">
                            <span className="font-mono font-bold text-[#681B91]">{t.team_code}</span>
                            {' — '}
                            {proj ? `${proj.project_code} - ${proj.title}` : t.team_name}
                          </p>
                          <p className="text-body-sm text-[#6B6370] mt-0.5">
                            Supervisor: {supMap[t.id] || 'Unassigned'} &bull; Reviewer: {revMap[t.id] || 'Unassigned'}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-label-sm font-bold shrink-0 self-start ${
                            teamSubs.length > 0 ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F3EFF6] text-[#6B6370]'
                          }`}
                        >
                          {teamSubs.length} verified upload{teamSubs.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {teamSubs.length === 0 ? (
                        <p className="text-body-sm text-[#B45309] font-medium">
                          Missing / No Coordinator-verified uploads yet
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {teamSubs.map((s) => (
                            <div
                              key={s.id}
                              className="p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                                  Stage {s.stage}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> Verified
                                </span>
                                <span className="text-label-md text-[#3B0764] font-semibold truncate">{s.file_name}</span>
                                <span className="text-[11px] text-[#6B6370]">
                                  v{s.version} &bull; {format(new Date(s.updated_at), 'dd MMM yyyy')}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openPreview(s, t.team_code)}
                                  className="px-3 py-1 rounded-full border border-[#D9D2E3] bg-white text-label-sm text-[#681B91] font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3.5 h-3.5" /> Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const url = await getSignedFileUrl('review-submissions', s.file_path);
                                    window.open(url, '_blank');
                                  }}
                                  className="px-3 py-1 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1"
                                >
                                  <Download className="w-3.5 h-3.5" /> Download
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} />
    </div>
  );
}
