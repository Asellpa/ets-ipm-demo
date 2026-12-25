import { useEffect, useState } from 'react';
import { request } from '../../api';

/**
 * Edit the company calendar with a version token; obsolete effect responses must not overwrite a newer draft.
 */
export function WorkCalendar({ onSaved }: { onSaved?: () => Promise<void> } = {}) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [c, setC] = useState({
      timeZone: 'Asia/Dubai',
      workingDays: [1, 2, 3, 4, 5],
      reserveHours: 1,
      holidays: [] as string[],
    }),
    [version, setVersion] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    request<{ calendar: typeof c; version: string }>('/work-calendar')
      .then((r) => {
        if (!active) return;
        setC(r.calendar);
        setSaved(JSON.stringify(r.calendar));
        setVersion(r.version);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section
      data-unsaved={version && JSON.stringify(c) !== saved ? 'true' : undefined}
      aria-busy={busy || !version}
      className="panel business-settings"
    >
      <h2>Working calendar</h2>
      <p className="muted">
        Confirm the company’s actual work week and holidays. Public-holiday dates are not assumed.
        Reserve reduces available task capacity without recording actual time.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <label>
        Time zone
        <input
          disabled={busy || !version}
          value={c.timeZone}
          onChange={(e) => setC({ ...c, timeZone: e.target.value })}
        />
      </label>
      <fieldset disabled={busy || !version}>
        <legend>Working days</legend>
        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
          (d, i) => (
            <label key={d}>
              <input
                type="checkbox"
                checked={c.workingDays.includes(i)}
                onChange={(e) =>
                  setC({
                    ...c,
                    workingDays: e.target.checked
                      ? [...c.workingDays, i]
                      : c.workingDays.filter((x) => x !== i),
                  })
                }
              />
              {d}
            </label>
          ),
        )}
      </fieldset>
      <label>
        Daily reserve hours
        <input
          disabled={busy || !version}
          type="number"
          min="0"
          max="23"
          step="0.25"
          value={c.reserveHours}
          onChange={(e) => setC({ ...c, reserveHours: Number(e.target.value) })}
        />
      </label>
      <label>
        Holiday dates (one YYYY-MM-DD per line)
        <textarea
          disabled={busy || !version}
          value={c.holidays.join('\n')}
          onChange={(e) => setC({ ...c, holidays: e.target.value.split('\n') })}
        />
      </label>
      <button
        className="primary"
        disabled={busy || !version}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await request('/work-calendar', {
              method: 'PUT',
              body: JSON.stringify({
                calendar: { ...c, holidays: c.holidays.filter(Boolean) },
                expectedVersion: version,
              }),
            });
            const r = await request<{ calendar: typeof c; version: string }>('/work-calendar');
            setC(r.calendar);
            setSaved(JSON.stringify(r.calendar));
            setVersion(r.version);
            setMessage('Working calendar saved');
            await onSaved?.();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Save working calendar
      </button>
    </section>
  );
}
