import React, { useEffect, useState, useCallback } from 'react';
import { UploadCloud, Eye, AlertCircle, Calendar, FileText, Lock } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { isSubmissionActiveNow } from '@/lib/portalWindows';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { uploadBucketFile, getSignedFileUrl, validateFileForBucket } from '@/services/storageService';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSubmission, ReviewMarks, AcademicSettings } from '@/types/database';

export function UploadReviewPdfPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();

  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [setRes, subRes, mRes] = await Promise.all([
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      teamId ? supabase.from('review_submissions').select('*').eq('team_id', teamId).order('stage') : Promise.resolve({ data: [] }),
      teamId ? supabase.from('review_marks').select('*').eq('team_id', teamId).eq('is_submitted', true) : Promise.resolve({ data: [] }),
    ]);
    setSettings((setRes.data as AcademicSettings) || null);
    setSubmissions((subRes.data || []) as ReviewSubmission[]);
    setMarks((mRes.data || []) as ReviewMarks[]);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const submissionOpen = isSubmissionActiveNow(settings);
  const existingForStage = submissions.find((s) => s.stage === stage);
  const marksCompletedForUpload = (['supervisor', 'internal_reviewer'] as const).every((roleKey) =>
    marks.some((m) => m.stage === stage && m.evaluator_role === roleKey)
  );
  const canReplace =
    marksCompletedForUpload && (!existingForStage || ['submitted', 'revision_requested'].includes(existingForStage.status));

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
    if (!teamId || !user) {
      toast.error('Team Required', 'You must belong to an active team to upload review PDFs.');
      return;
    }
    if (!submissionOpen) {
      toast.error('Submissions Closed', 'The Coordinator has currently closed review submissions.');
      return;
    }
    if (!marksCompletedForUpload) {
      toast.error('Evaluation Pending', `Upload is locked until both Supervisor and Reviewer complete Stage ${stage} evaluation.`);
      return;
    }
    if (!file) {
      setFileError('Please select a PDF file.');
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadBucketFile('review-submissions', teamId, file);
      const nextVersion = existingForStage ? existingForStage.version + 1 : 1;

      const { error } = await supabase.from('review_submissions').upsert(
        {
          team_id: teamId,
          stage,
          file_name: uploaded.fileName,
          file_path: uploaded.path,
          file_size_bytes: uploaded.size,
          mime_type: uploaded.mimeType,
          version: nextVersion,
          status: 'submitted',
          uploaded_by: user.id,
        },
        { onConflict: 'team_id,stage' }
      );
      if (error) throw error;

      toast.success('Review PDF Uploaded', `Stage ${stage} submission saved (v${nextVersion}).`);
      setFile(null);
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

  if (loading) return <LoadingState message="Loading submission status..." />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Upload Review PDF</h1>
          <p className="text-body-md text-[#6B6370]">
            Submit your team&apos;s review presentation or report in PDF format (max 15 MB).
          </p>
        </div>
        <StatusBadge status={submissionOpen ? 'open' : 'closed'} label={submissionOpen ? 'SUBMISSIONS OPEN' : 'SUBMISSIONS CLOSED'} />
      </div>

      {settings?.submission_deadline && (
        <p className="text-label-md text-[#A16207]">
          Submission Deadline: {format(new Date(settings.submission_deadline), 'dd MMM yyyy hh:mm a')}
        </p>
      )}

      {!submissionOpen && (
        <div className="rounded-xl bg-[#FEF9C3] border border-[#FDE047] px-4 py-3 text-[#854D0E] text-body-md flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Review PDF submissions are currently locked by the Coordinator.</span>
        </div>
      )}

      {/* Stage Pill Selector */}
      <div className="flex flex-wrap gap-2">
        {([
          [0, '0th Review'],
          [1, '1st Review'],
          [2, '2nd Review'],
          [3, '3rd Review'],
        ] as const).map(([st, label]) => (
          <button
            key={st}
            type="button"
            onClick={() => setStage(st)}
            className={`px-4 py-2 rounded-full text-label-md transition-colors ${
              stage === st
                ? 'bg-light-primary text-light-on-primary shadow-sm'
                : 'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleUpload} className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-4">
          {existingForStage && (
            <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-light-outline-variant/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] truncate">
                  Current: {existingForStage.file_name} (v{existingForStage.version})
                </p>
                <p className="text-label-sm text-[#6B6370]">
                  Uploaded {format(new Date(existingForStage.uploaded_at), 'dd MMM yyyy, hh:mm a')}
                </p>
              </div>
              <StatusBadge status={existingForStage.status} />
            </div>
          )}

          {!marksCompletedForUpload ? (
            <div className="rounded-xl bg-[#FEF9C3] border border-[#FDE047] px-3.5 py-2.5 text-[#854D0E] text-label-md flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Upload locked until both Supervisor and Reviewer complete Stage {stage} evaluation.</span>
            </div>
          ) : !canReplace && (
            <div className="rounded-xl bg-[#FEF9C3] px-3.5 py-2.5 text-[#854D0E] text-label-md flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>This stage submission is {existingForStage?.status.replace('_', ' ')} and cannot be replaced.</span>
            </div>
          )}

          <FileUploadField
            label="Review Document (PDF Only)"
            accept="application/pdf,.pdf"
            maxSizeMb={15}
            selectedFile={file}
            onFileSelect={handleFileChange}
            error={fileError}
          />

          <button
            type="submit"
            disabled={uploading || !submissionOpen || !canReplace || !teamId}
            className="w-full py-3 px-4 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <UploadCloud className="w-4 h-4" />
            <span>{uploading ? 'Uploading...' : existingForStage ? 'Replace Review PDF' : 'Upload Review PDF'}</span>
          </button>
        </form>

        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-[#3B0764]">Submitted Review Documents</h2>
          {submissions.length === 0 ? (
            <p className="text-body-md text-[#6B6370]">No review PDFs uploaded yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {submissions.map((sub) => (
                <div key={sub.id} className="p-4 rounded-xl border border-light-outline-variant bg-[#F9F6FB] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                        Stage {sub.stage}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FDE68A] text-[#78350F] text-label-sm font-bold">
                        v{sub.version}
                      </span>
                    </div>
                    <StatusBadge status={sub.status} />
                  </div>
                  <div className="flex items-center gap-2 text-[#3B0764]">
                    <FileText className="w-4 h-4 text-light-primary shrink-0" />
                    <p className="text-label-lg truncate">{sub.file_name}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant/60">
                    <span className="text-label-sm text-[#6B6370] inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-light-primary" />
                      {format(new Date(sub.updated_at), 'dd MMM yyyy')} &bull; {(sub.file_size_bytes / (1024 * 1024)).toFixed(2)} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => openPreview(sub)}
                      className="px-3.5 py-1.5 rounded-full bg-light-surface border border-light-outline-variant text-label-sm font-bold text-[#5B1682] hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Document
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} mimeType="application/pdf" />
    </div>
  );
}
