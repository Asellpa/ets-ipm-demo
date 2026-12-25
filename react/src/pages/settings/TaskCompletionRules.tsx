import { useEffect, useState } from 'react';
import { request } from '../../api';

/**
 * Wait for the saved policy before enabling changes, then save against its version.
 * This avoids treating a placeholder checkbox as the loaded company rule.
 */
export function TaskCompletionRules() {
  const [required, setRequired] = useState(true),
    [saved, setSaved] = useState(true),
    [version, setVersion] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    request<{ required: boolean; version: string }>('/task-completion-policy')
      .then((r) => {
        if (!active) return;
        setRequired(r.required);
        setSaved(r.required);
        setVersion(r.version);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  if (!version)
    return (
      <section className="panel business-settings" aria-busy={!error}>
        <h2>Task completion rules</h2>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : (
          <p role="status">Loading task completion rules…</p>
        )}
      </section>
    );
  return (
    <section
      aria-busy={busy || !version}
      className="panel business-settings"
      data-unsaved={version && saved !== required ? 'true' : undefined}
    >
      <h2>Task completion rules</h2>
      <p className="muted">
        Required by default. Existing completed history is retained; the rule is checked when an
        individual task is created as Completed or moves to Completed. Workflows and sign-off
        permissions still apply.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <label>
        <input
          type="checkbox"
          disabled={busy || !version}
          checked={required}
          onChange={(e) => setRequired(e.target.checked)}
        />
        Require recorded hours or a lead-approved zero-hours reason before completing a task
      </label>
      <button
        className="primary"
        disabled={busy || !version}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await request('/task-completion-policy', {
              method: 'PUT',
              body: JSON.stringify({ required, expectedVersion: version }),
            });
            const r = await request<{ required: boolean; version: string }>(
              '/task-completion-policy',
            );
            setRequired(r.required);
            setSaved(r.required);
            setVersion(r.version);
            setMessage('Task completion rules saved');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Save completion rules
      </button>
    </section>
  );
}
