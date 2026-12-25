import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../api';
type Attachment = {
  canRemove?: boolean;
  dataGroup?: string;
  id: string;
  name: string;
  size: number;
  uploadedBy: string;
  uploadedById: string;
  uploadedAt: string;
};
/**
 * Provide workflow-object file controls. The API independently checks object visibility, edit locks, limits and downloads.
 */
export default function ObjectAttachments({
  projectId,
  nodeId,
  canEdit,
  canViewCommercial = false,
  onChanged,
}: {
  projectId: string;
  nodeId: string;
  canEdit: boolean;
  canViewCommercial?: boolean;
  onChanged: () => Promise<void>;
}) {
  const [files, setFiles] = useState<Attachment[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [loaded, setLoaded] = useState(false),
    [visibility, setVisibility] = useState('general'),
    [serverCanEdit, setServerCanEdit] = useState(false),
    [refresh, setRefresh] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const path =
    '/projects/' +
    encodeURIComponent(projectId) +
    '/objects/' +
    encodeURIComponent(nodeId) +
    '/attachments';
  useEffect(() => {
    let active = true;
    setLoaded(false);
    setError('');
    request<{ attachments: Attachment[]; canEdit: boolean }>(path)
      .then((r) => {
        if (active) {
          setFiles(r.attachments);
          setServerCanEdit(r.canEdit);
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [path, refresh]);
  async function upload(e: FormEvent) {
    e.preventDefault();
    const file = input.current?.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 2 * 1024 * 1024) {
      setError('Choose a file up to 2 MB');
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('File could not be read'));
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(file);
      });
      await request(path, {
        method: 'POST',
        body: JSON.stringify({ name: file.name, data, dataGroup: visibility }),
      });
      if (input.current) input.current.value = '';
      setRefresh((n) => n + 1);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(file: Attachment) {
    if (!window.confirm('Remove attachment ' + file.name + '?')) return;
    setBusy(true);
    setError('');
    try {
      await request(path + '/' + encodeURIComponent(file.id), { method: 'DELETE' });
      setRefresh((n) => n + 1);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="object-attachments" aria-label="Object attachments">
      <h3>Attachments</h3>
      <p className="muted">PDF, PNG, JPG, TXT or CSV · Up to 2 MB per file</p>
      {!loaded ? (
        <p>Loading attachments…</p>
      ) : files.length ? (
        <ul>
          {files.map((f) => (
            <li key={f.id}>
              <div>
                <a href={'/api' + path + '/' + encodeURIComponent(f.id)} download>
                  {f.name}
                </a>
                <small>
                  {f.dataGroup === 'commercial' ? 'Restricted commercial · ' : ''}
                  {Math.ceil(f.size / 1024)} KB · {f.uploadedBy} ·{' '}
                  {new Date(f.uploadedAt).toLocaleDateString()}
                </small>
              </div>
              {canEdit && serverCanEdit && f.canRemove && (
                <button type="button" disabled={busy} onClick={() => void remove(f)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No attachments on this object.</p>
      )}
      {canEdit && serverCanEdit ? (
        <form className="toolbar attachment-upload" onSubmit={(e) => void upload(e)}>
          <label>
            Attach file
            <input
              ref={input}
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
              disabled={busy}
            />
          </label>
          <label>
            Visibility
            <select
              aria-label="Attachment visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              disabled={busy}
            >
              <option value="general">Follow object permissions</option>
              {canViewCommercial && <option value="commercial">Restricted commercial</option>}
            </select>
          </label>
          <button disabled={busy}>Upload attachment</button>
        </form>
      ) : (
        <p className="muted">
          Attachments are read-only while this object is locked or your access is view-only.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
