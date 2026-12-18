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

export function exportPrintPdf(title: string, subtitle: string, columns: string[], rows: Array<Array<string | number>>) {
  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) return;
  const tableRows = rows
    .map(
      (r) =>
        `<tr>${r
          .map((c) => `<td style="border:1px solid #D0C2D2;padding:8px 10px;font-size:12px;">${String(c ?? '')}</td>`)
          .join('')}</tr>`
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1F1A21; padding: 24px; }
    h1 { color: #681B91; margin: 0 0 4px 0; font-size: 20px; }
    p { color: #4D4351; margin: 0 0 16px 0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th { background: #F6EAF5; color: #30004A; text-align: left; padding: 8px 10px; border: 1px solid #D0C2D2; font-size: 12px; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <div>
      <h1>${title}</h1>
      <p>${subtitle} &bull; Generated ${new Date().toLocaleString()}</p>
    </div>
    <button onclick="window.print()" style="background:#681B91;color:#fff;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;">Print / Save PDF</button>
  </div>
  <table>
    <thead><tr>${columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
</body>
</html>`);
  win.document.close();
}
