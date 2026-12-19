import React, { useEffect, useState } from 'react';
import { Calendar, MapPin, Link as LinkIcon, FileText, Eye, UploadCloud } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { uploadBucketFile, getSignedFileUrl, validateFileForBucket } from '@/services/storageService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Meeting } from '@/types/database';

export function MeetingsPage() {
  const { teamId, student, user } = useAuth();
  const toast = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const loadMeetings = () => {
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
        setMeetings(((data || []) as Meeting[]).filter((m) => m.is_published !== false));
        setLoading(false);
      });
  };

  useEffect(() => {
    loadMeetings();
  }, [teamId]);

  const openPreview = async (m: Meeting) => {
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

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting || !teamId || !user || !file) return;
    setUploading(true);
    try {
      const uploaded = await uploadBucketFile('review-submissions', `${teamId}/monitoring/${activeMeeting.id}`, file);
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
      toast.success('Document Uploaded', `Uploaded ${uploaded.fileName}.`);
      setFile(null);
      setActiveMeeting(null);
      loadMeetings();
    } catch (err) {
      toast.error('Upload Failed', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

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
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60">
                  <span className="text-body-sm text-[#3B0764] inline-flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-light-primary" />
                    {m.document_name ? m.document_name : 'No document uploaded'}
                  </span>
                  <div className="flex items-center gap-2">
                    {m.document_path && (
                      <button
                        type="button"
                        onClick={() => openPreview(m)}
                        className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMeeting(m);
                        setFile(null);
                        setFileError(null);
                      }}
                      className="px-3 py-1 rounded-full bg-light-primary text-white text-label-sm font-bold inline-flex items-center gap-1"
                    >
                      <UploadCloud className="w-3.5 h-3.5" /> {m.document_path ? 'Replace PDF' : 'Upload PDF'}
                    </button>
                  </div>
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

      <Modal
        open={Boolean(activeMeeting)}
        onClose={() => setActiveMeeting(null)}
        title={activeMeeting ? `Upload Document — ${activeMeeting.title}` : 'Upload Document'}
        size="md"
      >
        <form onSubmit={handleUpload} className="flex flex-col gap-3">
          <FileUploadField
            label="Session Document (PDF, Max 15 MB)"
            accept="application/pdf,.pdf"
            maxSizeMb={15}
            selectedFile={file}
            onFileSelect={(f) => {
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
            }}
            error={fileError}
          />
          <button
            type="submit"
            disabled={uploading || !file}
            className="w-full py-2.5 px-4 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </form>
      </Modal>
      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} mimeType="application/pdf" />
    </div>
  );
}
