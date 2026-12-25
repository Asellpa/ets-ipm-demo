import { useState, type FormEvent } from 'react';
import { request } from '../api';
import { localTimeZone, localToday } from '../calendar';
import { canApproveTaskTime, sessionUser } from '../lib/task-access';
import { type Session, type Task, type TimeEntry } from '../types/api';
import { Correction } from './time/Correction';

/**
 * Append dated work and display its correction history. Task completion and zero-hours approval remain separate server rules.
 */
export default function TimeLog({
  task,
  data,
  canLog = true,
  onSaved,
}: {
  task: Task;
  data?: Session;
  canLog?: boolean;
  onSaved: () => Promise<void>;
}) {
  const [date, setDate] = useState(localToday()),
    [hours, setHours] = useState(''),
    [description, setDescription] = useState(''),
    [reason, setReason] = useState('');
  const [zeroReason, setZeroReason] = useState('');
  const [entryId, setEntryId] = useState(() => crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [editing, setEditing] = useState<string | null>(null);
  const me = data ? sessionUser(data) : undefined;
  const lead = !!data && canApproveTaskTime(task, data);
  const locked =
    task.workflowLocked ||
    [
      'Completed',
      'Lost/Cancelled',
      'Not Required',
      'No-Go (Client)',
      'No-Go (DOA)',
      'Lost (DOA)',
    ].includes(task.status || '');
  const mayCorrect = (e: TimeEntry) =>
    !!(
      data?.permissions.updateActualMH &&
      !locked &&
      (e.userId === me?.id || lead || data.profile === 'System Administrator')
    );
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('/tasks/' + encodeURIComponent(task.id) + '/time-entries', {
        method: 'POST',
        body: JSON.stringify({
          entryId,
          date,
          hours: Number(hours),
          description,
          overrunReason: reason,
          timeZone: localTimeZone(),
          reason,
        }),
      });
      setHours('');
      setDescription('');
      setReason('');
      setEntryId(crypto.randomUUID());
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="object-history" aria-label={'Time log for ' + task.title}>
      <summary>Time log · {task.mhActual || 0} actual hours</summary>
      <p>
        {task.mhActual || 0} actual / {task.mhEstimate || 0} estimated hours · Variance:{' '}
        {(task.mhActual || 0) - (task.mhEstimate || 0)} h
      </p>
      {!!task.actualOpeningBalance && (
        <p className="muted">Opening balance from earlier records: {task.actualOpeningBalance} h</p>
      )}
      {data?.settings.taskCompletionRequiresTime !== false &&
        !task.timeEntries?.some((e) => e.hours > 0) &&
        !task.zeroHoursApproved && (
          <p className="permission-note">
            Completion requires recorded time or a lead-approved zero-hours reason.
          </p>
        )}
      {task.zeroHoursApproved && task.zeroHoursApproval && (
        <p className="permission-note">
          Zero hours approved by {task.zeroHoursApproval.approvedBy} ·{' '}
          {task.zeroHoursApproval.reason}
        </p>
      )}
      {lead &&
        !task.workflowLocked &&
        !['Not Required', 'Lost/Cancelled', 'No-Go (Client)', 'No-Go (DOA)', 'Lost (DOA)'].includes(
          task.status || '',
        ) &&
        Number(task.mhActual || 0) === 0 &&
        !task.zeroHoursApproved && (
          <form
            data-unsaved={zeroReason ? 'true' : undefined}
            className="editor"
            aria-label="Approve zero hours"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                await request('/tasks/' + task.id + '/zero-hours-approval', {
                  method: 'POST',
                  body: JSON.stringify({
                    expectedVersion: task.zeroHoursVersion,
                    reason: zeroReason,
                  }),
                });
                setZeroReason('');
                await onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Zero-hours reason
              <textarea
                required
                disabled={busy}
                maxLength={2000}
                value={zeroReason}
                onChange={(e) => setZeroReason(e.target.value)}
              />
            </label>
            <button disabled={busy || !zeroReason.trim()}>Approve zero hours</button>
          </form>
        )}
      {task.timeEntries?.map((e) => (
        <article className="time-entry" key={e.id}>
          <p>
            {e.date} · {e.user} · {e.hours} h {e.hours === 0 ? '(voided)' : ''} — {e.description}
            {e.recordedBy ? ' · Recorded by ' + e.recordedBy : ''}
            {e.approvalReason ? ' · Approved: ' + e.approvalReason : ''}
          </p>
          {mayCorrect(e) && (
            <button
              type="button"
              disabled={busy}
              aria-label={'Correct entry ' + e.id}
              onClick={() => setEditing(e.id)}
            >
              Correct entry
            </button>
          )}
          {e.corrections?.length ? (
            <details>
              <summary>Correction history ({e.corrections.length})</summary>
              {e.corrections.map((c) => (
                <p key={c.id}>
                  {c.from.date}, {c.from.hours} h → {c.to.date}, {c.to.hours} h · {c.user} ·{' '}
                  {new Date(c.at).toLocaleString()}
                  <br />
                  {c.reason}
                  <br />
                  <small>
                    Original: {c.from.description} · Corrected: {c.to.description}
                  </small>
                </p>
              ))}
            </details>
          ) : null}
          {editing === e.id && (
            <Correction
              key={e.id + ':' + (e.revision || 1)}
              task={task}
              entry={e}
              onSaved={onSaved}
              onClose={() => setEditing(null)}
            />
          )}
        </article>
      ))}
      {canLog && !locked && (
        <form
          data-unsaved={hours || description || reason ? 'true' : undefined}
          className="editor"
          onSubmit={(e) => void save(e)}
        >
          {data?.permissions.manageTime && task.assigneeId !== data.actorId && (
            <>
              <p className="muted">
                Recording time for {task.assignee}. Your identity and approval reason remain in the
                audit.
              </p>
              <label>
                Approval reason
                <input required value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            </>
          )}
          <label>
            Work date
            <input
              required
              type="date"
              min="1900-01-01"
              max={localToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Hours worked
            <input
              required
              type="number"
              min="0.01"
              max="24"
              step="0.01"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <label>
            Work description
            <input
              required
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          {Number(hours) + (task.mhActual || 0) > (task.mhEstimate || 0) && (
            <label>
              Overrun reason
              <input required value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <button disabled={busy}>Log time</button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {locked && (
        <p className="muted">
          Time entries are read-only until the task and its workflow object are reopened.
        </p>
      )}
    </details>
  );
}
