import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportRequest {
  format: 'excel' | 'pdf' | 'csv';
  title: string;
  columns: string[];
  rowsCount: number;
  onConfirm: (selectedIndices: number[]) => void;
}

type ExportPromptHandler = (req: ExportRequest) => void;
let promptHandler: ExportPromptHandler | null = null;

export function registerExportPromptHandler(handler: ExportPromptHandler) {
  promptHandler = handler;
}

function executeCsvDownload(filename: string, headers: string[], rows: Array<Record<string, unknown>>) {
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  if (promptHandler) {
    promptHandler({
      format: 'csv',
      title: filename,
      columns: headers,
      rowsCount: rows.length,
      onConfirm: (indices) => {
        const pickedHeaders = indices.map((i) => headers[i]);
        executeCsvDownload(filename, pickedHeaders, rows);
      },
    });
    return;
  }
  executeCsvDownload(filename, headers, rows);
}

function executeExcelDownload(
  filename: string,
  title: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  if (!columns.length) return;
  const safeRows = rows.map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : cell)));
  const aoa: Array<Array<string | number>> = [
    [`${title} — Project Portal (${new Date().toLocaleString()})`],
    [],
    columns,
    ...safeRows,
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((col, colIdx) => {
    let maxLen = col.length;
    safeRows.forEach((r) => {
      const len = String(r[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    });
    return { wch: Math.min(48, Math.max(12, maxLen + 4)) };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const outName = filename.replace(/\.(xls|xlsx|csv)$/i, '') + '.xlsx';
  XLSX.writeFile(wb, outName);
}

/**
 * Opens the Select Fields modal, then downloads .xlsx Excel with auto-fitted column widths.
 */
export function exportToExcel(
  filename: string,
  title: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  if (!columns.length) return;
  if (promptHandler) {
    promptHandler({
      format: 'excel',
      title: filename || title,
      columns,
      rowsCount: rows.length,
      onConfirm: (indices) => {
        const pickedCols = indices.map((i) => columns[i]);
        const pickedRows = rows.map((r) => indices.map((i) => r[i] ?? ''));
        executeExcelDownload(filename, title, pickedCols, pickedRows);
      },
    });
    return;
  }
  executeExcelDownload(filename, title, columns, rows);
}

let cachedLogoDataUrl: string | null = null;

async function getRecLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch('/assets/rec-logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        cachedLogoDataUrl = typeof reader.result === 'string' ? reader.result : null;
        resolve(cachedLogoDataUrl);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function executePdfDownload(
  title: string,
  subtitle: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  const doc = new jsPDF({
    orientation: columns.length > 5 ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const logoUrl = await getRecLogoDataUrl();
  const nowStr = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  // Official REC Header (White background + Logo + Purple/Gold double line)
  if (logoUrl) {
    try {
      doc.addImage(logoUrl, 'PNG', 36, 16, 86, 30);
    } catch {
      // ignore image error
    }
  }
  const textX = logoUrl ? 134 : 36;
  doc.setTextColor(75, 16, 110);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('RAJALAKSHMI ENGINEERING COLLEGE', textX, 30);

  doc.setTextColor(133, 77, 14);
  doc.setFontSize(9.5);
  doc.text(title.toUpperCase(), textX, 45);

  doc.setDrawColor(104, 27, 145);
  doc.setLineWidth(2);
  doc.line(36, 56, pageWidth - 36, 56);
  doc.setDrawColor(202, 138, 4);
  doc.setLineWidth(1);
  doc.line(36, 59, pageWidth - 36, 59);

  // Metadata 2-column Grid
  autoTable(doc, {
    startY: 68,
    body: [
      ['Report Title', title, 'Generated At', nowStr],
      ['Department', 'Information Technology', 'Total Records', String(rows.length)],
      ['Scope / Details', subtitle || 'Portal Export', 'Fields Included', String(columns.length)],
    ],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 5,
      lineColor: [229, 224, 235],
      lineWidth: 0.5,
    },
    columnStyles: {
      0: { fillColor: [250, 245, 252], textColor: [91, 22, 130], fontStyle: 'bold', cellWidth: 88 },
      1: { fillColor: [255, 255, 255], textColor: [31, 26, 33] },
      2: { fillColor: [250, 245, 252], textColor: [91, 22, 130], fontStyle: 'bold', cellWidth: 88 },
      3: { fillColor: [255, 255, 255], textColor: [31, 26, 33] },
    },
    margin: { left: 36, right: 36 },
  });

  const metaEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 132;

  // Cream/Gold Summary Strip
  doc.setFillColor(254, 252, 232);
  doc.setDrawColor(253, 230, 138);
  doc.setLineWidth(0.75);
  doc.rect(36, metaEndY + 8, pageWidth - 72, 22, 'FD');
  doc.setTextColor(133, 77, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Total Records: ${rows.length}     •     Columns: ${columns.length}     •     Project Allotment Portal`,
    pageWidth / 2,
    metaEndY + 22,
    { align: 'center' }
  );

  // Main Data Table
  autoTable(doc, {
    startY: metaEndY + 38,
    head: [columns],
    body: rows.length
      ? rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))))
      : [[{ content: 'No matching records found for selected filters.', colSpan: columns.length }]],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 5.5,
      textColor: [31, 26, 33],
      lineColor: [229, 224, 235],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [104, 27, 145],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 248, 252],
    },
    margin: { left: 36, right: 36, bottom: 36 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(107, 99, 112);
      doc.text(
        `REC Project Portal • Generated on ${nowStr}`,
        36,
        doc.internal.pageSize.getHeight() - 18
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 36,
        doc.internal.pageSize.getHeight() - 18,
        { align: 'right' }
      );
    },
  });

  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'portal-report';
  doc.save(`${slug}.pdf`);
}

/**
 * Opens the Select Fields modal, then downloads .pdf using jsPDF + autoTable.
 */
export function exportPrintPdf(
  title: string,
  subtitle: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  if (!columns.length) return;
  if (promptHandler) {
    promptHandler({
      format: 'pdf',
      title,
      columns,
      rowsCount: rows.length,
      onConfirm: (indices) => {
        const pickedCols = indices.map((i) => columns[i]);
        const pickedRows = rows.map((r) => indices.map((i) => r[i] ?? ''));
        executePdfDownload(title, subtitle, pickedCols, pickedRows);
      },
    });
    return;
  }
  executePdfDownload(title, subtitle, columns, rows);
}
