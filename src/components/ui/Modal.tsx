import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, FileText, Download, ZoomIn, ZoomOut, Maximize2, Minimize2 } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, subtitle, size = 'md', children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizeClass = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-[96vw] h-[92vh]',
  }[size];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-light-on-background/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${sizeClass} bg-light-surface border border-light-outline-variant rounded-lg shadow-ambient flex flex-col max-h-[92vh] overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-light-outline-variant bg-light-surface">
          <div className="min-w-0">
            <h2 id="modal-title" className="font-headline text-title-md text-light-on-surface truncate">
              {title}
            </h2>
            {subtitle && <p className="text-body-md text-light-on-surface-variant mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 bg-white">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger' | 'warning';
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
}: ConfirmDialogProps) {
  const btnStyle =
    variant === 'danger'
      ? 'bg-light-error text-light-on-error hover:bg-[#93000A]'
      : variant === 'warning'
        ? 'bg-warning text-on-warning hover:bg-[#92400E]'
        : 'bg-light-primary text-light-on-primary hover:bg-[#521373]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded border border-light-outline-variant text-label-lg text-light-on-surface hover:bg-light-surface-container disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 rounded text-label-lg font-bold transition-colors disabled:opacity-50 ${btnStyle}`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            variant === 'danger'
              ? 'bg-light-error-container text-light-error'
              : variant === 'warning'
                ? 'bg-warning-container text-warning'
                : 'bg-light-primary-container text-light-primary'
          }`}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-body-md text-light-on-surface-variant leading-relaxed pt-1">{message}</p>
      </div>
    </Modal>
  );
}

interface PdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  url: string | null;
  mimeType?: string;
}

export function PdfPreviewModal({ open, onClose, title, url, mimeType }: PdfPreviewModalProps) {
  const isImage = Boolean(
    mimeType?.startsWith('image/') ||
      (url && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url))
  );
  const [fitMode, setFitMode] = useState<'page' | 'width' | 'actual'>('page');
  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (open) {
      setFitMode('page');
      setZoom(100);
      setIsFullscreen(false);
    }
  }, [open, url]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const viewUrl = url && !isImage && !url.startsWith('blob:') ? `${url}#toolbar=0&navpanes=0` : url;

  const handleDownload = () => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = title || 'document';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const imageStyle: React.CSSProperties =
    fitMode === 'page'
      ? { maxHeight: isFullscreen ? '82vh' : '68vh', width: 'auto', transform: `scale(${zoom / 100})`, transformOrigin: 'center top' }
      : fitMode === 'width'
        ? { width: `${zoom}%`, height: 'auto' }
        : { width: 'auto', maxWidth: 'none', transform: `scale(${zoom / 100})`, transformOrigin: 'center top' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full bg-white border border-[#E5E0EB] shadow-2xl flex flex-col overflow-hidden transition-all ${
          isFullscreen ? 'max-w-[99vw] h-[97vh] rounded-xl' : 'max-w-5xl max-h-[92vh] rounded-2xl'
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2 bg-white">
          <div className="min-w-0">
            <h2 id="viewer-modal-title" className="font-headline text-title-md text-[#3B0764] font-bold truncate">
              {title}
            </h2>
            <p className="text-body-md text-[#6B6370]">
              {isImage ? 'Image Document Viewer' : 'PDF Document Viewer'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#6B6370] hover:bg-[#F3EFF6] hover:text-[#3B0764] shrink-0"
            aria-label="Close document viewer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-2.5 bg-white border-b border-[#E5E0EB]/70 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'page', label: 'Fit to Page' },
                { id: 'width', label: 'Fit to Width' },
                { id: 'actual', label: 'Actual Size' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setFitMode(btn.id);
                  setZoom(100);
                }}
                className={`px-3.5 py-1.5 rounded-full text-label-md transition-colors border ${
                  fitMode === btn.id
                    ? 'bg-[#681B91] text-white border-[#681B91]'
                    : 'bg-white text-[#3B0764] border-[#D9D2E3] hover:border-[#681B91]'
                }`}
              >
                {btn.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(50, z - 25))}
              className="w-8 h-8 rounded-full border border-[#D9D2E3] bg-white text-[#3B0764] hover:border-[#681B91] flex items-center justify-center"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono text-label-md font-bold text-[#3B0764] min-w-[44px] text-center">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(200, z + 25))}
              className="w-8 h-8 rounded-full border border-[#D9D2E3] bg-white text-[#3B0764] hover:border-[#681B91] flex items-center justify-center"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="px-3.5 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-[#3B0764] hover:border-[#681B91] text-label-md inline-flex items-center gap-1.5"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
            </button>
          </div>

          {url && (
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-1.5 rounded-full bg-[#681B91] text-white hover:bg-[#521373] text-label-md font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
          )}
        </div>

        {/* Document Canvas */}
        <div className="p-4 bg-white flex-1 overflow-hidden flex flex-col">
          {viewUrl ? (
            isImage ? (
              <div className="flex-1 min-h-[60vh] rounded-2xl bg-[#F7F6F9] border border-[#E5E0EB] overflow-auto flex items-start justify-center p-4">
                <img
                  src={viewUrl}
                  alt={title}
                  style={imageStyle}
                  className="object-contain rounded shadow-xs transition-transform"
                />
              </div>
            ) : (
              <div className="flex-1 min-h-[66vh] rounded-2xl bg-[#F7F6F9] border border-[#E5E0EB] overflow-hidden">
                <iframe
                  src={viewUrl}
                  title={title}
                  className="w-full h-full min-h-[66vh] bg-white"
                  style={zoom !== 100 ? { transform: `scale(${zoom / 100})`, transformOrigin: 'top left', width: `${10000 / zoom}%`, height: `${10000 / zoom}%` } : undefined}
                />
              </div>
            )
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-[#6B6370] gap-2 bg-[#F7F6F9] rounded-2xl border border-[#E5E0EB]">
              <FileText className="w-10 h-10 opacity-50" />
              <p className="text-body-md">No document URL available for preview.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
