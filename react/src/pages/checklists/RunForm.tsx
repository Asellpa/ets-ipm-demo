import { useEffect, useState } from 'react';
import { request } from '../../api';
import { ToneBadge } from '../../components/ToneBadge';
import type { Run } from '../../types/checklists';

/**
 * Edit one saved daily snapshot with optimistic revision checks and its original time zone.
 * Submitted records stay read-only unless the API explicitly permits a reasoned reopen.
 */
export function RunForm({ run, onSaved }: { run: Run; onSaved: () => Promise<void> }) {
  const [answers, setAnswers] = useState(run.answers),
    [notes, setNotes] = useState(run.notes),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (JSON.stringify(answers) === JSON.stringify(run.answers) && notes === run.notes) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [answers, notes, run.answers, run.notes]);
  const readonly = !run.canEdit || run.status === 'Submitted';
  const changed = JSON.stringify(answers) !== JSON.stringify(run.answers) || notes !== run.notes;
  async function update(action: string) {
    setBusy(true);
    setError('');
    try {
      await request(
        '/checklists/runs/' + run.id + '?timeZone=' + encodeURIComponent(run.timeZone),
        {
          method: 'PATCH',
          body: JSON.stringify({ action, expectedRevision: run.revision, answers, notes, reason }),
        },
      );
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      data-unsaved={changed}
      className="panel checklist-run"
      aria-label={run.name + ' checklist'}
    >
      <h3>{run.name}</h3>
      <div className="checklist-progress">
        <ToneBadge value={run.status} />
        <span>
          {run.items.filter((i) => answers[i.id]).length}/{run.items.length} items checked
        </span>
        {changed && <small>Unsaved changes</small>}
      </div>
      <p className="muted">
        {run.date} · {run.timeZone} · Template version {run.templateRevision}
      </p>
      {run.items.map((item) => (
        <label className="checklist-item" key={item.id}>
          <input
            type="checkbox"
            disabled={readonly || busy}
            checked={!!answers[item.id]}
            onChange={(e) => setAnswers((a) => ({ ...a, [item.id]: e.target.checked }))}
          />
          <span>
            {item.text}
            {item.required ? ' *' : ' (optional)'}
          </span>
        </label>
      ))}
      <p className="field-help">
        Keep restricted pricing and project documents in their protected project objects, not in
        checklist notes.
      </p>
      <label>
        Handover / checklist notes
        <textarea
          aria-label={'Notes for ' + run.name}
          maxLength={3000}
          disabled={readonly || busy}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!readonly ? (
        <div className="form-actions">
          <button disabled={busy || !changed} onClick={() => void update('save')}>
            Save draft
          </button>
          <button
            className="primary"
            disabled={busy || run.items.some((i) => i.required && !answers[i.id])}
            onClick={() => void update('submit')}
          >
            Submit checklist
          </button>
        </div>
      ) : (
        run.canReopen && (
          <details>
            <summary>Reopen submitted checklist</summary>
            <label>
              Reason
              <textarea
                aria-label={'Reopen reason for ' + run.name}
                value={reason}
                maxLength={1000}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button disabled={busy || !reason.trim()} onClick={() => void update('reopen')}>
              Reopen checklist
            </button>
          </details>
        )
      )}
      {run.submittedAt && (
        <p>
          Submitted by {run.user} at {new Date(run.submittedAt).toLocaleString()}.
        </p>
      )}
      {run.history.length > 0 && (
        <details>
          <summary>Checklist history ({run.history.length})</summary>
          {run.history.map((h, i) => (
            <p key={i}>
              {h.action} · {h.user} · {new Date(h.at).toLocaleString()}
              {h.reason ? ' · ' + h.reason : ''}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
