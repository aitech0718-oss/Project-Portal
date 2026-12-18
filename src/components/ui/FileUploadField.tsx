import React, { useRef, useState, useEffect } from 'react';
import { UploadCloud, FileText, X, Eye } from 'lucide-react';
import { PdfPreviewModal } from '@/components/ui/Modal';

interface FileUploadFieldProps {
  label: string;
  accept?: string;
  maxSizeMb?: number;
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  helperText?: string;
  error?: string | null;
}

export function FileUploadField({
  label,
  accept = '.pdf',
  maxSizeMb = 15,
  selectedFile,
  onFileSelect,
  helperText,
  error,
}: FileUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!selectedFile) {
      setLocalUrl(null);
      return;
    }
    const u = URL.createObjectURL(selectedFile);
    setLocalUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [selectedFile]);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-label-md text-[#3B0764]">{label}</label>
      <div
        onClick={() => inputRef.current?.click()}
        className={`border border-dashed rounded-xl px-4 py-3 cursor-pointer transition-all shadow-xs ${
          error
            ? 'border-light-error bg-white'
            : selectedFile
              ? 'border-[#681B91]/45 bg-white'
              : 'border-[#D9D2E3] bg-white hover:border-[#681B91] hover:bg-[#FCFAFE]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            onFileSelect(file);
          }}
        />
        {selectedFile ? (
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#5B1682] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] truncate">{selectedFile.name}</p>
                <p className="text-label-sm text-[#6B6370]">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPreviewOpen(true);
                }}
                className="px-2.5 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" />
                View
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFileSelect(null);
                  if (inputRef.current) inputRef.current.value = '';
                }}
                className="p-1 rounded-full hover:bg-light-error-container text-[#6B6370] hover:text-light-error"
                aria-label="Remove file"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#5B1682] flex items-center justify-center shrink-0">
                <UploadCloud className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] truncate">Choose file to upload</p>
                <p className="text-label-sm text-[#6B6370] truncate">
                  {helperText || `${accept} • Max ${maxSizeMb} MB`}
                </p>
              </div>
            </div>
            <span className="px-3.5 py-1.5 rounded-full bg-white border border-[#E5E0EB] text-label-sm font-bold text-[#681B91] shadow-xs shrink-0">
              Browse File
            </span>
          </div>
        )}
      </div>
      {error && <p className="text-label-sm text-light-error">{error}</p>}

      <PdfPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={selectedFile?.name || 'Document Preview'}
        url={localUrl}
        mimeType={selectedFile?.type}
      />
    </div>
  );
}
