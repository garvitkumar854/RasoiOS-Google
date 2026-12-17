/** Spreadsheets run cells that start with these characters as formulas, so they are made plain text. */
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** columns: { 'Heading in the file': (row) => value } */
export function downloadCsv<T>(name: string, rows: T[], columns: Record<string, (row: T) => unknown>) {
  const lines = [Object.keys(columns), ...rows.map((r) => Object.values(columns).map((get) => get(r)))];
  // The first character tells Excel the file is UTF-8, so Hindi names and ₹ show correctly.
  downloadBlob(new Blob(['\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
}
