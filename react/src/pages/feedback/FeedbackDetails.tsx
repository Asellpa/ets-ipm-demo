import { useEffect, useRef, useState } from 'react';
import { request } from '../../api';
import type { Feedback } from '../../types/feedback';

/**
 * Display a feedback record and offer moderation only when the response permits it.
 */
export function FeedbackDetails({
  item,
  canManage,
  onSaved,
  onClose,
}: {
  item: Feedback;
  canManage: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState(item.status);
  const [note, setNote] = useState(item.adminNote);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="profile-dialog feedback-dialog"
      aria-labelledby="feedback-detail-title"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="toolbar">
        <h2 id="feedback-detail-title">Feedback details</h2>
        <button disabled={busy} onClick={onClose} aria-label="Close feedback details">
          ×
        </button>
      </div>
      <p className="muted">
        {item.id} · {item.type} · {item.createdBy} · {new Date(item.createdAt).toLocaleString()}
      </p>
      <p className="muted">
        Page: {item.page} · Server version: {item.serverVersion}
      </p>
      <h3>Description</h3>
      <p className="feedback-text">{item.description}</p>
      {item.expected && (
        <>
          <h3>Expected result</h3>
          <p className="feedback-text">{item.expected}</p>
        </>
      )}
      {item.hasScreenshot && (
        <details>
          <summary>View screenshot</summary>
          <img
            className="feedback-screenshot"
            alt="User-attached feedback screenshot"
            src={'/api/feedback/' + encodeURIComponent(item.id) + '/screenshot'}
          />
        </details>
      )}
      {canManage ? (
        <form
          className="editor"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await request('/feedback/' + encodeURIComponent(item.id), {
                method: 'PATCH',
                body: JSON.stringify({ status, adminNote: note }),
              });
              await onSaved();
              onClose();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Feedback status
            <select
              aria-label="Feedback status"
              disabled={busy}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {['New', 'In progress', 'Resolved'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Reviewer note
            <textarea
              rows={3}
              maxLength={3000}
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <p className="muted">
            Reviewer notes are visible to the person who submitted the feedback.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            Save feedback update
          </button>
        </form>
      ) : (
        <>
          <p>
            Status: <strong>{item.status}</strong>
          </p>
          {item.adminNote && <p className="feedback-text">Reviewer note: {item.adminNote}</p>}
        </>
      )}
    </dialog>
  );
}
