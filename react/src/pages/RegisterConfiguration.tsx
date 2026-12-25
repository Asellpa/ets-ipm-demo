import { useEffect, useState } from 'react';
import { request } from '../api';
export type RegisterField = { key: string; label: string; computed: boolean; restricted: boolean };
export type ProjectTypeTab = string;
export type RegisterConfig = {
  columns: string[];
  editable: string[];
  projectTypeOrder?: ProjectTypeTab[];
  actions?: string[];
};
/**
 * Configure register columns/actions and their edit affordances; these settings cannot grant underlying data permissions.
 */
export default function RegisterConfiguration({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [types, setTypes] = useState<{ id: string; name: string }[]>([]);
  const [fields, setFields] = useState<RegisterField[]>([]);
  const [config, setConfig] = useState<RegisterConfig>({ columns: [], editable: [] });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    request<{
      fields: RegisterField[];
      config: RegisterConfig;
      projectTypes: { id: string; name: string }[];
    }>('/register-config')
      .then((r) => {
        if (active) {
          setFields(r.fields);
          setTypes(r.projectTypes);
          const order = r.config.projectTypeOrder || ['all', 'commercial', 'eer'];
          setConfig({
            ...r.config,
            projectTypeOrder: [
              ...order,
              ...r.projectTypes
                .filter((t) => !order.some((id) => (id === 'eer' ? 'internal_eer' : id) === t.id))
                .map((t) => t.id),
            ],
          });
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="panel">
      <h2>Register configuration</h2>
      <p className="muted">
        Choose which fields appear in the project grid and which can be edited there. Role
        permissions still apply. Project is always visible and opens the project window. Edit its
        title in Overview or through Edit project. WBS, progress and hour totals are calculated.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <fieldset className="register-tab-order">
        <legend>Project type tab order</legend>
        <p className="muted">
          All projects is selected when the register opens. Set the display order below.
        </p>
        {(config.projectTypeOrder || ['all', 'commercial', 'eer']).map((id, index, list) => (
          <div className="toolbar" key={id}>
            <span>
              {id === 'all'
                ? 'All projects'
                : types.find((t) => t.id === (id === 'eer' ? 'internal_eer' : id))?.name || id}
            </span>
            <div className="button-group">
              <button
                type="button"
                disabled={busy || index === 0}
                aria-label={'Move ' + id + ' earlier'}
                onClick={() => {
                  const order = [...list];
                  [order[index - 1], order[index]] = [order[index], order[index - 1]];
                  setConfig((c) => ({ ...c, projectTypeOrder: order }));
                  onDirtyChange?.(true);
                }}
              >
                Move earlier
              </button>
              <button
                type="button"
                disabled={busy || index === list.length - 1}
                aria-label={'Move ' + id + ' later'}
                onClick={() => {
                  const order = [...list];
                  [order[index], order[index + 1]] = [order[index + 1], order[index]];
                  setConfig((c) => ({ ...c, projectTypeOrder: order }));
                  onDirtyChange?.(true);
                }}
              >
                Move later
              </button>
            </div>
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend>Project actions</legend>
        <p className="muted">
          Select a project title to open it. Choose which additional row actions are available; role
          permissions still apply.
        </p>
        {[
          ['tasks', 'Expand task summary'],
          ['edit', 'Edit project'],
        ].map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={(config.actions || ['tasks', 'edit']).includes(key)}
              onChange={(e) => {
                onDirtyChange?.(true);
                setConfig((c) => ({
                  ...c,
                  actions: e.target.checked
                    ? [...(c.actions || ['tasks', 'edit']), key]
                    : (c.actions || ['tasks', 'edit']).filter((k) => k !== key),
                }));
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <table>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Visible</th>
            <th scope="col">Editable in register</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((f) => (
            <tr key={f.key}>
              <td>
                {f.label}
                {f.restricted ? ' (restricted)' : ''}
              </td>
              <td>
                <input
                  aria-label={'Show ' + f.label}
                  type="checkbox"
                  disabled={busy || f.key === 'title'}
                  checked={config.columns.includes(f.key)}
                  onChange={(e) => {
                    onDirtyChange?.(true);
                    setConfig((c) => ({
                      ...c,
                      columns: e.target.checked
                        ? [...c.columns, f.key]
                        : c.columns.filter((k) => k !== f.key),
                      editable: e.target.checked
                        ? c.editable
                        : c.editable.filter((k) => k !== f.key),
                    }));
                  }}
                />
              </td>
              <td>
                <input
                  aria-label={'Edit ' + f.label}
                  type="checkbox"
                  disabled={
                    busy || f.key === 'title' || f.computed || !config.columns.includes(f.key)
                  }
                  checked={config.editable.includes(f.key)}
                  onChange={(e) => {
                    onDirtyChange?.(true);
                    setConfig((c) => ({
                      ...c,
                      editable: e.target.checked
                        ? [...c.editable, f.key]
                        : c.editable.filter((k) => k !== f.key),
                    }));
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        disabled={busy || !fields.length}
        onClick={async () => {
          setBusy(true);
          setError('');
          setMessage('');
          try {
            await request('/register-config', { method: 'PUT', body: JSON.stringify(config) });
            setMessage('Register configuration saved');
            onDirtyChange?.(false);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Save register configuration
      </button>
    </section>
  );
}
