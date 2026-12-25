import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../../api';
import { type Session } from '../../types/api';

/**
 * Record an authorised leave adjustment without treating it as a task time entry.
 */
export function LeaveDialog({
  data,
  initial,
  onClose,
  onSave,
}: {
  data: Session;
  initial: { user: string; date: string };
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [user, setUser] = useState(
    initial.user || data.users.find((u) => u.resourceEnabled !== false)?.name || '',
  );
  const [date, setDate] = useState(initial.date);
  const [type, setType] = useState('Leave');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('/leave', { method: 'POST', body: JSON.stringify({ user, date, type, note }) });
      await onSave();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="profile-dialog leave-dialog"
      aria-labelledby="leave-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form className="editor" onSubmit={(e) => void save(e)}>
        <h2 id="leave-title">Record leave</h2>
        <p className="muted">
          A full day of leave, training or unavailability removes that day’s capacity. Existing
          tasks stay booked so conflicts remain visible.
        </p>
        <label>
          Team member
          <select
            aria-label="Team member"
            required
            disabled={busy}
            value={user}
            onChange={(e) => setUser(e.target.value)}
          >
            {data.users
              .filter((u) => u.active !== false && u.resourceEnabled !== false)
              .map((u) => (
                <option key={u.id}>{u.name}</option>
              ))}
          </select>
        </label>
        <label>
          Leave date
          <input
            required
            disabled={busy}
            type="date"
            min="1900-01-01"
            max="2100-12-31"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Leave type
          <select
            aria-label="Leave type"
            disabled={busy}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {['Leave', 'Sick leave', 'Training', 'Unavailable'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Note
          <input disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="profile-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !user}>
            Save leave
          </button>
        </div>
      </form>
    </dialog>
  );
}
