import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../api';
import { departmentName, departments } from '../project-utils';
import { type Project, type Task } from '../types/api';
/**
 * Add or remove a department through the domain API; task moves and locked-work protection are validated there.
 */
export default function DepartmentDialog({
  project,
  packages,
  removing,
  onClose,
  onSaved,
}: {
  project: Project;
  packages: Task[];
  removing?: { task: Task; count: number };
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [choice, setChoice] = useState(''),
    [custom, setCustom] = useState(''),
    [destination, setDestination] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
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
      if (removing)
        await request('/work-packages/' + encodeURIComponent(removing.task.id), {
          method: 'DELETE',
          body: JSON.stringify({ moveToId: destination }),
        });
      else
        await request('/work-packages', {
          method: 'POST',
          body: JSON.stringify({
            projectId: project.id,
            title: choice === 'custom' ? custom.trim() : choice,
          }),
        });
      await onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const available = departments.filter(
    (d) => !packages.some((p) => departmentName(p.title).toLowerCase() === d.toLowerCase()),
  );
  return (
    <dialog
      ref={ref}
      className="profile-dialog department-dialog"
      aria-labelledby="department-dialog-title"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        e.stopPropagation();
        if (!busy) onClose();
      }}
    >
      <form className="editor" onSubmit={(e) => void save(e)}>
        <h2 id="department-dialog-title">{removing ? 'Remove department' : 'Add department'}</h2>
        {removing ? (
          <>
            <p>{removing.task.title}</p>
            <p className="muted">
              {removing.count
                ? `${removing.count} task records will be preserved with their owners, hours and history.`
                : 'This department has no tasks.'}
            </p>
            {removing.count > 0 && (
              <label>
                Move tasks to
                <select
                  aria-label="Move department tasks to"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                >
                  <option value="">Ungrouped tasks in this project</option>
                  {packages
                    .filter((p) => p.id !== removing.task.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <>
            <p className="muted">
              Choose a department for this project. Tasks are added separately.
            </p>
            <label>
              Department
              <select
                aria-label="Department to add"
                required
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">Choose a department…</option>
                {available.map((d) => (
                  <option key={d}>{d}</option>
                ))}
                <option value="custom">Other / custom department</option>
              </select>
            </label>
            {choice === 'custom' && (
              <label>
                Department name
                <input
                  required
                  maxLength={120}
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="toolbar">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className={removing ? 'danger' : 'primary'}
            disabled={busy || (!removing && (!choice || (choice === 'custom' && !custom.trim())))}
          >
            {removing ? 'Remove department' : 'Add department'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
