import React, { useEffect, useState, useCallback } from 'react';
import { HelpCircle, Send } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supportRequestSchema } from '@/lib/validation';
import { uploadBucketFile } from '@/services/storageService';
import type { SupportRequest } from '@/types/database';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FileUploadField } from '@/components/ui/FileUploadField';

const FAQS = [
  {
    q: 'How are project claims locked for a team?',
    a: 'Once any authorized team member claims an available exclusive project during the open selection window, the project is atomically locked to that Team ID and cannot be claimed by another team.',
  },
  {
    q: 'What are the maximum marks for 0th vs 1st/2nd/3rd reviews?',
    a: '0th Review has a maximum of 25 marks (Novelty: 10, Abstract: 8, SDG Alignment: 7). 1st, 2nd, and 3rd Reviews each have a maximum of 50 marks across 5 criteria (10 marks each).',
  },
  {
    q: 'How do I replace an uploaded review PDF?',
    a: 'If the submission portal is open and your submission status is Submitted or Revision Requested, you can upload a replacement PDF on the Upload Review PDF page.',
  },
];

export function HelpSupportPage() {
  const { user, activeRole } = useAuth();
  const toast = useToast();

  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('technical');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const query =
      activeRole === 'coordinator'
        ? supabase.from('support_requests').select('*').order('created_at', { ascending: false })
        : supabase.from('support_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
    const { data } = await query;
    setRequests((data || []) as SupportRequest[]);
  }, [user, activeRole]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeRole) return;
    const parsed = supportRequestSchema.safeParse({ subject, category, description });
    if (!parsed.success) {
      toast.error('Validation Error', parsed.error.errors[0].message);
      return;
    }

    setSubmitting(true);
    try {
      let attachmentName: string | null = null;
      let attachmentPath: string | null = null;
      if (file) {
        const up = await uploadBucketFile('support-attachments', user.id, file);
        attachmentName = up.fileName;
        attachmentPath = up.path;
      }

      const { error } = await supabase.from('support_requests').insert({
        user_id: user.id,
        role: activeRole,
        subject: parsed.data.subject,
        category: parsed.data.category,
        description: parsed.data.description,
        attachment_name: attachmentName,
        attachment_path: attachmentPath,
      });

      if (error) throw error;
      toast.success('Support Request Submitted', 'Your ticket has been logged for review.');
      setSubject('');
      setDescription('');
      setFile(null);
      load();
    } catch (err) {
      toast.error('Submission Failed', err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Help &amp; Support</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Frequently asked questions and institutional support desk.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-4">
              <HelpCircle className="w-5 h-5 text-light-primary" />
              Frequently Asked Questions
            </h2>
            <div className="flex flex-col gap-4">
              {FAQS.map((f, idx) => (
                <div key={idx} className="border-b border-light-outline-variant/60 last:border-0 pb-3 last:pb-0">
                  <p className="text-label-lg text-light-on-surface">{f.q}</p>
                  <p className="text-body-md text-light-on-surface-variant mt-1">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col gap-5">
          <form onSubmit={handleSubmit} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
            <h2 className="font-headline text-title-md text-light-on-surface">Submit a Support Request</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-label-lg text-light-on-surface">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of your issue"
                  className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-label-lg text-light-on-surface">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md bg-light-surface"
                >
                  <option value="technical">Technical / Portal</option>
                  <option value="allocation">Project Allocation</option>
                  <option value="marks">Marks &amp; Review</option>
                  <option value="submission">Document Submission</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide details so the coordinator can assist..."
                className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md"
              />
            </div>
            <FileUploadField
              label="Optional Attachment"
              accept=".pdf,.png,.jpg,.jpeg"
              maxSizeMb={10}
              selectedFile={file}
              onFileSelect={setFile}
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Submitting...' : 'Submit Ticket'}</span>
              </button>
            </div>
          </form>

          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface mb-3">Support History</h2>
            {requests.length === 0 ? (
              <p className="text-body-md text-light-on-surface-variant">No support tickets found.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {requests.map((r) => (
                  <div key={r.id} className="border border-light-outline-variant rounded p-3.5 bg-light-surface-container-low">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-label-lg text-light-on-surface">{r.subject}</p>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="text-body-md text-light-on-surface-variant mt-1">{r.description}</p>
                    <p className="text-label-md text-light-outline mt-2">
                      {format(new Date(r.created_at), 'dd MMM yyyy, hh:mm a')} &bull; {r.category}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
