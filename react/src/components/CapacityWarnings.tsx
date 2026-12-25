import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';
type Warning = {
  id: string;
  user: string;
  userId: string;
  workingDates: string[];
  timeZone: string;
  status: string;
  revision: number;
  stillOverbooked: boolean;
  canResolve: boolean;
  resolutionReason?: string;
  resolvedBy?: string;
  notes: { user: string; text: string; at: string }[];
};
/**
 * Show persistent capacity conflicts. Reading or ticking a checklist does not resolve them; the lead resolution is a separate API action.
 */
export default function CapacityWarnings({
  team = false,
  embedded = false,
}: {
  team?: boolean;
  embedded?: boolean;
}) {
  const [warnings, setWarnings] = useState<Warning[]>([]),
    [canManage, setCanManage] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notes, setNotes] = useState<Record<string, string>>({}),
    [reasons, setReasons] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const r = await request<{ warnings: Warning[]; canManage: boolean }>(
      '/capacity-warnings' + (team ? '?scope=team' : ''),
    );
    setWarnings(r.warnings);
    setCanManage(r.canManage);
  }, [team]);
  useEffect(() => {
    void load().catch((e) => setError(e.message));
    const timer = window.setInterval(() => {
      if (!document.hidden) void load().catch((e) => setError(e.message));
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);
  async function save(w: Warning, action: 'notes' | 'resolve') {
    setBusy(true);
    setError('');
    try {
      await request('/capacity-warnings/' + w.id + '/' + action, {
        method: 'POST',
        body: JSON.stringify({
          expectedRevision: w.revision,
          note: notes[w.id],
          reason: reasons[w.id],
        }),
      });
      setNotes((v) => ({ ...v, [w.id]: '' }));
      setReasons((v) => ({ ...v, [w.id]: '' }));
      await load();
    } catch (e) {
      setError((e as Error).message);
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const open = warnings.filter((w) => w.status === 'Open');
  if (embedded && !open.length && !error) return null;
  return (
    <section
      className="panel capacity-warnings"
      aria-label={team ? 'Staff capacity warnings' : 'My capacity warnings'}
    >
      <div className="toolbar">
        <h2>Capacity warnings{open.length ? ' (' + open.length + ')' : ''}</h2>
        <button disabled={busy} onClick={() => void load().catch((e) => setError(e.message))}>
          Refresh warnings
        </button>
      </div>
      <p className="muted">
        Checks the next 60 calendar days for three consecutive working days overbooked. A checklist
        tick or a read notification does not clear the warning. A lead must resolve the allocations
        and record a reason.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!open.length && <p>No open capacity warnings.</p>}
      {open.map((w) => (
        <article className="capacity-warning" key={w.id}>
          <h3>{team ? w.user : 'Your planned capacity needs review'}</h3>
          <p>
            First flagged working days: {w.workingDates.join(', ')} · {w.timeZone}
          </p>
          <p className="permission-note">
            {w.stillOverbooked
              ? 'Still overbooked. Ask a lead to review allocations in Resource Planning.'
              : 'The current plan is below the three-day threshold. Waiting for a lead to confirm resolution.'}
          </p>
          {w.notes.map((n, i) => (
            <p key={i}>
              <strong>{n.user}</strong> · {n.text}
            </p>
          ))}
          <div data-unsaved={notes[w.id] || reasons[w.id] ? 'true' : undefined}>
            <label>
              Blocker or progress note
              <textarea
                disabled={busy}
                aria-label={'Blocker note for ' + w.user}
                maxLength={2000}
                value={notes[w.id] || ''}
                onChange={(e) => setNotes((v) => ({ ...v, [w.id]: e.target.value }))}
              />
            </label>
            <button disabled={busy || !notes[w.id]?.trim()} onClick={() => void save(w, 'notes')}>
              Save blocker note
            </button>
            {team && canManage && (
              <>
                <label>
                  Resolution reason
                  <textarea
                    disabled={busy}
                    aria-label={'Resolution reason for ' + w.user}
                    maxLength={2000}
                    value={reasons[w.id] || ''}
                    onChange={(e) => setReasons((v) => ({ ...v, [w.id]: e.target.value }))}
                  />
                </label>
                <button
                  className="primary"
                  disabled={busy || !w.canResolve || !reasons[w.id]?.trim()}
                  onClick={() => void save(w, 'resolve')}
                >
                  Resolve warning for {w.user}
                </button>
              </>
            )}
          </div>
        </article>
      ))}
      {team && warnings.some((w) => w.status === 'Resolved') && (
        <details>
          <summary>Resolved warnings</summary>
          {warnings
            .filter((w) => w.status === 'Resolved')
            .map((w) => (
              <p key={w.id}>
                {w.user} · {w.resolvedBy} · {w.resolutionReason}
              </p>
            ))}
        </details>
      )}
    </section>
  );
}
