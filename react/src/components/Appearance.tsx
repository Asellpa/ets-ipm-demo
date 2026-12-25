import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { type Session } from '../types/api';
import type { AppearanceMode } from '../types/appearance';

/**
 * Edit the current user's appearance preference while retaining save failures and the previous saved choice.
 */
export default function Appearance({
  data,
  onRefresh,
  open,
  onClose,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
  open: boolean;
  onClose: () => void;
}) {
  const [pending, setPending] = useState<AppearanceMode | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const mode = data.preferences?.appearance || 'system';
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  async function choose(appearance: AppearanceMode) {
    setPending(appearance);
    setBusy(true);
    setError('');
    try {
      await request('/preferences', { method: 'PATCH', body: JSON.stringify({ appearance }) });
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(null);
      setBusy(false);
    }
  }
  return (
    <>
      {open && (
        <dialog
          ref={dialog}
          className="appearance-dialog"
          aria-labelledby="appearance-title"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) {
              dialog.current?.close();
              onClose();
            }
          }}
        >
          <div className="toolbar">
            <h2 id="appearance-title">Preferences</h2>
            <button
              aria-label="Close preferences"
              disabled={busy}
              onClick={() => {
                dialog.current?.close();
                onClose();
              }}
            >
              ×
            </button>
          </div>
          <fieldset disabled={busy}>
            <legend>Appearance</legend>
            <p className="muted">
              Saved to your account. Your choice applies across the application.
            </p>
            <div className="appearance-options">
              {(
                [
                  ['light', 'Light', 'Bright surfaces and navy text.'],
                  ['dark', 'Dark', 'Dark surfaces with softer contrast.'],
                  ['system', 'Device', 'Follow your device’s appearance.'],
                ] as const
              ).map(([value, label, description]) => (
                <label key={value} className="appearance-option">
                  <input
                    type="radio"
                    name="appearance"
                    value={value}
                    checked={(pending || mode) === value}
                    onChange={() => void choose(value)}
                  />
                  <span>
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {busy && <p role="status">Saving appearance…</p>}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </dialog>
      )}
    </>
  );
}
