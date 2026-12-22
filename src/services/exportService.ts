export function exportToCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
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

export function exportToExcel(
  filename: string,
  title: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  if (!rows.length) return;
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const headerHtml = columns
    .map(
      (c) =>
        `<th style="background-color:#681B91;color:#FFFFFF;font-weight:bold;padding:8px 12px;border:1px solid #D9D2E3;text-align:left;white-space:nowrap;">${esc(c)}</th>`
    )
    .join('');

  const bodyHtml = rows
    .map(
      (r, idx) =>
        `<tr style="background-color:${idx % 2 === 1 ? '#FAF5FC' : '#FFFFFF'};">${r
          .map(
            (cell) =>
              `<td style="padding:6px 10px;border:1px solid #E5E0EB;vertical-align:top;mso-number-format:'\\@';">${esc(cell)}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8" /></head>
<body>
  <table>
    <tr><td colspan="${columns.length}" style="font-size:14px;font-weight:bold;color:#3B0764;padding:8px 4px;">${esc(title)} — Project Portal (${esc(new Date().toLocaleString())})</td></tr>
    <tr>${headerHtml}</tr>
    ${bodyHtml}
  </table>
</body>
</html>`;

  const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportPrintPdf(title: string, subtitle: string, columns: string[], rows: Array<Array<string | number>>) {
  const win = window.open('', '_blank', 'width=1024,height=760');
  if (!win) return;
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const tableRows = rows
    .map(
      (r, idx) =>
        `<tr style="background:${idx % 2 === 1 ? '#FAF8FC' : '#FFFFFF'};">${r
          .map((c) => `<td>${esc(c)}</td>`)
          .join('')}</tr>`
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <title>${esc(title)} — Project Portal</title>
  <style>
    @page { margin: 14mm; size: A4 landscape; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1F1A21; margin: 0; padding: 24px; background: #FFFFFF; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #681B91; padding-bottom: 14px; margin-bottom: 18px; }
    .inst { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #681B91; margin-bottom: 4px; }
    h1 { color: #3B0764; margin: 0 0 4px 0; font-size: 20px; }
    .meta { color: #6B6370; margin: 0; font-size: 12px; }
    .pill { display: inline-block; background: #EFE2FA; color: #5B1682; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; margin-top: 6px; }
    .btn { background: #681B91; color: #FFFFFF; border: none; padding: 9px 18px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #E5E0EB; table-layout: auto; }
    thead th { background: #F6EAF5; color: #3B0764; text-align: left; padding: 10px 12px; border: 1px solid #E5E0EB; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; white-space: nowrap; }
    tbody td { padding: 8px 12px; border: 1px solid #E5E0EB; font-size: 12px; color: #1F1A21; vertical-align: top; word-break: break-word; }
    tr { page-break-inside: avoid; }
    .footer { margin-top: 16px; font-size: 11px; color: #6B6370; display: flex; justify-content: space-between; }
    @media print { .btn { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="inst">Rajalakshmi Engineering College &bull; Project Portal</div>
      <h1>${esc(title)}</h1>
      <p class="meta">${esc(subtitle)} &bull; Generated ${esc(new Date().toLocaleString())}</p>
      <span class="pill">${rows.length} Record(s)</span>
    </div>
    <button class="btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  <table>
    <thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="footer">
    <span>Project Portal Academic Report</span>
    <span>Official System Export</span>
  </div>
</body>
</html>`);
  win.document.close();
}
