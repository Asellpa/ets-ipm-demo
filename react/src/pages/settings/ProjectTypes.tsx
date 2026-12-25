import { useEffect, useState } from 'react';
import { request } from '../../api';
import type { ProjectType } from '../../types/business-settings';
import { compatibleWorkflows } from '../../workflow-catalog';

/**
 * Maintain register type names and compatible workflow defaults while retaining the access category of saved types.
 */
export function ProjectTypes() {
  const [saved, setSaved] = useState('');
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [types, setTypes] = useState<ProjectType[]>([]),
    [version, setVersion] = useState(''),
    [workflows, setWorkflows] = useState<{ id: string; name: string; projectType?: string }[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([
      request<{ types: ProjectType[]; version: string }>('/project-types'),
      request<{ workflows: typeof workflows }>('/workflow-templates'),
    ])
      .then(([a, b]) => {
        // A late duplicate load must not overwrite edits already made on this page.
        if (!active) return;
        setTypes(a.types);
        setSaved(JSON.stringify(a.types));
        setSavedIds(a.types.map((t) => t.id));
        setVersion(a.version);
        setWorkflows(b.workflows);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const update = (i: number, p: Partial<ProjectType>) =>
    setTypes((v) => v.map((x, j) => (i === j ? { ...x, ...p } : x)));
  return (
    <section
      data-unsaved={version && JSON.stringify(types) !== saved ? 'true' : undefined}
      aria-busy={busy || !version}
      className="panel business-settings"
    >
      <h2>Project types</h2>
      <p className="muted">
        Names appear as register tabs. Each type uses an existing workflow and retains its access
        category. Archive a type to stop new projects; existing records remain accessible.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {types.map((t, i) => (
        <fieldset disabled={busy || !version} key={t.id}>
          <legend>{t.name || 'New type'}</legend>
          <label>
            Type name
            <input
              aria-label={'Type name ' + (i + 1)}
              value={t.name}
              maxLength={80}
              onChange={(e) => update(i, { name: e.target.value })}
            />
          </label>
          <label>
            Access category
            <select
              aria-label={'Access category ' + (i + 1)}
              disabled={savedIds.includes(t.id)}
              value={t.kind}
              onChange={(e) =>
                update(i, { kind: e.target.value as ProjectType['kind'], workflowId: '' })
              }
            >
              <option value="commercial">Projects · commercial protection</option>
              <option value="internal_eer">Internal</option>
            </select>
          </label>
          <label>
            Default workflow
            <select
              aria-label={'Default workflow ' + (i + 1)}
              value={t.workflowId}
              onChange={(e) => update(i, { workflowId: e.target.value })}
            >
              <option value="">Choose workflow</option>
              {compatibleWorkflows(workflows, t.kind).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={t.active}
              onChange={(e) => update(i, { active: e.target.checked })}
            />
            Available for new projects
          </label>
        </fieldset>
      ))}
      <div className="form-actions">
        <button
          disabled={busy || !version}
          onClick={() =>
            setTypes((v) => [
              ...v,
              {
                id: 'type-' + crypto.randomUUID(),
                name: '',
                kind: 'commercial',
                workflowId: '',
                active: true,
              },
            ])
          }
        >
          + Add project type
        </button>
        <button
          className="primary"
          disabled={busy || !version}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await request('/project-types', {
                method: 'PUT',
                body: JSON.stringify({ types, expectedVersion: version }),
              });
              const r = await request<{ types: ProjectType[]; version: string }>('/project-types');
              setTypes(r.types);
              setSaved(JSON.stringify(r.types));
              setSavedIds(r.types.map((t) => t.id));
              setVersion(r.version);
              setMessage('Project types saved');
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save project types
        </button>
      </div>
    </section>
  );
}
