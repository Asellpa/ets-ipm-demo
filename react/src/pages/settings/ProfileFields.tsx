import { useEffect, useState } from 'react';
import { request } from '../../api';
import type { ProfileField } from '../../types/business-settings';

/**
 * Maintain private staff metadata definitions; these fields must never become credentials or permission flags.
 */
export function ProfileFields() {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [fields, setFields] = useState<ProfileField[]>([]),
    [version, setVersion] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  useEffect(() => {
    request<{ fields: ProfileField[]; version: string }>('/user-fields')
      .then((r) => {
        setFields(r.fields);
        setSaved(JSON.stringify(r.fields));
        setSavedIds(r.fields.map((f) => f.id));
        setVersion(r.version);
      })
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section
      data-unsaved={version && JSON.stringify(fields) !== saved ? 'true' : undefined}
      aria-busy={busy || !version}
      className="panel business-settings"
    >
      <h2>User profile fields</h2>
      <p className="muted">
        Private administrative details, such as a mobile data package. These fields never
        participate in authentication or permissions. Archive fields to retain saved values.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {fields.map((f, i) => (
        <fieldset disabled={busy || !version} key={f.id}>
          <label>
            Field label
            <input
              value={f.label}
              onChange={(e) =>
                setFields((v) => v.map((x, j) => (i === j ? { ...x, label: e.target.value } : x)))
              }
            />
          </label>
          <label>
            Field type
            <select
              disabled={savedIds.includes(f.id)}
              value={f.type}
              onChange={(e) =>
                setFields((v) =>
                  v.map((x, j) =>
                    i === j ? { ...x, type: e.target.value as ProfileField['type'] } : x,
                  ),
                )
              }
            >
              <option value="text">Text</option>
              <option value="date">Date</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={f.active}
              onChange={(e) =>
                setFields((v) =>
                  v.map((x, j) => (i === j ? { ...x, active: e.target.checked } : x)),
                )
              }
            />
            Active field
          </label>
        </fieldset>
      ))}
      <div className="form-actions">
        <button
          disabled={busy || !version}
          onClick={() =>
            setFields((v) => [
              ...v,
              { id: 'field-new-' + crypto.randomUUID(), label: '', type: 'text', active: true },
            ])
          }
        >
          + Add profile field
        </button>
        <button
          className="primary"
          disabled={busy || !version}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await request('/user-fields', {
                method: 'PUT',
                body: JSON.stringify({ fields, expectedVersion: version }),
              });
              const r = await request<{ fields: ProfileField[]; version: string }>('/user-fields');
              setFields(r.fields);
              setSaved(JSON.stringify(r.fields));
              setSavedIds(r.fields.map((f) => f.id));
              setVersion(r.version);
              setMessage('Profile fields saved');
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save profile fields
        </button>
      </div>
    </section>
  );
}
