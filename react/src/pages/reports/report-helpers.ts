import type { Task } from '../../types/api';

export const number = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 1 });

export const hours = (tasks: Task[], key: 'mhEstimate' | 'mhActual') =>
  tasks.reduce((n, t) => n + (Number(t[key]) || 0), 0);

export const statusOf = (t: Task) => t.status || 'Not set';

/**
 * Build a UTF-8 CSV and prefix formula-leading string values before spreadsheet export.
 * This download uses the rows already filtered by the report workspace.
 */
export function csvDownload(filename: string, rows: unknown[][]) {
  const quote = (v: unknown) =>
    '"' +
    String(typeof v === 'string' && /^[=+@\t\r-]/.test(v) ? "'" + v : (v ?? '')).replaceAll(
      '"',
      '""',
    ) +
    '"';
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + rows.map((r) => r.map(quote).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
