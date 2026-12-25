/**
 * Parse the supported quoted CSV format for preview. Server import validation still decides which rows can be saved.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('Unclosed CSV quote');
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);
  const head = rows.shift()?.map((h) => h.replace(/^\uFEFF/, '').trim()) || [];
  if (!head.includes('WBS') || !head.includes('Level'))
    throw Error('Tracker CSV requires WBS and Level headers');
  if (new Set(head).size !== head.length) throw Error('Duplicate CSV headers');
  return rows.map((r, i) => {
    if (r.length !== head.length) throw Error('Column count differs on row ' + (i + 2));
    return Object.fromEntries(head.map((h, n) => [h, r[n]]));
  });
}
