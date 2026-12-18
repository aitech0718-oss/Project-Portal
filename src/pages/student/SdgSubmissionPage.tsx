import React, { useEffect, useState, useCallback } from 'react';
import { Globe2, Send, Eye } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { SDG_GOALS, sdgSubmissionSchema } from '@/lib/validation';
import { uploadBucketFile, getSignedFileUrl } from '@/services/storageService';
import { useTeamReadiness, SubmissionLockBanner } from '@/components/SubmissionReadinessGate';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import type { SdgSubmission } from '@/types/database';

export function SdgSubmissionPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();
  const readiness = useTeamReadiness(teamId);

  const [sdgNumber, setSdgNumber] = useState(9);
  const [description, setDescription] = useState('');
  const [alignmentNotes, setAlignmentNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submissions, setSubmissions] = useState<SdgSubmission[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    if (!teamId) return;
    const { data } = await supabase.from('sdg_submissions').select('*').eq('team_id', teamId).order('created_at', { ascending: false });
    setSubmissions((data || []) as SdgSubmission[]);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedGoal = SDG_GOALS.find((g) => g.number === sdgNumber) || SDG_GOALS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !user) return;
    const parsed = sdgSubmissionSchema.safeParse({
      sdg_number: sdgNumber,
      sdg_title: `SDG ${selectedGoal.number}: ${selectedGoal.title}`,
      description,
      alignment_notes: alignmentNotes,
    });
    if (!parsed.success) {
      toast.error('Validation Error', parsed.error.errors[0].message);
      return;
    }

    setSubmitting(true);
    try {
      let docName: string | null = null;
      let docPath: string | null = null;
      if (file) {
        const up = await uploadBucketFile('sdg-documents', teamId, file);
        docName = up.fileName;
        docPath = up.path;
      }

      const { error } = await supabase.from('sdg_submissions').insert({
        team_id: teamId,
        sdg_number: parsed.data.sdg_number,
        sdg_title: parsed.data.sdg_title,
        description: parsed.data.description,
        alignment_notes: parsed.data.alignment_notes || null,
        document_name: docName,
        document_path: docPath,
        submitted_by: user.id,
      });
      if (error) throw error;

      toast.success('SDG Mapping Submitted', 'Your SDG alignment record has been saved.');
      setDescription('');
      setAlignmentNotes('');
      setFile(null);
      load();
    } catch (err) {
      toast.error('Submission Failed', err instanceof Error ? err.message : 'Unable to submit SDG.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">SDG Submission</h1>
        <p className="text-body-md text-[#6B6370]">
          Map your capstone project to a UN Sustainable Development Goal and upload supporting justification.
        </p>
      </div>

      <SubmissionLockBanner readiness={readiness} actionLabel="SDG Submission" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Select UN SDG</label>
            <select
              value={sdgNumber}
              onChange={(e) => setSdgNumber(Number(e.target.value))}
              className="px-3.5 py-2.5 rounded border border-light-outline-variant text-body-md bg-light-surface"
            >
              {SDG_GOALS.map((g) => (
                <option key={g.number} value={g.number}>
                  SDG {g.number}: {g.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">SDG Impact Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain how your project contributes to the selected SDG targets..."
              className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Alignment Notes / Metrics (Optional)</label>
            <input
              type="text"
              value={alignmentNotes}
              onChange={(e) => setAlignmentNotes(e.target.value)}
              placeholder="e.g. Target 9.c — Affordable ICT access"
              className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md"
            />
          </div>

          <FileUploadField
            label="Supporting Document (Optional PDF/Image)"
            accept=".pdf,.png,.jpg,.jpeg"
            maxSizeMb={15}
            selectedFile={file}
            onFileSelect={setFile}
          />

          <button
            type="submit"
            disabled={submitting || !teamId || !readiness.ready}
            className="py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Submitting...' : 'Submit SDG Record'}</span>
          </button>
        </form>

        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2">
            <Globe2 className="w-5 h-5 text-light-primary" />
            Submitted SDG Records
          </h2>
          {submissions.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No SDG submissions yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {submissions.map((s) => (
                <div key={s.id} className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-label-lg text-light-on-surface">{s.sdg_title}</p>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-body-md text-light-on-surface-variant">{s.description}</p>
                  {s.document_path && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = await getSignedFileUrl('sdg-documents', s.document_path!);
                        setPreviewUrl(url);
                        setPreviewOpen(true);
                      }}
                      className="self-start inline-flex items-center gap-1.5 text-label-md text-light-primary hover:underline"
                    >
                      <Eye className="w-4 h-4" />
                      Preview {s.document_name}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="SDG Supporting Document" url={previewUrl} />
    </div>
  );
}
