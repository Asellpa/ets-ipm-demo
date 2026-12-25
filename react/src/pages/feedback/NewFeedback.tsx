import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../../api';

/**
 * Collect a feedback draft and optional screenshot; the server derives author/status and validates file content.
 */
export function NewFeedback({ page, onClose }: { page: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState('Bug');
  const [description, setDescription] = useState('');
  const [expected, setExpected] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState('');
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      let screenshot;
      if (file) {
        if (file.size > 1048576 || !['image/png', 'image/jpeg'].includes(file.type))
          throw Error('Choose a PNG or JPEG screenshot up to 1 MB');
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        screenshot = { mime: file.type, data: btoa(binary) };
      }
      const result = await request<{ id: string }>('/feedback', {
        method: 'POST',
        body: JSON.stringify({ type, description, expected, page, screenshot }),
      });
      setReference(result.id);
      window.dispatchEvent(new Event('feedback-submitted'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="profile-dialog feedback-dialog"
      aria-labelledby="feedback-title"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="toolbar">
        <h2 id="feedback-title">Send feedback</h2>
        <button disabled={busy} onClick={onClose} aria-label="Close feedback">
          ×
        </button>
      </div>
      {reference ? (
        <div role="status">
          <h3>Feedback saved</h3>
          <p>Reference: {reference}</p>
          <p>You can follow its status under Feedback in the sidebar.</p>
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="editor" onSubmit={(e) => void submit(e)}>
          <p className="muted">
            Current page: {page}. Your name, submission time and server version are recorded
            automatically.
          </p>
          <label>
            Feedback type
            <select
              aria-label="Feedback type"
              disabled={busy}
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {['Bug', 'Suggestion', 'Question'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Description
            <textarea
              autoFocus
              required
              minLength={5}
              maxLength={5000}
              rows={5}
              disabled={busy}
              placeholder="What happened? What would you like improved?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            Expected result (optional)
            <textarea
              rows={3}
              maxLength={2000}
              disabled={busy}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </label>
          <label>
            Screenshot (optional)
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setError('');
              }}
            />
          </label>
          <p className="muted">
            PNG/JPEG up to 1 MB. Check screenshots for sensitive information before attaching.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="profile-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy || description.trim().length < 5}>
              {busy ? 'Sending…' : 'Submit feedback'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
