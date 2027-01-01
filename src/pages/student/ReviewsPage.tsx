import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar, UploadCloud, FileText, Eye, Lock, ArrowRight, CheckCircle2, Clock, Globe2, MapPin, Link as LinkIcon, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { isSubmissionActiveNow } from '@/lib/portalWindows';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { uploadBucketFile, getSignedFileUrl, validateFileForBucket } from '@/services/storageService';
import { useTeamReadiness, SubmissionLockBanner } from '@/components/SubmissionReadinessGate';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSchedule, ReviewSubmission, ReviewUploadRequirement, ReviewMarks, ReviewRemark, AcademicSettings, SdgSubmission, Meeting } from '@/types/database';

export function ReviewsPage() {
  const { teamId, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paramStage = searchParams.get('stage');
  const toast = useToast();
  const readiness = useTeamReadiness(teamId);

  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'reviews' | 'monitoring'>('reviews');
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [uploadReqs, setUploadReqs] = useState<ReviewUploadRequirement[]>([]);
  const [selectedReqId, setSelectedReqId] = useState<string>('');
  const [sdgSubmissions, setSdgSubmissions] = useState<SdgSubmission[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [remarks, setRemarks] = useState<ReviewRemark[]>([]);
  const [settings, setSettings] = useState<AcademicSettings | null>(null);

  const [activeScheduleId, setActiveScheduleId] = useState<string | null>(null);
  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null);
  const [meetingFile, setMeetingFile] = useState<File | null>(null);
  const [meetingFileError, setMeetingFileError] = useState<string | null>(null);
  const [uploadingMeetingDoc, setUploadingMeetingDoc] = useState(false);
  const [selectedSdgId, setSelectedSdgId] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [schRes, setRes, tcMap] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      teamId ? fetchTeamCoordinatorMap([teamId]) : Promise.resolve({} as Record<string, string>),
    ]);
    const teamCoordId = teamId ? tcMap[teamId] : null;
    // Deduplicate by stage (Coordinator-based Main Reviews)
    const validSch = ((schRes.data || []) as ReviewSchedule[]).filter(
      (s) => Boolean(s.scheduled_date) && s.is_published !== false && matchesTeamCoordinatorSchedule(s, teamCoordId)
    );
    const byStage = new Map<number, ReviewSchedule>();
    validSch.forEach((s) => {
      const existing = byStage.get(s.stage);
      if (!existing || s.review_type === 'general') {
        byStage.set(s.stage, s);
      }
    });
    const sortedSch = Array.from(byStage.values()).sort((a, b) => a.stage - b.stage);
    setSchedules(sortedSch);
    setSettings((setRes.data as AcademicSettings) || null);
    if (paramStage !== null) {
      const target = sortedSch.find((s) => String(s.stage) === paramStage);
      if (target) setActiveScheduleId(target.id);
    }

    if (teamId) {
      const [subRes, reqRes, mrkRes, remRes, sdgRes, mtgRes] = await Promise.all([
        supabase.from('review_submissions').select('*').eq('team_id', teamId),
        supabase.from('review_upload_requirements').select('*, template:templates(*)').order('created_at'),
        supabase.from('review_marks').select('*').eq('team_id', teamId),
        supabase.from('review_remarks').select('*, author:profiles(full_name)').eq('team_id', teamId),
        supabase.from('sdg_submissions').select('*').eq('team_id', teamId).order('created_at', { ascending: false }),
        supabase.from('meetings').select('*').eq('team_id', teamId).order('meeting_date', { ascending: false }),
      ]);
      setSubmissions((subRes.data || []) as ReviewSubmission[]);
      setUploadReqs((reqRes.data || []) as ReviewUploadRequirement[]);
      setMarks((mrkRes.data || []) as ReviewMarks[]);
      setRemarks((remRes.data || []) as ReviewRemark[]);
      setMeetings(((mtgRes.data || []) as Meeting[]).filter((m) => m.is_published !== false));
      const sdgs = (sdgRes.data || []) as SdgSubmission[];
      setSdgSubmissions(sdgs);
      if (sdgs.length > 0 && !selectedSdgId) setSelectedSdgId(sdgs[0].id);
    }
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(
    ['review_schedules', 'review_submissions', 'review_marks', 'review_remarks', 'sdg_submissions', 'meetings', 'academic_settings'],
    load
  );

  const submissionOpen = isSubmissionActiveNow(settings);
  const activeEvaluatorRolesFor = (): Array<'supervisor' | 'internal_reviewer'> =>
    ['supervisor', 'internal_reviewer'];

  const handleFileChange = (f: File | null) => {
    setFileError(null);
    if (f) {
      const err = validateFileForBucket(f, 'review-submissions');
      if (err) {
        setFileError(err);
        setFile(null);
        return;
      }
    }
    setFile(f);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentSch = schedules.find((s) => s.id === activeScheduleId);
    if (!currentSch || !teamId || !user) return;
    const stageToSave = currentSch.stage;
    const trackToSave = 'general';
    if (!readiness.ready) {
      toast.error('Locked', 'Team must be finalized with Supervisor & Reviewer allocated before uploading.');
      return;
    }
    if (!submissionOpen) {
      toast.error('Submissions Closed', 'The Coordinator has currently closed review submissions.');
      return;
    }
    if (!file) {
      setFileError('Please select a PDF file.');
      return;
    }

    const stageReqs = uploadReqs.filter((r) => r.stage === stageToSave);
    const reqIdToSave = stageReqs.length > 0 ? (selectedReqId || stageReqs[0].id) : null;
    const existing = reqIdToSave
      ? submissions.find((s) => s.stage === stageToSave && s.requirement_id === reqIdToSave)
      : submissions.find((s) => s.stage === stageToSave && !s.requirement_id);
    setUploading(true);
    try {
      const uploaded = await uploadBucketFile('review-submissions', `${teamId}/${trackToSave}`, file);
      const nextVersion = existing ? existing.version + 1 : 1;

      const payload = {
        team_id: teamId,
        stage: stageToSave,
        requirement_id: reqIdToSave,
        review_type: trackToSave,
        file_name: uploaded.fileName,
        file_path: uploaded.path,
        file_size_bytes: uploaded.size,
        mime_type: uploaded.mimeType,
        version: nextVersion,
        status: 'submitted' as const,
        sdg_submission_id: selectedSdgId || sdgSubmissions[0]?.id || null,
        uploaded_by: user.id,
      };
      const { error } = existing
        ? await supabase.from('review_submissions').update(payload).eq('id', existing.id)
        : await supabase.from('review_submissions').insert(payload);
      if (error) throw error;

      toast.success('Slot File Uploaded', `${reqIdToSave ? (stageReqs.find((r) => r.id === reqIdToSave)?.title || 'Slot') : `Stage ${stageToSave}`} saved (v${nextVersion}).`);
      setFile(null);
      // Auto-advance to the next missing slot if any, keeping the modal open
      if (stageReqs.length > 0) {
        const nextMissing = stageReqs.find(
          (r) => r.id !== reqIdToSave && !submissions.some((s) => s.stage === stageToSave && s.requirement_id === r.id)
        );
        if (nextMissing) setSelectedReqId(nextMissing.id);
      }
      load();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Could not upload PDF.';
      toast.error('Upload Failed', msg);
    } finally {
      setUploading(false);
    }
  };

  const [submittingOverall, setSubmittingOverall] = useState(false);

  const handleOverallSubmit = async () => {
    const currentSch = schedules.find((s) => s.id === activeScheduleId);
    if (!currentSch || !teamId || !user) return;
    const stageToSubmit = currentSch.stage;
    const stageReqs = uploadReqs.filter((r) => r.stage === stageToSubmit);
    const requiredReqs = stageReqs.filter((r) => r.is_required);
    const checkReqs = requiredReqs.length > 0 ? requiredReqs : stageReqs;
    const missing = checkReqs.filter(
      (r) => !submissions.some((s) => s.stage === stageToSubmit && s.requirement_id === r.id)
    );
    if (missing.length > 0) {
      toast.error('Missing Required Slots', `Please upload: ${missing.map((m) => m.title).join(', ')}`);
      return;
    }

    setSubmittingOverall(true);
    const stageSubs = submissions.filter(
      (s) => s.stage === stageToSubmit && ['submitted', 'revision_requested'].includes(s.status)
    );
    if (stageSubs.length > 0) {
      const { error } = await supabase
        .from('review_submissions')
        .update({ status: 'under_review', updated_at: new Date().toISOString() })
        .in('id', stageSubs.map((s) => s.id));
      if (error) {
        setSubmittingOverall(false);
        toast.error('Overall Submit Failed', error.message);
        return;
      }
    }
    setSubmittingOverall(false);
    toast.success('Review Submitted', `All Stage ${stageToSubmit} files submitted for Coordinator verification.`);
    setActiveScheduleId(null);
    load();
  };

  const handleAttachSdg = async () => {
    if (!activeSub || !selectedSdgId) return;
    const { error } = await supabase
      .from('review_submissions')
      .update({ sdg_submission_id: selectedSdgId })
      .eq('id', activeSub.id);
    if (error) toast.error('Attach Failed', error.message);
    else {
      toast.success('SDG Attached', 'Your SDG submission is now attached to this review.');
      load();
    }
  };

  const openPreview = async (sub: ReviewSubmission) => {
    try {
      const url = await getSignedFileUrl('review-submissions', sub.file_path);
      setPreviewTitle(`Stage ${sub.stage} — ${sub.file_name}`);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (err) {
      toast.error('Preview Unavailable', err instanceof Error ? err.message : 'Unable to load PDF.');
    }
  };

  const handleMeetingFileChange = (f: File | null) => {
    setMeetingFileError(null);
    if (f) {
      const err = validateFileForBucket(f, 'review-submissions');
      if (err) {
        setMeetingFileError(err);
        setMeetingFile(null);
        return;
      }
    }
    setMeetingFile(f);
  };

  const handleUploadMeetingDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting || !teamId || !user || !meetingFile) return;
    setUploadingMeetingDoc(true);
    try {
      const uploaded = await uploadBucketFile('review-submissions', `${teamId}/monitoring/${activeMeeting.id}`, meetingFile);
      const { error } = await supabase
        .from('meetings')
        .update({
          document_name: uploaded.fileName,
          document_path: uploaded.path,
          uploaded_by: user.id,
          uploaded_at: new Date().toISOString(),
        })
        .eq('id', activeMeeting.id);
      if (error) throw error;
      toast.success('Document Uploaded', `Uploaded ${uploaded.fileName} for ${activeMeeting.title}.`);
      setMeetingFile(null);
      setActiveMeeting(null);
      load();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Could not upload document.';
      toast.error('Upload Failed', msg);
    } finally {
      setUploadingMeetingDoc(false);
    }
  };

  const openMeetingDocPreview = async (m: Meeting) => {
    if (!m.document_path) return;
    try {
      const url = await getSignedFileUrl('review-submissions', m.document_path);
      setPreviewTitle(`${m.title} — ${m.document_name || 'Document'}`);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (err) {
      toast.error('Preview Unavailable', err instanceof Error ? err.message : 'Unable to load PDF.');
    }
  };

  if (loading) return <LoadingState message="Loading review stages..." />;

  const activeSch = activeScheduleId ? schedules.find((s) => s.id === activeScheduleId) || null : null;
  const activeEvaluatorRoles = activeEvaluatorRolesFor();
  const activeStage = activeSch ? activeSch.stage : null;
  const activeStageReqs = activeStage !== null ? uploadReqs.filter((r) => r.stage === activeStage) : [];
  const effectiveReqId = activeStageReqs.length > 0 ? (activeStageReqs.some((r) => r.id === selectedReqId) ? selectedReqId : activeStageReqs[0].id) : null;
  const activeSub =
    activeStage !== null
      ? (effectiveReqId
          ? submissions.find((s) => s.stage === activeStage && s.requirement_id === effectiveReqId)
          : submissions.find((s) => s.stage === activeStage && !s.requirement_id) || submissions.find((s) => s.stage === activeStage)) || null
      : null;
  const activeMarks = activeStage !== null ? marks.filter((m) => m.stage === activeStage && m.is_submitted) : [];
  const activeRemarks = activeStage !== null ? remarks.filter((r) => r.stage === activeStage) : [];
  const marksCompletedForUpload =
    activeEvaluatorRoles.length > 0 &&
    activeEvaluatorRoles.every((roleKey) => activeMarks.some((m) => m.evaluator_role === roleKey));
  const canReplace =
    marksCompletedForUpload && (!activeSub || ['submitted', 'revision_requested'].includes(activeSub.status));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Project Reviews &amp; Monitoring Sessions</h1>
          <p className="text-body-md text-[#6B6370]">
            Switch between official Coordinator Review Stages and Supervisor Monitoring Sessions.
          </p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setViewTab('reviews')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'reviews' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Main Reviews ({schedules.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('monitoring')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Monitoring Sessions ({meetings.length})
          </button>
        </div>
      </div>

      <SubmissionLockBanner readiness={readiness} actionLabel="Review PDF Upload" />

      {viewTab === 'monitoring' ? (
        meetings.length === 0 ? (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-8 text-center">
            <p className="font-headline text-title-md text-[#3B0764]">No Monitoring Sessions Scheduled Yet</p>
            <p className="text-body-md text-[#6B6370] mt-1">
              Progress monitoring sessions scheduled by your Supervisor will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {meetings.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setActiveMeeting(m);
                  setMeetingFile(null);
                  setMeetingFileError(null);
                }}
                className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-xl p-5 shadow-card flex flex-col gap-3 transition-all"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div>
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      Monitoring Session
                    </span>
                    <h3 className="font-headline text-title-md text-[#3B0764] mt-2">{m.title}</h3>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
                {m.agenda && <p className="text-body-md text-[#6B6370]">{m.agenda}</p>}
                <div className="flex flex-wrap items-center gap-4 text-body-md text-[#6B6370]">
                  <span className="inline-flex items-center gap-1.5 text-[#A16207] font-bold">
                    <Calendar className="w-4 h-4 text-light-primary" />
                    {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}
                  </span>
                  {m.location_or_link && (
                    <span className="inline-flex items-center gap-1.5">
                      {m.location_or_link.startsWith('http') ? <LinkIcon className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                      {m.location_or_link}
                    </span>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-[#F9F6FB] border border-light-outline-variant/60 flex items-center justify-between gap-2 w-full">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-light-primary shrink-0" />
                    <span className="text-body-md text-[#3B0764] truncate">
                      {m.document_name ? m.document_name : 'No document uploaded'}
                    </span>
                  </div>
                  <StatusBadge status={m.document_name ? 'submitted' : 'pending'} label={m.document_name ? 'Uploaded' : 'Upload Needed'} />
                </div>
                {m.notes && (
                  <div className="p-2.5 rounded-lg bg-[#FAF5FF] border border-[#E9D5FF] text-body-sm text-[#4C1D95] flex items-start gap-2 w-full">
                    <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>{m.notes}</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        )
      ) : schedules.length === 0 ? (
        <div className="bg-light-surface border border-light-outline-variant rounded-xl p-8 text-center">
          <p className="font-headline text-title-md text-[#3B0764]">No Review Schedules Published Yet</p>
          <p className="text-body-md text-[#6B6370] mt-1">
            Review cards will appear here once your Supervisor, Reviewer, or Coordinator schedules a review with a confirmed date.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((sch) => {
            const stage = sch.stage;
            const sub = submissions.find((s) => s.stage === stage);
            const stageMarks = marks.filter((m) => m.stage === stage && m.is_submitted);
            const stageRemarks = remarks.filter((r) => r.stage === stage);
            const stageLabel = stage === 0 ? '0th Review' : stage === 1 ? '1st Review' : stage === 2 ? '2nd Review' : '3rd Review';
            const requiredRoles = activeEvaluatorRolesFor();
            const allEvaluated = requiredRoles.every((r) => stageMarks.some((m) => m.evaluator_role === r));
            const cardStatus =
              sch.status === 'cancelled'
                ? 'cancelled'
                : allEvaluated
                ? 'completed'
                : sub
                ? 'under_review'
                : sch.status === 'ongoing'
                ? 'ongoing'
                : 'scheduled';

            return (
              <button
                key={sch.id}
                type="button"
                onClick={() => {
                  setActiveScheduleId(sch.id);
                  setSelectedSdgId(sub?.sdg_submission_id || sdgSubmissions[0]?.id || '');
                  setFile(null);
                  setFileError(null);
                }}
                className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-xl p-5 shadow-card flex flex-col gap-4 transition-all"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div>
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      {stageLabel}
                    </span>
                    <h3 className="font-headline text-title-md text-[#3B0764] mt-2">{sch.title}</h3>
                  </div>
                  <StatusBadge
                    status={cardStatus}
                    label={
                      cardStatus === 'completed'
                        ? 'Completed'
                        : cardStatus === 'under_review'
                        ? 'Submitted'
                        : cardStatus === 'ongoing'
                        ? 'Ongoing'
                        : cardStatus === 'cancelled'
                        ? 'Cancelled'
                        : 'Pending'
                    }
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 text-body-md text-[#6B6370]">
                  <span className="inline-flex items-center gap-1.5 text-[#A16207] font-bold">
                    <Calendar className="w-4 h-4 text-light-primary" />
                    {format(new Date(sch.scheduled_date), 'dd MMM yyyy')}
                  </span>
                  {sch.venue && <span>{sch.venue}</span>}
                </div>

                <div className="p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex flex-col gap-2 w-full">
                  {(() => {
                    const stageReqs = uploadReqs.filter((r) => r.stage === stage);
                    if (stageReqs.length === 0) {
                      return (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-[#681B91] shrink-0" />
                            <span className="text-body-sm font-medium text-[#3B0764] truncate">
                              {sub ? `${sub.file_name} (v${sub.version})` : 'Review PDF'}
                            </span>
                          </div>
                          <StatusBadge status={sub ? sub.status : 'pending'} label={sub ? sub.status : 'Missing'} />
                        </div>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {stageReqs.map((req) => {
                          const s = submissions.find((x) => x.stage === stage && x.requirement_id === req.id);
                          return (
                            <span
                              key={req.id}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                s?.status === 'approved'
                                  ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]'
                                  : s
                                    ? 'bg-[#EFE2FA] border-[#D8B4FE] text-[#5B1682]'
                                    : 'bg-white border-[#E5E0EB] text-[#B45309]'
                              }`}
                            >
                              {req.title}: {s ? (s.status === 'approved' ? 'Verified' : 'Uploaded') : 'Missing'}
                            </span>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {activeEvaluatorRolesFor().map((role) => {
                    const m = stageMarks.find((x) => x.evaluator_role === role);
                    const label = role === 'supervisor' ? 'Supervisor' : 'Reviewer';
                    const ts = m?.updated_at;
                    return (
                      <div
                        key={role}
                        className={`p-2.5 rounded-xl border flex flex-col justify-between gap-1 ${
                          m ? 'bg-[#F0FDF4] border-[#BBF7D0]' : 'bg-[#F9F6FB] border-light-outline-variant'
                        }`}
                      >
                        <p className="text-label-sm text-[#6B6370]">{label}</p>
                        {m?.is_published ? (
                          <p className="font-mono text-mono-sm font-bold text-[#681B91]">
                            {m.total_marks} / {m.max_marks}
                          </p>
                        ) : m ? (
                          <p className="text-label-sm font-bold text-[#15803D] flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Verified{ts ? ` • ${format(new Date(ts), 'dd MMM')}` : ''}</span>
                          </p>
                        ) : (
                          <p className="text-label-sm font-bold text-[#A16207] flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>Pending</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between w-full pt-2 border-t border-light-outline-variant/60 text-label-md text-[#5B1682]">
                  <span>{stageRemarks.length} remark(s)</span>
                  <span className="inline-flex items-center gap-1 font-bold">
                    Open Details &amp; Upload <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Clickable Review Detail + Upload Modal */}
      <Modal
        open={Boolean(activeSch)}
        onClose={() => setActiveScheduleId(null)}
        title={activeSch ? `Stage ${activeSch.stage} — ${activeSch.title}` : ''}
        subtitle={activeSch?.scheduled_date ? `Scheduled: ${format(new Date(activeSch.scheduled_date), 'dd MMM yyyy')} • ${activeSch.venue || 'TBA'}` : 'Not yet scheduled by panel'}
        size="lg"
      >
        {activeStage !== null && (
          <div className="flex flex-col gap-5">
            {activeSch?.description && (
              <p className="text-body-md text-[#6B6370] bg-[#F9F6FB] p-3.5 rounded-xl border border-light-outline-variant/60">
                {activeSch.description}
              </p>
            )}

            {/* Verification & Published Marks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeEvaluatorRoles.map((role) => {
                const m = activeMarks.find((x) => x.evaluator_role === role);
                const label =
                  role === 'supervisor'
                    ? 'Supervisor'
                    : role === 'internal_reviewer'
                      ? 'Internal Reviewer'
                      : 'External Reviewer';
                const ts = m?.updated_at;
                return (
                  <div
                    key={role}
                    className={`p-3.5 rounded-xl border flex flex-col gap-1.5 ${
                      m ? 'bg-[#F0FDF4] border-[#BBF7D0]' : 'bg-[#F9F6FB] border-light-outline-variant'
                    }`}
                  >
                    <p className="text-label-sm text-[#6B6370]">{label}</p>
                    {m?.is_published ? (
                      <p className="font-headline text-title-md text-[#681B91]">
                        {m.total_marks} / {m.max_marks}
                      </p>
                    ) : (
                      <p className={`text-label-md font-bold flex items-center gap-1.5 ${m ? 'text-[#15803D]' : 'text-[#A16207]'}`}>
                        {m ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Clock className="w-4 h-4 shrink-0" />}
                        {m ? 'Completed Verification' : 'Pending Verification'}
                      </p>
                    )}
                    {m && ts && (
                      <span className="font-mono text-label-sm text-[#15803D]">
                        {format(new Date(ts), 'dd MMM yyyy, hh:mm a')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Remarks */}
            {activeRemarks.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-label-lg text-[#3B0764]">Evaluator Remarks</h3>
                {activeRemarks.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-[#F9F6FB] border border-light-outline-variant/60 text-body-md">
                    <span className="font-bold text-[#5B1682] uppercase text-label-sm">{r.author_role.replace('_', ' ')}: </span>
                    <span className="text-[#3B0764]">{r.remark}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Attach SDG Submission (Uploaded separately first) */}
            <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-light-outline-variant flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-md text-[#3B0764] flex items-center gap-1.5 font-bold">
                  <Globe2 className="w-4 h-4 text-[#681B91]" />
                  Attached SDG Submission
                </span>
                {activeSub?.sdg_submission_id && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                    Attached
                  </span>
                )}
              </div>

              {sdgSubmissions.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-body-md text-[#854D0E] bg-[#FEF9C3] p-3 rounded-lg">
                  <span>Upload your SDG submission separately first, then attach it here.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScheduleId(null);
                      navigate('/student/sdg-submission');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold shrink-0"
                  >
                    Go to SDG Upload
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedSdgId}
                    onChange={(e) => setSelectedSdgId(e.target.value)}
                    disabled={!canReplace}
                    className="flex-1 px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md disabled:opacity-60"
                  >
                    {sdgSubmissions.map((s) => (
                      <option key={s.id} value={s.id}>
                        SDG {s.sdg_number} — {s.sdg_title} ({s.status})
                      </option>
                    ))}
                  </select>
                  {activeSub && canReplace && (
                    <button
                      type="button"
                      onClick={handleAttachSdg}
                      className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#681B91] hover:text-white shrink-0"
                    >
                      {activeSub.sdg_submission_id === selectedSdgId ? 'SDG Attached' : 'Attach SDG'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Required Upload Slots & Linked Templates */}
            {activeStageReqs.length > 0 && (
              <div className="p-4 rounded-2xl bg-[#FAF8FC] border border-[#E5E0EB] flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-label-sm font-bold text-[#3B0764] uppercase">Required Upload Slots</span>
                  <span className="text-[11px] text-[#6B6370]">Click a slot to upload or view</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeStageReqs.map((req) => {
                    const slotSub = submissions.find((s) => s.stage === activeStage && s.requirement_id === req.id);
                    const isSel = effectiveReqId === req.id;
                    return (
                      <div
                        key={req.id}
                        onClick={() => setSelectedReqId(req.id)}
                        className={`cursor-pointer p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2 ${
                          isSel
                            ? 'bg-white border-[#681B91] ring-2 ring-[#681B91]/15'
                            : 'bg-white border-[#E5E0EB] hover:border-[#681B91]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-label-md font-bold text-[#3B0764] truncate">
                              {req.title}{req.is_required ? ' (Required)' : ''}
                            </p>
                            <p className="text-[11px] text-[#6B6370] truncate mt-0.5">
                              {slotSub ? slotSub.file_name : 'Missing — click to upload'}
                            </p>
                          </div>
                          <StatusBadge
                            status={slotSub ? slotSub.status : 'pending'}
                            label={
                              slotSub
                                ? slotSub.status === 'approved'
                                  ? 'Verified'
                                  : slotSub.status === 'under_review'
                                    ? 'Submitted'
                                    : slotSub.status === 'revision_requested'
                                      ? 'Revision'
                                      : 'Uploaded'
                                : 'Missing'
                            }
                          />
                        </div>
                        {req.template?.file_path && (
                          <button
                            type="button"
                            onClick={async (ev) => {
                              ev.stopPropagation();
                              const url = await getSignedFileUrl('templates', req.template!.file_path);
                              setPreviewTitle(`Template — ${req.template!.title}`);
                              setPreviewUrl(url);
                              setPreviewOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#681B91] hover:underline self-start"
                          >
                            <Eye className="w-3.5 h-3.5" /> View Template: {req.template.title}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected Slot Heading + Uploaded File Card */}
            {(() => {
              const selReq = activeStageReqs.find((r) => r.id === effectiveReqId) || null;
              const slotLabel = selReq ? selReq.title : 'Review';
              return (
                <div className="flex flex-col gap-2.5">
                  <p className="text-label-md font-bold text-[#3B0764]">
                    Upload {slotLabel} PDF (Max 15 MB)
                  </p>
                  {activeSub && (
                    <div className="p-3.5 rounded-2xl bg-white border border-[#E5E0EB] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-label-md font-bold text-[#681B91] truncate">
                          {activeSub.file_name}
                        </p>
                        <p className="text-[11px] text-[#6B6370] mt-0.5">
                          {format(new Date(activeSub.updated_at), 'dd MMM yyyy, hh:mm a')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openPreview(activeSub)}
                        className="px-4 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-[#3B0764] text-label-sm font-bold hover:border-[#681B91] hover:text-[#681B91] inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" /> Preview
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Upload / Replace Form */}
            {!readiness.ready ? (
              <div className="p-3 rounded-xl bg-[#FEF9C3] text-[#854D0E] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Finalize your team and receive Supervisor &amp; Reviewer allocation to upload PDFs.</span>
              </div>
            ) : !submissionOpen ? (
              <div className="p-3 rounded-xl bg-[#FEF9C3] text-[#854D0E] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>PDF submissions are currently closed by the Coordinator.</span>
              </div>
            ) : !marksCompletedForUpload ? (
              <div className="p-3.5 rounded-xl bg-[#FEF9C3] border border-[#FDE047] text-[#854D0E] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  Document upload unlocks after both Supervisor and Reviewer complete marks entry for this review stage.
                </span>
              </div>
            ) : !canReplace ? (
              <div className="p-3.5 rounded-xl bg-[#DCFCE7] text-[#15803D] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  This submission is {activeSub?.status.replace('_', ' ')} and locked.
                </span>
              </div>
            ) : (
              <form onSubmit={handleUpload} className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant">
                <FileUploadField
                  label={activeSub ? 'Replace Review PDF' : 'Upload Review PDF (Max 15 MB)'}
                  accept="application/pdf,.pdf"
                  maxSizeMb={15}
                  selectedFile={file}
                  onFileSelect={handleFileChange}
                  error={fileError}
                />
                <button
                  type="submit"
                  disabled={uploading || !file}
                  className="w-full py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploading ? 'Uploading Slot...' : activeSub ? 'Replace Slot PDF' : 'Upload Slot PDF'}</span>
                </button>
              </form>
            )}

            {/* Overall Submit Bar after all slots are uploaded */}
            {activeStageReqs.length > 0 && marksCompletedForUpload && readiness.ready && submissionOpen && (() => {
              const requiredReqs = activeStageReqs.filter((r) => r.is_required);
              const checkReqs = requiredReqs.length > 0 ? requiredReqs : activeStageReqs;
              const uploadedCount = checkReqs.filter((r) =>
                submissions.some((s) => s.stage === activeStage && s.requirement_id === r.id)
              ).length;
              const allUploaded = uploadedCount === checkReqs.length && checkReqs.length > 0;
              const hasPendingSubmit = submissions.some(
                (s) => s.stage === activeStage && ['submitted', 'revision_requested'].includes(s.status)
              );
              const allSubmittedOrApproved =
                allUploaded &&
                !hasPendingSubmit &&
                submissions.some((s) => s.stage === activeStage && ['under_review', 'approved'].includes(s.status));

              return (
                <div className="p-4 rounded-2xl bg-[#FAF5FF] border border-[#D8B4FE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-label-md font-bold text-[#3B0764]">
                      Overall Review Submission ({uploadedCount} / {checkReqs.length} Slots Uploaded)
                    </p>
                    <p className="text-[11px] text-[#6B6370] mt-0.5">
                      {allSubmittedOrApproved
                        ? 'All required files have been submitted for Coordinator verification.'
                        : allUploaded
                          ? 'All required slot files are uploaded. Click Overall Submit to finalize.'
                          : 'Upload all required slot files above to enable Overall Submit.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!allUploaded || allSubmittedOrApproved || submittingOverall}
                    onClick={handleOverallSubmit}
                    className="px-5 py-2.5 rounded-full bg-[#15803D] text-white text-label-md font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-2 disabled:opacity-45 shrink-0"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submittingOverall
                      ? 'Submitting...'
                      : allSubmittedOrApproved
                        ? 'Submitted'
                        : 'Overall Submit'}
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(activeMeeting)}
        onClose={() => setActiveMeeting(null)}
        title={activeMeeting?.title || 'Monitoring Session'}
        subtitle={activeMeeting ? format(new Date(activeMeeting.meeting_date), 'dd MMM yyyy, hh:mm a') : undefined}
        size="md"
      >
        {activeMeeting && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-md text-[#6B6370]">{activeMeeting.agenda || 'Progress monitoring session'}</span>
              <StatusBadge status={activeMeeting.status} />
            </div>
            {activeMeeting.notes && (
              <div className="p-3 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF] text-body-md text-[#4C1D95]">
                <strong>Supervisor Progress Notes:</strong> {activeMeeting.notes}
              </div>
            )}
            {activeMeeting.document_path && (
              <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-light-outline-variant flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label-md text-[#3B0764] truncate">Uploaded: {activeMeeting.document_name}</p>
                  <StatusBadge status="submitted" label="Uploaded" />
                </div>
                <button
                  type="button"
                  onClick={() => openMeetingDocPreview(activeMeeting)}
                  className="px-3.5 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> View Document
                </button>
              </div>
            )}
            {!readiness.ready ? (
              <div className="p-3 rounded-xl bg-[#FEF9C3] text-[#854D0E] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Finalize your team and receive Supervisor allocation to upload documents.</span>
              </div>
            ) : (
              <form onSubmit={handleUploadMeetingDoc} className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant">
                <FileUploadField
                  label={activeMeeting.document_path ? 'Replace Session Document (PDF, Max 15 MB)' : 'Upload Session Document (PDF, Max 15 MB)'}
                  accept="application/pdf,.pdf"
                  maxSizeMb={15}
                  selectedFile={meetingFile}
                  onFileSelect={handleMeetingFileChange}
                  error={meetingFileError}
                />
                <button
                  type="submit"
                  disabled={uploadingMeetingDoc || !meetingFile}
                  className="w-full py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploadingMeetingDoc ? 'Uploading...' : activeMeeting.document_path ? 'Replace Document' : 'Upload Document'}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} mimeType="application/pdf" />
    </div>
  );
}

export function StudentUploadedDocumentsPage() {
  const { teamId } = useAuth();
  const toast = useToast();
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [reqs, setReqs] = useState<ReviewUploadRequirement[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    const [subRes, reqRes, mtgRes] = await Promise.all([
      supabase.from('review_submissions').select('*').eq('team_id', teamId).order('stage').order('updated_at', { ascending: false }),
      supabase.from('review_upload_requirements').select('*'),
      supabase.from('meetings').select('*').eq('team_id', teamId).order('meeting_date', { ascending: false }),
    ]);
    setSubmissions((subRes.data || []) as ReviewSubmission[]);
    setReqs((reqRes.data || []) as ReviewUploadRequirement[]);
    setMeetings(((mtgRes.data || []) as Meeting[]).filter((m) => Boolean(m.document_path)));
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_submissions', 'meetings'], load);

  const openDoc = async (path: string, title: string) => {
    try {
      const url = await getSignedFileUrl('review-submissions', path);
      setPreviewTitle(title);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (e) {
      toast.error('Preview Unavailable', e instanceof Error ? e.message : 'Unable to load PDF.');
    }
  };

  if (loading) return <LoadingState message="Loading uploaded documents..." />;

  const reqMap = new Map(reqs.map((r) => [r.id, r.title]));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Uploaded Documents</h1>
        <p className="text-body-md text-[#6B6370]">
          View and preview all Review PDFs and Monitoring Session documents uploaded by your team.
        </p>
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
        <h2 className="font-headline text-title-md text-[#3B0764]">Review Submissions ({submissions.length})</h2>
        {submissions.length === 0 ? (
          <p className="text-body-md text-[#6B6370]">No review documents uploaded yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {submissions.map((s) => (
              <div key={s.id} className="p-4 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[11px] font-bold">
                      Stage {s.stage}
                    </span>
                    {s.requirement_id && reqMap.get(s.requirement_id) && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#D8B4FE] text-[#3B0764] text-[11px] font-semibold">
                        {reqMap.get(s.requirement_id)}
                      </span>
                    )}
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-label-lg font-bold text-[#3B0764] truncate mt-1.5">{s.file_name}</p>
                  <p className="text-[11px] text-[#6B6370]">
                    v{s.version} &bull; {format(new Date(s.updated_at), 'dd MMM yyyy, hh:mm a')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDoc(s.file_path, `Stage ${s.stage} — ${s.file_name}`)}
                  className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
        <h2 className="font-headline text-title-md text-[#3B0764]">Monitoring Session Documents ({meetings.length})</h2>
        {meetings.length === 0 ? (
          <p className="text-body-md text-[#6B6370]">No monitoring session documents uploaded yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {meetings.map((m) => (
              <div key={m.id} className="p-4 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-label-sm font-bold text-[#681B91]">{m.title}</span>
                  <p className="text-label-lg font-bold text-[#3B0764] truncate mt-0.5">{m.document_name}</p>
                  <p className="text-[11px] text-[#6B6370]">
                    {format(new Date(m.meeting_date), 'dd MMM yyyy')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDoc(m.document_path!, `${m.title} — ${m.document_name || 'Document'}`)}
                  className="px-3.5 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-[#681B91] hover:text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} mimeType="application/pdf" />
    </div>
  );
}
