import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, UploadCloud, FileText, Eye, Lock, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { uploadBucketFile, getSignedFileUrl, validateFileForBucket } from '@/services/storageService';
import { useTeamReadiness, SubmissionLockBanner } from '@/components/SubmissionReadinessGate';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSchedule, ReviewSubmission, ReviewMarks, ReviewRemark, AcademicSettings } from '@/types/database';

export function ReviewsPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();
  const readiness = useTeamReadiness(teamId);

  const [loading, setLoading] = useState(true);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [remarks, setRemarks] = useState<ReviewRemark[]>([]);
  const [settings, setSettings] = useState<AcademicSettings | null>(null);

  const [activeScheduleId, setActiveScheduleId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [schRes, setRes] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    // Only keep schedules that have a valid date and belong to this team or are global
    setSchedules(
      ((schRes.data || []) as ReviewSchedule[]).filter(
        (s) => Boolean(s.scheduled_date) && (!s.team_id || !teamId || s.team_id === teamId)
      )
    );
    setSettings((setRes.data as AcademicSettings) || null);

    if (teamId) {
      const [subRes, mrkRes, remRes] = await Promise.all([
        supabase.from('review_submissions').select('*').eq('team_id', teamId),
        supabase.from('review_marks').select('*').eq('team_id', teamId),
        supabase.from('review_remarks').select('*, author:profiles(full_name)').eq('team_id', teamId),
      ]);
      setSubmissions((subRes.data || []) as ReviewSubmission[]);
      setMarks((mrkRes.data || []) as ReviewMarks[]);
      setRemarks((remRes.data || []) as ReviewRemark[]);
    }
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const submissionOpen = Boolean(settings?.portal_open && settings?.submission_open);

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
    const trackToSave = currentSch.review_type || 'supervisor';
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

    const existing = submissions.find((s) => s.stage === stageToSave && (s.review_type || 'supervisor') === trackToSave);
    setUploading(true);
    try {
      const uploaded = await uploadBucketFile('review-submissions', `${teamId}/${trackToSave}`, file);
      const nextVersion = existing ? existing.version + 1 : 1;

      const { error } = await supabase.from('review_submissions').upsert(
        {
          team_id: teamId,
          stage: stageToSave,
          review_type: trackToSave,
          file_name: uploaded.fileName,
          file_path: uploaded.path,
          file_size_bytes: uploaded.size,
          mime_type: uploaded.mimeType,
          version: nextVersion,
          status: 'submitted',
          uploaded_by: user.id,
        },
        { onConflict: 'team_id,stage,review_type' }
      );
      if (error) throw error;

      toast.success('Review PDF Uploaded', `Stage ${stageToSave} submission saved (v${nextVersion}).`);
      setFile(null);
      setActiveScheduleId(null);
      load();
    } catch (err) {
      toast.error('Upload Failed', err instanceof Error ? err.message : 'Could not upload PDF.');
    } finally {
      setUploading(false);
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

  if (loading) return <LoadingState message="Loading review stages..." />;

  const activeSch = activeScheduleId ? schedules.find((s) => s.id === activeScheduleId) || null : null;
  const activeStage = activeSch ? activeSch.stage : null;
  const activeTrack = activeSch?.review_type || 'supervisor';
  const activeSub =
    activeStage !== null
      ? submissions.find((s) => s.stage === activeStage && (s.review_type || 'supervisor') === activeTrack)
      : null;
  const activeMarks = activeStage !== null ? marks.filter((m) => m.stage === activeStage) : [];
  const activeRemarks =
    activeStage !== null
      ? remarks.filter(
          (r) =>
            r.stage === activeStage &&
            (activeTrack === 'general' || r.author_role === activeTrack)
        )
      : [];
  const isVerificationCompleted =
    activeSch?.review_type === 'supervisor'
      ? activeMarks.some((m) => m.evaluator_role === 'supervisor')
      : activeSch?.review_type === 'internal_reviewer'
        ? activeMarks.some((m) => m.evaluator_role === 'internal_reviewer')
        : activeSch?.review_type === 'external_reviewer'
          ? activeMarks.some((m) => m.evaluator_role === 'external_reviewer')
          : activeMarks.length > 0;
  const canReplace = !isVerificationCompleted && (!activeSub || ['submitted', 'revision_requested'].includes(activeSub.status));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Project Reviews &amp; PDF Submissions</h1>
        <p className="text-body-md text-[#6B6370]">
          Click any scheduled review card to view full details, marks, remarks, and upload or view your review PDF.
        </p>
      </div>

      <SubmissionLockBanner readiness={readiness} actionLabel="Review PDF Upload" />

      {schedules.length === 0 ? (
        <div className="bg-light-surface border border-light-outline-variant rounded-xl p-8 text-center">
          <p className="font-headline text-title-md text-[#3B0764]">No Review Schedules Published Yet</p>
          <p className="text-body-md text-[#6B6370] mt-1">
            Review cards will appear here once your Supervisor, Reviewer, or Coordinator schedules a review with a confirmed date.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {[
            {
              heading: 'Supervisor Reviews',
              desc: 'Reviews scheduled by your assigned Project Supervisor.',
              items: schedules.filter((s) => s.review_type === 'supervisor'),
            },
            {
              heading: 'Internal & External Reviewer Reviews',
              desc: 'Evaluations scheduled by Internal / External Reviewers or Coordinator.',
              items: schedules.filter((s) => s.review_type !== 'supervisor'),
            },
          ]
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <div key={group.heading} className="flex flex-col gap-3">
                <div>
                  <h2 className="font-headline text-title-md text-[#3B0764]">{group.heading}</h2>
                  <p className="text-body-md text-[#6B6370]">{group.desc}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.items.map((sch) => {
                    const stage = sch.stage;
                    const schTrack = sch.review_type || 'supervisor';
                    const sub = submissions.find((s) => s.stage === stage && (s.review_type || 'supervisor') === schTrack);
                    const stageMarks = marks.filter((m) => m.stage === stage);
                    const stageRemarks = remarks.filter(
                      (r) => r.stage === stage && (schTrack === 'general' || r.author_role === schTrack)
                    );
                    const stageLabel = stage === 0 ? '0th Review' : stage === 1 ? '1st Review' : stage === 2 ? '2nd Review' : '3rd Review';
                    const trackLabel =
                      sch.review_type === 'supervisor'
                        ? 'Supervisor'
                        : sch.review_type === 'internal_reviewer'
                          ? 'Internal Reviewer'
                          : sch.review_type === 'external_reviewer'
                            ? 'External Reviewer'
                            : 'General';

                    return (
                      <button
                        key={sch.id}
                        type="button"
                        onClick={() => {
                          setActiveScheduleId(sch.id);
                          setFile(null);
                          setFileError(null);
                        }}
                        className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-xl p-5 shadow-card flex flex-col gap-4 transition-all"
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                                {stageLabel}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#681B91] text-label-sm font-semibold">
                                {trackLabel}
                              </span>
                            </div>
                            <h3 className="font-headline text-title-md text-[#3B0764] mt-2">
                              {sch.title}
                            </h3>
                          </div>
                          <StatusBadge status={sch.status} />
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-body-md text-[#6B6370]">
                          <span className="inline-flex items-center gap-1.5 text-[#A16207] font-bold">
                            <Calendar className="w-4 h-4 text-light-primary" />
                            {format(new Date(sch.scheduled_date), 'dd MMM yyyy')}
                          </span>
                          {sch.venue && <span>{sch.venue}</span>}
                        </div>

                        <div className="p-3 rounded-xl bg-[#F9F6FB] border border-light-outline-variant/60 flex items-center justify-between gap-2 w-full">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-light-primary shrink-0" />
                            <span className="text-body-md text-[#3B0764] truncate">
                              {sub ? `${sub.file_name} (v${sub.version})` : 'No PDF submitted'}
                            </span>
                          </div>
                          <StatusBadge status={sub ? sub.status : 'pending'} label={sub ? sub.status : 'Missing'} />
                        </div>

                        <div className="w-full">
                          {(() => {
                            const rolesToShow: Array<'supervisor' | 'internal_reviewer' | 'external_reviewer'> =
                              sch.review_type === 'supervisor'
                                ? ['supervisor']
                                : sch.review_type === 'internal_reviewer'
                                  ? ['internal_reviewer']
                                  : sch.review_type === 'external_reviewer'
                                    ? ['external_reviewer']
                                    : ['supervisor', 'internal_reviewer', 'external_reviewer'];
                            return (
                              <div className={`grid gap-2 w-full ${rolesToShow.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
                                {rolesToShow.map((role) => {
                                  const m = stageMarks.find((x) => x.evaluator_role === role);
                                  const label =
                                    role === 'supervisor'
                                      ? 'Supervisor Verification'
                                      : role === 'internal_reviewer'
                                        ? 'Internal Reviewer Verification'
                                        : 'External Reviewer Verification';
                                  const ts = m?.updated_at;
                                  return (
                                    <div
                                      key={role}
                                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                                        m ? 'bg-[#F0FDF4] border-[#BBF7D0]' : 'bg-[#F9F6FB] border-light-outline-variant'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <p className="text-label-sm text-[#6B6370]">{label}</p>
                                        <p className={`text-label-md font-bold mt-0.5 flex items-center gap-1.5 ${m ? 'text-[#15803D]' : 'text-[#A16207]'}`}>
                                          {m ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Clock className="w-4 h-4 shrink-0" />}
                                          {m ? 'Completed Verification' : 'Pending Verification'}
                                        </p>
                                      </div>
                                      {m && ts && (
                                        <span className="font-mono text-label-sm text-[#15803D] bg-white px-2.5 py-1 rounded-full border border-[#BBF7D0] shrink-0">
                                          {format(new Date(ts), 'dd MMM, hh:mm a')}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })()}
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
              </div>
            ))}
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

            {/* Verification Status (Numeric marks restricted for students) */}
            {(() => {
              const rolesToShow: Array<'supervisor' | 'internal_reviewer' | 'external_reviewer'> =
                activeSch?.review_type === 'supervisor'
                  ? ['supervisor']
                  : activeSch?.review_type === 'internal_reviewer'
                    ? ['internal_reviewer']
                    : activeSch?.review_type === 'external_reviewer'
                      ? ['external_reviewer']
                      : ['supervisor', 'internal_reviewer', 'external_reviewer'];
              return (
                <div className={`grid gap-2.5 ${rolesToShow.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
                  {rolesToShow.map((role) => {
                    const m = activeMarks.find((x) => x.evaluator_role === role);
                    const label =
                      role === 'supervisor'
                        ? 'Supervisor Verification'
                        : role === 'internal_reviewer'
                          ? 'Internal Reviewer Verification'
                          : 'External Reviewer Verification';
                    const ts = m?.updated_at;
                    return (
                      <div
                        key={role}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                          m ? 'bg-[#F0FDF4] border-[#BBF7D0]' : 'bg-[#F9F6FB] border-light-outline-variant'
                        }`}
                      >
                        <div>
                          <p className="text-label-sm text-[#6B6370]">{label}</p>
                          <p className={`text-label-lg font-bold mt-0.5 flex items-center gap-1.5 ${m ? 'text-[#15803D]' : 'text-[#A16207]'}`}>
                            {m ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Clock className="w-4 h-4 shrink-0" />}
                            {m ? 'Completed Verification' : 'Pending Verification'}
                          </p>
                        </div>
                        {m && ts && (
                          <span className="font-mono text-label-sm text-[#15803D] bg-white px-3 py-1 rounded-full border border-[#BBF7D0]">
                            {format(new Date(ts), 'dd MMM yyyy, hh:mm a')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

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

            {/* Current PDF + View Only */}
            {activeSub && (
              <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-light-outline-variant flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label-md text-[#3B0764] truncate">
                    Uploaded: {activeSub.file_name} (v{activeSub.version})
                  </p>
                  <StatusBadge status={activeSub.status} />
                </div>
                <button
                  type="button"
                  onClick={() => openPreview(activeSub)}
                  className="px-3.5 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> View Document
                </button>
              </div>
            )}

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
            ) : !canReplace ? (
              <div className="p-3.5 rounded-xl bg-[#DCFCE7] text-[#15803D] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {isVerificationCompleted
                    ? 'Verification completed — uploaded document is locked and cannot be replaced.'
                    : `This submission is ${activeSub?.status.replace('_', ' ')} and locked.`}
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
                  <span>{uploading ? 'Uploading...' : activeSub ? 'Replace Review PDF' : 'Upload Review PDF'}</span>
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
