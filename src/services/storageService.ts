import { supabase } from '@/lib/supabase';

export type StorageBucket =
  | 'review-submissions'
  | 'publication-proofs'
  | 'sdg-documents'
  | 'templates'
  | 'instruction-attachments'
  | 'support-attachments';

const MAX_BYTES: Record<StorageBucket, number> = {
  'review-submissions': 15 * 1024 * 1024,
  'publication-proofs': 15 * 1024 * 1024,
  'sdg-documents': 15 * 1024 * 1024,
  templates: 20 * 1024 * 1024,
  'instruction-attachments': 15 * 1024 * 1024,
  'support-attachments': 10 * 1024 * 1024,
};

export function validateFileForBucket(file: File, bucket: StorageBucket): string | null {
  if (file.size <= 0) return 'Selected file is empty.';
  if (file.size > MAX_BYTES[bucket]) {
    const mb = Math.round(MAX_BYTES[bucket] / (1024 * 1024));
    return `File size exceeds the ${mb} MB limit.`;
  }
  if (bucket === 'review-submissions' && file.type !== 'application/pdf') {
    return 'Review submissions must be in PDF format (.pdf).';
  }
  if (
    (bucket === 'publication-proofs' || bucket === 'sdg-documents') &&
    !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)
  ) {
    return 'Allowed formats: PDF, PNG, or JPG.';
  }
  return null;
}

export async function uploadBucketFile(
  bucket: StorageBucket,
  folderKey: string,
  file: File,
  upsert = true
): Promise<{ path: string; fileName: string; size: number; mimeType: string }> {
  const err = validateFileForBucket(file, bucket);
  if (err) throw new Error(err);

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${folderKey}/${Date.now()}_${safeName}`;

  const { error } = await supabase.storage.from(bucket).upload(filePath, file, {
    cacheControl: '3600',
    upsert,
    contentType: file.type || 'application/octet-stream',
  });

  if (error) {
    throw new Error(error.message || 'File upload failed.');
  }

  return {
    path: filePath,
    fileName: file.name,
    size: file.size,
    mimeType: file.type || 'application/octet-stream',
  };
}

export async function getSignedFileUrl(bucket: StorageBucket, filePath: string, expiresInSeconds = 3600): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(filePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate secure file link.');
  }
  return data.signedUrl;
}

export async function deleteBucketFile(bucket: StorageBucket, filePath: string): Promise<void> {
  const { error } = await supabase.storage.from(bucket).remove([filePath]);
  if (error) {
    throw new Error(error.message || 'Unable to delete file.');
  }
}
