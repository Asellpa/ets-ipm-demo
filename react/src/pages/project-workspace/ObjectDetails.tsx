import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { request } from '../../api';
import ToneSelect from '../../components/ToneSelect';
import { canRecordTaskTime, isTaskAssignee } from '../../lib/task-access';
import { type Project, type Session } from '../../types/api';
import type { Instance, WorkNode } from '../../types/project-workspace';
import { TaskRow } from './TaskRow';

/**
 * Render schema-driven object fields and submit revision-checked saves/sign-offs.
 * Named-lead authority, prerequisites, financial protection and required work are still checked by the server.
 */
export function ObjectDetails({
  node,
  instance,
  project,
  data,
  onChange,
  onDirtyChange,
  onBusyChange,
  tools,
  links,
}: {
  node: WorkNode;
  instance: Instance;
  project: Project;
  data: Session;
  onChange: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  tools?: ReactNode;
  links: ReactNode;
}) {
  const [values, setValues] = useState(node.values || {});
  const previousValues = useRef(JSON.stringify(node.values || {}));
  useEffect(() => {
    const previous = previousValues.current;
    setValues((current) => (JSON.stringify(current) === previous ? node.values || {} : current));
    previousValues.current = JSON.stringify(node.values || {});
  }, [node.values]);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(false);
  const changed = Object.entries(values).some(([key, value]) => value !== node.values[key]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  const [taskTitle, setTaskTitle] = useState('');
  const [assignee, setAssignee] = useState('Unassigned');
  const [estimate, setEstimate] = useState(0);
  const [existing, setExisting] = useState('');
  const [taskDefaults, setTaskDefaults] = useState({ assignee, estimate });
  const dirty =
    changed ||
    !!comment.trim() ||
    !!taskTitle ||
    !!existing ||
    estimate !== taskDefaults.estimate ||
    assignee !== taskDefaults.assignee;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const review = !node.parent && /review|closure/i.test(node.name);
  const linked = data.tasks.filter((t) =>
    review ? t.projectId === project.id && Number(t.level || 3) >= 3 : node.tasks.includes(t.id),
  );
  const unlinked = data.tasks.filter(
    (t) => t.projectId === project.id && !t.workflowNodeId && Number(t.level || 3) >= 3,
  );
  async function mutate(action: string) {
    if (
      action === 'reopen' &&
      !window.confirm(
        'Reopen this object, its children, parents and dependent later work? Completed task records are retained.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await request(
        '/projects/' +
          encodeURIComponent(project.id) +
          '/workflow/nodes/' +
          encodeURIComponent(node.id),
        {
          method: 'PATCH',
          body: JSON.stringify({
            action,
            expectedRevision: instance.revision,
            ...(action === 'save'
              ? {
                  values: Object.fromEntries(
                    Object.entries(values).filter(
                      ([key, value]) =>
                        value !== node.values[key] &&
                        !(
                          project.clientId &&
                          node.fields.find((f) => f.id === key)?.projectField === 'clientFocal'
                        ),
                    ),
                  ),
                }
              : {}),
            comment,
          }),
        },
      );
      setComment('');
      setSaved(true);
      await onChange();
    } catch (e) {
      setError((e as Error).message);
      await onChange();
    } finally {
      setBusy(false);
    }
  }
  async function addTask(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          title: taskTitle,
          assignee,
          mhEstimate: estimate,
          workflowNodeId: node.id,
        }),
      });
      setTaskTitle('');
      setTaskDefaults({ assignee, estimate });
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function link() {
    if (!existing) return;
    setBusy(true);
    setError('');
    try {
      await request('/tasks/' + encodeURIComponent(existing), {
        method: 'PATCH',
        body: JSON.stringify({ workflowNodeId: node.id }),
      });
      setExisting('');
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const approval =
    ['approval', 'signoff'].includes(node.type) ||
    ['approval', 'signoff'].includes(node.completion);
  return (
    <section className="panel project-object" aria-label="Selected workflow object">
      <div className="toolbar">
        <div>
          <small>{node.parent ? 'Child object' : 'Parent stage'}</small>
          <h2 tabIndex={-1}>{node.name}</h2>
          {node.view !== 'hours' &&
            node.hours &&
            (node.hours.estimate > 0 || node.hours.actual > 0) && (
              <p>
                {node.hours.estimate} estimated / {node.hours.actual} actual hours · Includes
                descendant tasks once
              </p>
            )}
        </div>
        <span className={'object-status status-' + node.status.toLowerCase().replaceAll(' ', '-')}>
          {node.status}
        </span>
      </div>
      {links}
      {node.status === 'Pending' && (
        <p className="permission-note">
          Waiting for earlier objects to be signed off. Planning is available only with assignment
          and object edit access.
        </p>
      )}
      {node.status === 'In progress' && !node.canEdit && (
        <p className="permission-note">
          This object is read-only with your access profile. Assigned tasks may still allow status
          updates and time logging.
        </p>
      )}
      {node.blockers.length > 0 && node.status === 'In progress' && (
        <div className="object-blockers">
          <strong>Before completing this object</strong>
          <ul>
            {node.blockers.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {tools}
      {node.fields.length > 0 && (
        <form
          className="editor"
          onSubmit={(e) => {
            e.preventDefault();
            void mutate('save');
          }}
        >
          {node.fields
            .filter(
              (field) =>
                (field.required ||
                  !(
                    field.projectField === 'department' || /^ets\s*sub[ -]?dept$/i.test(field.label)
                  )) &&
                !(project.clientId && field.projectField === 'clientFocal'),
            )
            .map((field, index) => (
              <Fragment key={field.id}>
                {field.section !== node.fields[index - 1]?.section && field.section && (
                  <h3 className="object-field-section">{field.section}</h3>
                )}
                <label>
                  {field.label}
                  {field.required ? ' *' : ''}
                  {field.type === 'users' && (
                    <small className="field-help">
                      Select one or more people. Use Ctrl or Command to select multiple names.
                    </small>
                  )}
                  {field.projectField === 'client' && project.type === 'commercial' ? (
                    <select
                      aria-label={field.label}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={values[field.id] || ''}
                      onChange={(e) =>
                        setValues((current) => ({ ...current, [field.id]: e.target.value }))
                      }
                    >
                      <option value="">Select client…</option>
                      {values[field.id] &&
                        !(data.clients || []).some((c) => c.name === values[field.id]) && (
                          <option disabled value={values[field.id]}>
                            {values[field.id]} (saved name)
                          </option>
                        )}
                      {(data.clients || []).map((c) => (
                        <option key={c.id}>{c.name}</option>
                      ))}
                    </select>
                  ) : field.type === 'user' || field.type === 'users' ? (
                    <select
                      aria-label={field.label}
                      multiple={field.type === 'users'}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={
                        field.type === 'users'
                          ? (() => {
                              try {
                                return JSON.parse(values[field.id] || '[]') as string[];
                              } catch {
                                return [];
                              }
                            })()
                          : values[field.id] || ''
                      }
                      onChange={(e) =>
                        setValues((current) => ({
                          ...current,
                          [field.id]:
                            field.type === 'users'
                              ? JSON.stringify(Array.from(e.target.selectedOptions, (o) => o.value))
                              : e.target.value,
                        }))
                      }
                    >
                      {field.type === 'user' && <option value="">Select team member…</option>}
                      {data.users
                        .filter((u) => u.resourceEnabled !== false)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  ) : field.projectField === 'owner' ? (
                    <select
                      aria-label={field.label}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={values[field.id] || ''}
                      onChange={(e) =>
                        setValues((current) => ({ ...current, [field.id]: e.target.value }))
                      }
                    >
                      <option value="">Select owner…</option>
                      {values[field.id] && !data.users.some((u) => u.name === values[field.id]) && (
                        <option disabled value={values[field.id]}>
                          {values[field.id]} (unavailable)
                        </option>
                      )}
                      {data.users.map((u) => (
                        <option key={u.id} value={u.name}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      aria-label={field.label}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={values[field.id] || ''}
                      onChange={(e) =>
                        setValues((current) => ({ ...current, [field.id]: e.target.value }))
                      }
                    />
                  ) : field.type === 'select' ? (
                    <ToneSelect
                      kind={
                        field.projectField === 'priority'
                          ? 'priority'
                          : /status/i.test(field.label)
                            ? 'status'
                            : undefined
                      }
                      aria-label={field.label}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={values[field.id] || ''}
                      onChange={(e) =>
                        setValues((current) => ({ ...current, [field.id]: e.target.value }))
                      }
                    >
                      <option value="">Select…</option>
                      {field.options?.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </ToneSelect>
                  ) : field.type === 'checkbox' ? (
                    <input
                      aria-label={field.label}
                      type="checkbox"
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      checked={values[field.id] === 'true'}
                      onChange={(e) =>
                        setValues((current) => ({
                          ...current,
                          [field.id]: String(e.target.checked),
                        }))
                      }
                    />
                  ) : (
                    <input
                      aria-label={field.label}
                      type={field.type}
                      min={field.type === 'date' ? '1900-01-01' : field.min}
                      max={field.type === 'date' ? '2100-12-31' : undefined}
                      step={field.type === 'number' ? 'any' : undefined}
                      disabled={!node.canEdit || field.canEdit === false || busy}
                      value={values[field.id] || ''}
                      onChange={(e) =>
                        setValues((current) => ({ ...current, [field.id]: e.target.value }))
                      }
                    />
                  )}
                </label>
                {field.projectField === 'title' &&
                  field.type === 'text' &&
                  node.canEdit &&
                  field.canEdit !== false &&
                  !values[field.id] &&
                  project.title &&
                  project.title !== 'Untitled project' &&
                  project.fieldAccess?.title !== 'hidden' && (
                    <button
                      type="button"
                      className="reuse-title"
                      disabled={busy}
                      onClick={() =>
                        setValues((current) => ({ ...current, [field.id]: project.title }))
                      }
                    >
                      Use record name
                    </button>
                  )}
              </Fragment>
            ))}
          {node.canEdit && (
            <div className="form-actions">
              <button className="primary" disabled={busy || !changed}>
                Save object fields
              </button>
              {saved && !changed && <span role="status">Object fields saved</span>}
            </div>
          )}
        </form>
      )}
      {node.decision && <p role="status">Decision: {node.decision}</p>}
      {node.notificationSentAt && (
        <p role="status">
          In-app readiness notification recorded at{' '}
          {new Date(node.notificationSentAt).toLocaleString()}.
        </p>
      )}
      {node.signedOffBy && (
        <p>
          Signed off by {node.signedOffBy}
          {node.signedOffAt ? ' on ' + new Date(node.signedOffAt).toLocaleString() : ''}.
        </p>
      )}
      {node.view !== 'departments' && (linked.length > 0 || node.completion === 'tasks') && (
        <>
          {' '}
          {(linked.length > 0 ||
            ((node.canEdit || node.canPlan) && data.permissions.createTasks)) && (
            <h3>{review ? 'Project task hours and status' : 'Tasks for this object'}</h3>
          )}
          {linked.length
            ? linked.map((task) => (
                <TaskRow
                  key={task.id + ':' + task.status + ':' + task.mhActual}
                  task={task}
                  data={data}
                  parentBusy={busy}
                  canLog={canRecordTaskTime(task, data) && !busy}
                  canUpdate={
                    !task.workflowLocked &&
                    (!!data.permissions.assignTasks || isTaskAssignee(task, data))
                  }
                  onSaved={onChange}
                />
              ))
            : null}
          {!review && (node.canEdit || node.canPlan) && data.permissions.createTasks && (
            <details className="project-task-add">
              <summary>Add a task to this object</summary>
              <form className="editor" onSubmit={(e) => void addTask(e)}>
                <label>
                  Task title
                  <input
                    required
                    maxLength={200}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                </label>
                <label>
                  Assign to
                  <select
                    disabled={!data.permissions.assignTasks}
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                  >
                    <option>Unassigned</option>
                    {data.users
                      .filter((u) => u.resourceEnabled !== false)
                      .map((u) => (
                        <option key={u.id}>{u.name}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Estimated hours
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    value={estimate}
                    onChange={(e) => setEstimate(Number(e.target.value))}
                  />
                </label>
                <button disabled={busy || !taskTitle.trim()}>Create linked task</button>
              </form>
            </details>
          )}
          {(node.canEdit || node.canPlan) &&
            data.permissions.assignTasks &&
            unlinked.length > 0 && (
              <div className="project-link-task">
                <label>
                  Link an existing task
                  <select
                    aria-label="Link an existing task"
                    value={existing}
                    onChange={(e) => setExisting(e.target.value)}
                  >
                    <option value="">Choose a task</option>
                    {unlinked.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={busy || !existing} onClick={() => void link()}>
                  Link task
                </button>
              </div>
            )}
        </>
      )}
      {node.status === 'Completed' && !node.signedOffBy && (
        <p>
          Completed by {node.completedBy}{' '}
          {node.completedAt ? 'on ' + new Date(node.completedAt).toLocaleString() : ''}.
        </p>
      )}
      {node.status === 'In progress' && !node.canComplete && (
        <p className="muted">
          {node.requiresSignoff || approval
            ? 'The assigned manager or supervisor needs Approve access to sign off after the work is complete.'
            : 'The assigned manager or supervisor needs Complete access to finish this child.'}
        </p>
      )}
      {(node.canComplete || node.canReopen) && (
        <label className="project-comment">
          {node.canReopen
            ? 'Reason for reopening'
            : approval || node.requiresSignoff
              ? 'Approval / sign-off comment'
              : 'Completion comment (optional)'}
          <textarea
            aria-label="Workflow comment"
            maxLength={3000}
            value={comment}
            disabled={busy}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
      )}
      {node.canComplete && changed && (
        <p className="muted">Save object fields before completing this step.</p>
      )}
      <div className="form-actions">
        {node.canReopen && (
          <button disabled={busy || !comment.trim()} onClick={() => void mutate('reopen')}>
            Reopen object
          </button>
        )}
        {approval && node.canComplete && (
          <button disabled={busy || !comment.trim()} onClick={() => void mutate('reject')}>
            Reject
          </button>
        )}
        {(node.canComplete || (node.requiresSignoff && node.status !== 'Completed')) && (
          <button
            className="primary"
            disabled={
              busy ||
              !node.canComplete ||
              ((approval || node.requiresSignoff) && !comment.trim()) ||
              Object.entries(values).some(([key, value]) => value !== node.values[key])
            }
            onClick={() => void mutate(node.requiresSignoff ? 'signoff' : 'complete')}
          >
            {node.requiresSignoff
              ? 'Sign off parent'
              : approval
                ? 'Approve and complete'
                : 'Mark complete'}
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {node.history?.length > 0 && (
        <details className="object-history">
          <summary>Object history ({node.history.length})</summary>
          {node.history.map((entry, i) => (
            <p key={i}>
              <strong>{entry.action}</strong> · {entry.user} · {new Date(entry.at).toLocaleString()}
              {entry.comment && <span> — {entry.comment}</span>}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
