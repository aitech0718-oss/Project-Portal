import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Plus, Eye } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { publicationSchema } from '@/lib/validation';
import { uploadBucketFile, getSignedFileUrl } from '@/services/storageService';
import { useTeamReadiness, SubmissionLockBanner } from '@/components/SubmissionReadinessGate';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import type { Publication } from '@/types/database';

export function PublicationsPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();
  const readiness = useTeamReadiness(teamId);

  const [items, setItems] = useState<Publication[]>([]);
  const [title, setTitle] = useState('');
  const [authors, setAuthors] = useState('');
  const [venue, setVenue] = useState('');
  const [pubType, setPubType] = useState<'journal' | 'conference' | 'book_chapter' | 'patent' | 'preprint'>('conference');
  const [pubDate, setPubDate] = useState('');
  const [doiUrl, setDoiUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    if (!teamId) return;
    const { data } = await supabase.from('publications').select('*').eq('team_id', teamId).order('created_at', { ascending: false });
    setItems((data || []) as Publication[]);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !user) return;
    const parsed = publicationSchema.safeParse({
      title,
      authors,
      venue,
      publication_type: pubType,
      publication_date: pubDate || undefined,
      doi_or_url: doiUrl || undefined,
    });
    if (!parsed.success) {
      toast.error('Validation Error', parsed.error.errors[0].message);
      return;
    }

    setSubmitting(true);
    try {
      let proofName: string | null = null;
      let proofPath: string | null = null;
      if (file) {
        const up = await uploadBucketFile('publication-proofs', teamId, file);
        proofName = up.fileName;
        proofPath = up.path;
      }

      const { error } = await supabase.from('publications').insert({
        team_id: teamId,
        title: parsed.data.title,
        authors: parsed.data.authors,
        venue: parsed.data.venue,
        publication_type: parsed.data.publication_type,
        publication_date: parsed.data.publication_date || null,
        doi_or_url: parsed.data.doi_or_url || null,
        proof_name: proofName,
        proof_path: proofPath,
        submitted_by: user.id,
      });
      if (error) throw error;

      toast.success('Publication Added', 'Your publication record has been submitted for verification.');
      setTitle('');
      setAuthors('');
      setVenue('');
      setPubDate('');
      setDoiUrl('');
      setFile(null);
      load();
    } catch (err) {
      toast.error('Failed to Add Publication', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Publications</h1>
        <p className="text-body-md text-[#6B6370]">
          Record research papers, conference proceedings, or patents associated with your capstone project.
        </p>
      </div>

      <SubmissionLockBanner readiness={readiness} actionLabel="Publications" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Publication Title</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Authors</label>
            <input type="text" value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="Comma-separated author names" className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Journal / Conference</label>
              <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Publication Type</label>
              <select value={pubType} onChange={(e) => setPubType(e.target.value as typeof pubType)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md bg-light-surface">
                <option value="conference">Conference</option>
                <option value="journal">Journal</option>
                <option value="book_chapter">Book Chapter</option>
                <option value="patent">Patent</option>
                <option value="preprint">Preprint</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Publication Date</label>
              <input type="date" value={pubDate} onChange={(e) => setPubDate(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">DOI / Link (Optional)</label>
              <input type="text" value={doiUrl} onChange={(e) => setDoiUrl(e.target.value)} placeholder="https://doi.org/..." className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <FileUploadField label="Upload Acceptance / Publication Proof" accept=".pdf,.png,.jpg,.jpeg" maxSizeMb={15} selectedFile={file} onFileSelect={setFile} />
          <button
            type="submit"
            disabled={submitting || !teamId || !readiness.ready}
            className="py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Saving...' : 'Add Publication'}</span>
          </button>
        </form>

        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-light-primary" />
            Team Publications ({items.length})
          </h2>
          {items.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No publications recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {items.map((pub) => (
                <div key={pub.id} className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-label-lg text-light-on-surface">{pub.title}</h3>
                    <StatusBadge status={pub.status} />
                  </div>
                  <p className="text-body-md text-light-on-surface-variant">{pub.authors}</p>
                  <p className="text-label-md text-light-primary">
                    {pub.venue} &bull; {pub.publication_type.replace('_', ' ')}
                  </p>
                  {pub.proof_path && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = await getSignedFileUrl('publication-proofs', pub.proof_path!);
                        setPreviewUrl(url);
                        setPreviewOpen(true);
                      }}
                      className="self-start inline-flex items-center gap-1.5 text-label-md text-light-primary hover:underline mt-1"
                    >
                      <Eye className="w-4 h-4" />
                      Preview Proof ({pub.proof_name})
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Publication Proof" url={previewUrl} />
    </div>
  );
}
