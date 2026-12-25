import { useState } from 'react';
import { request } from '../api';
import { parseCsv } from '../lib/csv';

/**
 * Preview parsed CSV before asking the server to append validated tracker records.
 */
export default function ImportTracker({ onImported }: { onImported: () => Promise<void> }) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <h2>Import tracker CSV</h2>
      <p>
        Append tracker records using WBS and Level (1 project, 2 department, 3 task). Existing WBS
        records are skipped. Preview the rows before importing.
      </p>
      <label>
        Tracker CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            setError('');
            setRows([]);
            setMessage('');
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 4000000) {
              setError('CSV must be below 4 MB');
              return;
            }
            try {
              setRows(parseCsv(await file.text()));
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {rows.length > 0 && (
        <>
          <p>{rows.length} rows ready. First 10 shown:</p>
          <table>
            <thead>
              <tr>
                {Object.keys(rows[0]).map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r, i) => (
                <tr key={i}>
                  {Object.entries(r).map(([k, v]) => (
                    <td key={k}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                const result = await request<{ projectsAdded: number; tasksAdded: number }>(
                  '/import',
                  { method: 'POST', body: JSON.stringify({ rows }) },
                );
                await onImported();
                setMessage(
                  `Imported ${result.projectsAdded} projects and ${result.tasksAdded} tasks / packages`,
                );
                setRows([]);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Import {rows.length} rows
          </button>
        </>
      )}
    </section>
  );
}
