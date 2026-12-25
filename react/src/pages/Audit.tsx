import { useState } from 'react';
import SecurityEvents from '../components/SecurityEvents';
import type { Session } from '../types/api';
type Entry = {
  id: string;
  ts: string;
  user: string;
  text: string;
  entityType?: string;
  projectId?: string;
  changes?: { field: string; from: unknown; to: unknown }[];
};
/**
 * Browse permission-filtered activity and, for Sysadmin, the separate private security-event stream.
 */
export default function Audit({ data }: { data: Session }) {
  const [view, setView] = useState<'activity' | 'security'>('activity');
  const canReadSecurity = data.users.find((u) => u.id === data.actorId)?.profileId === 'prof-admin';
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rows = (data.audit as Entry[]).filter(
    (a) =>
      (!search ||
        `${a.user} ${a.text} ${a.entityType}`.toLowerCase().includes(search.toLowerCase())) &&
      (!from || a.ts.slice(0, 10) >= from) &&
      (!to || a.ts.slice(0, 10) <= to),
  );
  return (
    <>
      {canReadSecurity && (
        <nav className="tabs toolbar audit-view-tabs" aria-label="Audit views">
          <button aria-pressed={view === 'activity'} onClick={() => setView('activity')}>
            Activity history
          </button>
          <button aria-pressed={view === 'security'} onClick={() => setView('security')}>
            Security events
          </button>
        </nav>
      )}
      {canReadSecurity && view === 'security' ? (
        <SecurityEvents />
      ) : (
        <section className="panel">
          <h2>Audit history</h2>
          <div className="toolbar">
            <label>
              Search audit
              <input value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <label>
              From date
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              To date
              <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">User</th>
                <th scope="col">Action / changes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.ts).toLocaleString()}</td>
                  <td>{a.user}</td>
                  <td>
                    {a.text}
                    {a.changes?.length ? (
                      <details>
                        <summary>Changed fields</summary>
                        {a.changes.map((c) => (
                          <p key={c.field}>
                            {c.field}: {JSON.stringify(c.from)} → {JSON.stringify(c.to)}
                          </p>
                        ))}
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p>No matching audit events.</p>}
        </section>
      )}
    </>
  );
}
