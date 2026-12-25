import { useState, type FormEvent } from 'react';
import { request } from '../../api';
import { localTimeZone, localToday } from '../../calendar';
import { type Task, type TimeEntry } from '../../types/api';

/**
 * Submit a reasoned correction against an expected entry revision instead of overwriting the original history.
 */
export function Correction({
  task,
  entry,
  onSaved,
  onClose,
}: {
  task: Task;
  entry: TimeEntry;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [date, setDate] = useState(entry.date),
    [hours, setHours] = useState(String(entry.hours)),
    [description, setDescription] = useState(entry.description),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [correctionId] = useState(() => crypto.randomUUID());
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request(
        '/tasks/' + encodeURIComponent(task.id) + '/time-entries/' + encodeURIComponent(entry.id),
        {
          method: 'PATCH',
          body: JSON.stringify({
            correctionId,
            expectedRevision: entry.revision || 1,
            date,
            hours: Number(hours),
            description,
            reason,
            timeZone: localTimeZone(),
          }),
        },
      );
      await onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="editor time-correction"
      onSubmit={(e) => void save(e)}
      aria-label="Correct time entry"
    >
      <h4>Correct time entry</h4>
      <p className="muted">
        The original values and your reason stay in the history. Enter 0 hours to void this entry.
      </p>
      <label>
        Corrected work date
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
        Corrected hours
        <input
          required
          type="number"
          min="0"
          max="24"
          step="0.01"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      <label>
        Corrected description
        <input
          required
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label>
        Correction reason
        <textarea
          required
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="toolbar">
        <button type="button" disabled={busy} onClick={onClose}>
          Cancel correction
        </button>
        <button disabled={busy}>Save correction</button>
      </div>
    </form>
  );
}
