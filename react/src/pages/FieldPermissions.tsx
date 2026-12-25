import { useEffect, useState } from 'react';
import { request } from '../api';
type Field = {
  id: string;
  label: string;
  section: string;
  dataGroup: string;
  permissions: Record<string, string>;
  financialLocked: boolean;
  publicMapping: boolean;
  projectField?: string;
};
type ObjectRule = {
  id: string;
  name: string;
  path: string;
  parent: string;
  permissions: Record<string, string>;
  fields: Field[];
};
type Catalog = {
  version: string;
  profiles: { id: string; name: string; financialAccess: boolean }[];
  workflows: { id: string; name: string; nodes: ObjectRule[] }[];
};
/**
 * Edit role/object/field policy with a version token.
 * Applying changed policy to existing snapshots is explicit; it must not replace their structure or saved values.
 */
export default function FieldPermissions({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [data, setData] = useState<Catalog | null>(null),
    [baseline, setBaseline] = useState<Catalog | null>(null),
    [workflowId, setWorkflowId] = useState(''),
    [mode, setMode] = useState<'fields' | 'objects'>('fields'),
    [objectId, setObjectId] = useState(''),
    [search, setSearch] = useState(''),
    [applyExisting, setApplyExisting] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    request<Catalog>('/field-config')
      .then((result) => {
        if (active) {
          setData(result);
          setBaseline(result);
          setWorkflowId(result.workflows[0]?.id || '');
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  const workflow = data?.workflows.find((w) => w.id === workflowId),
    original = baseline?.workflows.find((w) => w.id === workflowId);
  const changes: {
    nodeId: string;
    fieldId?: string;
    permissions: Record<string, string>;
    dataGroup?: string;
  }[] = [];
  for (const node of workflow?.nodes || []) {
    const old = original?.nodes.find((n) => n.id === node.id);
    if (JSON.stringify(node.permissions) !== JSON.stringify(old?.permissions))
      changes.push({ nodeId: node.id, permissions: node.permissions });
    for (const field of node.fields) {
      const prior = old?.fields.find((f) => f.id === field.id);
      if (
        JSON.stringify(field.permissions) !== JSON.stringify(prior?.permissions) ||
        field.dataGroup !== prior?.dataGroup
      )
        changes.push({
          nodeId: node.id,
          fieldId: field.id,
          permissions: field.permissions,
          dataGroup: field.financialLocked ? 'commercial' : field.dataGroup,
        });
    }
  }
  const dirty = changes.length > 0;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  function update(
    nodeId: string,
    fieldId: string | undefined,
    change: { permissions?: Record<string, string>; dataGroup?: string },
  ) {
    setMessage('');
    setData((current) =>
      current
        ? {
            ...current,
            workflows: current.workflows.map((w) =>
              w.id !== workflowId
                ? w
                : {
                    ...w,
                    nodes: w.nodes.map((n) =>
                      n.id !== nodeId
                        ? n
                        : fieldId === undefined
                          ? { ...n, permissions: change.permissions || n.permissions }
                          : {
                              ...n,
                              fields: n.fields.map((f) =>
                                f.id === fieldId ? { ...f, ...change } : f,
                              ),
                            },
                    ),
                  },
            ),
          }
        : current,
    );
  }
  function chooseWorkflow(id: string) {
    if (dirty && !window.confirm('Discard unsaved permission changes?')) return;
    setData(baseline);
    setWorkflowId(id);
    setObjectId('');
    setApplyExisting(false);
    setError('');
    setMessage('');
  }
  async function save() {
    if (!data) return;
    if (
      applyExisting &&
      !window.confirm(
        'Apply these access changes to matching objects and fields in existing projects as well as the template? Project data, order and sign-offs will be preserved.',
      )
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await request<Catalog & { affectedProjects: number; skippedTargets: number }>(
        '/field-config',
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: data.version,
            workflowId,
            changes,
            applyExisting,
          }),
        },
      );
      setData(result);
      setBaseline(result);
      setApplyExisting(false);
      setMessage(
        'Permissions saved' +
          (applyExisting
            ? ` · ${result.affectedProjects} existing projects updated${result.skippedTargets ? ' · ' + result.skippedTargets + ' unmatched targets skipped' : ''}`
            : ' · applies to new projects'),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    if (dirty && !window.confirm('Discard unsaved permission changes and reload?')) return;
    setBusy(true);
    setError('');
    try {
      const result = await request<Catalog>('/field-config');
      setData(result);
      setBaseline(result);
      setWorkflowId((current) =>
        result.workflows.some((w) => w.id === current) ? current : result.workflows[0]?.id || '',
      );
      setApplyExisting(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const nodeMap = new Map(workflow?.nodes.map((n) => [n.id, n]));
  function objectLevel(node: ObjectRule, profile: string) {
    let current: ObjectRule | undefined = node,
      rule = 'inherit';
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      const value = current.permissions[profile];
      if (value === 'hidden') return 'hidden';
      if (rule === 'inherit' && value) rule = value;
      current = nodeMap.get(current.parent);
    }
    return rule;
  }
  const rows = (workflow?.nodes || [])
    .filter((n) => !objectId || n.id === objectId)
    .flatMap<{ node: ObjectRule; field: Field | undefined }>((n) =>
      mode === 'objects'
        ? [{ node: n, field: undefined }]
        : n.fields.map((field) => ({ node: n, field })),
    )
    .filter(({ node, field }) =>
      (node.path + ' ' + (field?.label || '') + ' ' + (field?.section || ''))
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  return (
    <section className="panel field-permissions" aria-labelledby="field-permissions-title">
      <div className="toolbar">
        <div>
          <h2 id="field-permissions-title">Field permissions</h2>
          <p className="muted">
            Role Management controls application capabilities such as task assignment, pricing and
            exports. This matrix controls access inside workflow objects. Field access can restrict
            object access but cannot raise it; pricing protection, workflow locks and named-lead
            sign-off remain mandatory. Edit Projects controls register-level edits, not permission
            to complete tasks or approve objects.
          </p>
        </div>
        <button disabled={busy} onClick={() => void reload()}>
          Reload permissions
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!data ? (
        <p>Loading permission settings…</p>
      ) : (
        <>
          <div className="permission-filters">
            <label>
              Workflow
              <select
                aria-label="Permission workflow"
                disabled={busy}
                value={workflowId}
                onChange={(e) => chooseWorkflow(e.target.value)}
              >
                {data.workflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Object
              <select
                aria-label="Permission object"
                value={objectId}
                onChange={(e) => setObjectId(e.target.value)}
              >
                <option value="">All objects</option>
                {workflow?.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.path}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Search fields or objects
              <input
                aria-label="Search permission rows"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          <nav className="tabs" aria-label="Permission scope">
            <button
              aria-pressed={mode === 'fields'}
              className={mode === 'fields' ? 'selected' : ''}
              onClick={() => setMode('fields')}
            >
              Fields
            </button>
            <button
              aria-pressed={mode === 'objects'}
              className={mode === 'objects' ? 'selected' : ''}
              onClick={() => setMode('objects')}
            >
              Objects &amp; sign-off
            </button>
          </nav>
          <p className="field-help">
            {mode === 'fields'
              ? 'Inherit follows object access. View makes a field read-only; Edit permits changes only while the object is editable.'
              : 'Object rules inherit from their parent. Complete is for normal child completion; Approve is required for parents and approval objects. Only the assigned project manager or supervisor can complete or sign off.'}{' '}
            System Administrator access is protected. Use role cells to restrict mapped register
            fields; financial protection remains mandatory where applicable. Scroll sideways to see
            additional roles.
          </p>
          <div className="permission-matrix-scroll">
            <table
              className="permission-matrix"
              aria-label={mode === 'fields' ? 'Field role permissions' : 'Object role permissions'}
            >
              <thead>
                <tr>
                  <th scope="col">{mode === 'fields' ? 'Object / field' : 'Object'}</th>
                  {mode === 'fields' && <th scope="col">Data protection</th>}
                  {data.profiles.map((p) => (
                    <th scope="col" key={p.id}>
                      {p.name}
                      {p.id === 'prof-admin' && <small>Protected access</small>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ node, field }) => (
                  <tr key={node.id + ':' + (field?.id || 'object')}>
                    <th scope="row">
                      <small>{node.path}</small>
                      {field ? <strong>{field.label}</strong> : null}
                      {field?.section && <small>{field.section}</small>}
                    </th>
                    {field && (
                      <td>
                        <select
                          aria-label={'Protection for ' + node.path + ' / ' + field.label}
                          disabled={busy || field.financialLocked}
                          value={field.financialLocked ? 'commercial' : field.dataGroup}
                          onChange={(e) => update(node.id, field.id, { dataGroup: e.target.value })}
                        >
                          <option value="general">Follow object permissions</option>
                          <option value="commercial" disabled={field.publicMapping}>
                            Restricted commercial
                          </option>
                        </select>
                        {field.financialLocked && <small>Financial protection required</small>}
                      </td>
                    )}
                    {data.profiles.map((profile) => {
                      const target = field || node,
                        system = profile.id === 'prof-admin';
                      return (
                        <td key={profile.id}>
                          <select
                            aria-label={
                              profile.name +
                              ' access to ' +
                              node.path +
                              (field ? ' / ' + field.label : '')
                            }
                            disabled={busy || system}
                            value={
                              system
                                ? field
                                  ? 'edit'
                                  : 'approve'
                                : target.permissions[profile.id] || 'inherit'
                            }
                            onChange={(e) => {
                              const permissions = { ...target.permissions };
                              if (e.target.value === 'inherit') delete permissions[profile.id];
                              else permissions[profile.id] = e.target.value;
                              update(node.id, field?.id, { permissions });
                            }}
                          >
                            <option value="inherit">Inherit</option>
                            {(field
                              ? ['hidden', 'view', 'edit']
                              : ['hidden', 'view', 'edit', 'complete', 'approve']
                            ).map((level) => (
                              <option key={level} value={level}>
                                {level[0].toUpperCase() + level.slice(1)}
                              </option>
                            ))}
                          </select>
                          {field &&
                            (field.financialLocked || field.dataGroup === 'commercial') &&
                            !profile.financialAccess && <small>Hidden: no commercial access</small>}
                          {!system &&
                            !(
                              field &&
                              (field.financialLocked || field.dataGroup === 'commercial') &&
                              !profile.financialAccess
                            ) &&
                            objectLevel(node, profile.id) === 'hidden' && (
                              <small>Hidden by object access</small>
                            )}
                          {!system &&
                            field &&
                            field.permissions[profile.id] !== 'hidden' &&
                            objectLevel(node, profile.id) === 'view' && (
                              <small>Read-only: object access</small>
                            )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <p className="report-empty">
                No matching {mode === 'fields' ? 'fields' : 'objects'}. Add fields in the workflow
                designer or change the filters.
              </p>
            )}
          </div>
          <div className="permission-save">
            <label>
              <input
                type="checkbox"
                checked={applyExisting}
                disabled={busy || !dirty}
                onChange={(e) => setApplyExisting(e.target.checked)}
              />
              Also apply these access changes to matching objects and fields in existing projects
            </label>
            <p className="field-help">
              Unchecked: future projects only. Checked: existing project access is updated and
              audited; fields, values, order, hours and sign-off history are retained. Unmatched
              older fields are skipped.
            </p>
            <button className="primary" disabled={busy || !dirty} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save permissions'}
            </button>
            <span className="muted">
              {changes.length} changed {changes.length === 1 ? 'row' : 'rows'}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
