import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';
import { useLocalBack } from '../components/page-back';
import { AddWorkMenu } from '../components/AddWorkMenu';
import TimeLog from '../components/TimeLog';
import { ToneBadge } from '../components/ToneBadge';
import ToneSelect from '../components/ToneSelect';
import { canRecordTaskTime, isTaskAssignee, sessionUser } from '../lib/task-access';
import { localToday } from '../calendar';
import { isOpenTask, progress, taskStatuses } from '../project-utils';
import { type Session, type Task } from '../types/api';
import DepartmentDialog from './DepartmentDialog';

type WorkflowNode = {
  id: string;
  name: string;
  view?: string;
  status: string;
  canEdit: boolean;
  canPlan?: boolean;
};
function defaultNode(nodes: WorkflowNode[], saved?: string) {
  return (
    saved ||
    nodes.find((n) => n.view === 'departments' && (n.canEdit || n.canPlan))?.id ||
    nodes.find((n) => n.canEdit || n.canPlan)?.id ||
    ''
  );
}

function taskFields(task?: Task | null) {
  return {
    title: task?.title || '',
    assignee: task?.assignee || 'Unassigned',
    status: task?.status || 'To Do',
    estimate: Number(task?.mhEstimate || 0),
    actual: Number(task?.mhActual || 0),
    startDate: task?.startDate || '',
    dueDate: task?.dueDate || '',
    flag: String(task?.flag || ''),
    flagReason: String(task?.flagReason || ''),
    dependency: String(task?.dependency || ''),
  };
}

/**
 * Share task execution/detail controls between My Work and the selected project.
 * Planning against future objects does not unlock their status changes or actual-time recording.
 */
export default function Tasks({
  data,
  onRefresh,
  onlyMine = false,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
  onlyMine?: boolean;
}) {
  const [workflowNodeId, setWorkflowNodeId] = useState('');
  const [flowReady, setFlowReady] = useState(false);
  const [hasWorkflow, setHasWorkflow] = useState(false);
  const [workflowNodes, setWorkflowNodes] = useState<WorkflowNode[]>([]);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [detail, setDetail] = useState<Task | null>(null);
  const [comment, setComment] = useState('');
  const [projectId, setProjectId] = useState(data.projects[0]?.id || '');
  const [editing, setEditing] = useState<Task | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('Unassigned');
  const [status, setStatus] = useState('To Do');
  const [estimate, setEstimate] = useState(0);
  const [actual, setActual] = useState(0);
  const [parentWbs, setParentWbs] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [departmentDialog, setDepartmentDialog] = useState(false);
  const [removing, setRemoving] = useState<Task | null>(null);
  const [workPackage, setWorkPackage] = useState(false);
  const [flag, setFlag] = useState('');
  const [flagReason, setFlagReason] = useState('');
  const [dependency, setDependency] = useState('');
  const selectedProjectId = data.projects.some((p) => p.id === projectId)
    ? projectId
    : data.projects[0]?.id || '';
  const tasks = data.tasks.filter((t) =>
    onlyMine
      ? isTaskAssignee(t, data) && Number(t.level || 3) >= 3
      : t.projectId === selectedProjectId,
  );
  const project = data.projects.find((p) => p.id === selectedProjectId);
  const editingId = editing?.id;
  const editingNodeId = editing?.workflowNodeId;
  // My Work spans projects, so an existing task supplies its own project.
  const editorProjectId = editing?.projectId || selectedProjectId;
  const timeRequired = data.settings.taskCompletionRequiresTime !== false;
  const editorOpen = editing !== undefined;
  const fields = {
    title,
    assignee,
    status,
    estimate,
    actual,
    startDate,
    dueDate,
    flag,
    flagReason,
    dependency,
  };
  const initial = taskFields(editing);
  // A save already under way must not prompt as if the edits were abandoned.
  const dirty =
    !saving &&
    editorOpen &&
    (!!parentWbs ||
      (flowReady && workflowNodeId !== defaultNode(workflowNodes, editingNodeId)) ||
      (Object.keys(fields) as (keyof typeof fields)[]).some((key) => fields[key] !== initial[key]));
  function closeDetail() {
    setDetail(null);
    setComment('');
  }
  useLocalBack(editorOpen ? () => setEditing(undefined) : detail ? closeDetail : undefined, {
    blocked: busy,
    keepDraft: editorOpen && !dirty,
  });
  useEffect(() => {
    if (!editorOpen) return;
    let active = true;
    setFlowReady(false);
    request<{ workflow: { nodes: typeof workflowNodes } | null }>(
      '/projects/' + editorProjectId + '/workflow',
    )
      .then((r) => {
        if (!active) return;
        const nodes = r.workflow?.nodes || [];
        setHasWorkflow(!!r.workflow);
        setWorkflowNodes(nodes);
        setWorkflowNodeId(defaultNode(nodes, editingNodeId));
        setFlowReady(true);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [editorProjectId, editingId, editingNodeId, editorOpen]);
  const plannedOnly =
    (!editing || workflowNodeId !== editingNodeId) &&
    !!workflowNodes.find((n) => n.id === workflowNodeId && !n.canEdit);
  function edit(t?: Task) {
    const values = taskFields(t);
    setWorkPackage(false);
    setStartDate(values.startDate);
    setDueDate(values.dueDate);
    setFlag(values.flag);
    setFlagReason(values.flagReason);
    setDependency(values.dependency);
    setEditing(t || null);
    setTitle(values.title);
    setAssignee(values.assignee);
    setStatus(values.status);
    setEstimate(values.estimate);
    setActual(values.actual);
    setParentWbs('');
    setError('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaving(true);
    setError('');
    try {
      await request(
        editing
          ? '/tasks/' + encodeURIComponent(editing.id)
          : workPackage
            ? '/work-packages'
            : '/tasks',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(
            Object.fromEntries(
              Object.entries({
                ...(workflowNodeId && (!editing || data.permissions.assignTasks)
                  ? { workflowNodeId }
                  : {}),
                ...(data.permissions.assignTasks
                  ? { title, assignee, mhEstimate: estimate, startDate, dueDate }
                  : {}),
                ...(!editing
                  ? { projectId: selectedProjectId, parentWbs: parentWbs || project?.wbs, title }
                  : {}),
                status,
                ...(data.permissions.updateActualMH &&
                sessionUser(data)?.resourceEnabled !== false &&
                !editing?.timeEntries?.length
                  ? { mhActual: actual }
                  : {}),
                ...(data.permissions.raiseEscalations ? { flag, flagReason } : {}),
                dependency,
              }).filter(
                ([key, value]) =>
                  !editing ||
                  JSON.stringify(value) !== JSON.stringify(editing[key as keyof Task] ?? ''),
              ),
            ),
          ),
        },
      );
      await onRefresh();
      setEditing(undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setSaving(false);
    }
  }
  async function remove(t: Task) {
    if (!window.confirm('Delete task ' + t.title + '?')) return;
    setBusy(true);
    try {
      await request('/tasks/' + encodeURIComponent(t.id), { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {onlyMine && (
        <div className="stats">
          <div className="stat">
            <small>Task progress</small>
            <strong>{progress(tasks).percent}%</strong>
          </div>
          <div className="stat">
            <small>Assigned tasks</small>
            <strong>{tasks.length}</strong>
          </div>
          <div className="stat">
            <small>Overdue tasks</small>
            <strong>
              {tasks.filter((t) => isOpenTask(t) && t.dueDate && t.dueDate < localToday()).length}
            </strong>
          </div>
        </div>
      )}
      <div className="toolbar">
        {!onlyMine && (
          <label>
            Project{' '}
            <select
              aria-label="Project"
              disabled={!data.projects.length}
              value={selectedProjectId}
              onChange={(e) => {
                if (dirty && !window.confirm('Discard unsaved task changes?')) return;
                setProjectId(e.target.value);
                setEditing(undefined);
              }}
            >
              {!data.projects.length && <option value="">No accessible projects</option>}
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.wbs} · {p.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {!onlyMine && data.permissions.createTasks && project && (
          <AddWorkMenu
            onAdd={(isPackage) => {
              if (isPackage) setDepartmentDialog(true);
              else edit();
            }}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {editing !== undefined ? (
        <form
          className="panel editor"
          data-unsaved={dirty || undefined}
          onSubmit={(e) => void save(e)}
        >
          <h2>{editing ? 'Edit task' : workPackage ? 'Create department' : 'Create task'}</h2>
          <label>
            Title
            <input
              disabled={!!editing && !data.permissions.assignTasks}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          {!editing && !workPackage && (
            <label>
              Parent WBS (optional)
              <select value={parentWbs} onChange={(e) => setParentWbs(e.target.value)}>
                <option value="">Project root</option>
                {tasks
                  .filter((t) => Number(t.level) === 2)
                  .map((t) => (
                    <option key={t.id} value={t.wbs}>
                      {t.wbs} · {t.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {workflowNodes.length > 0 && (
            <label>
              Workflow object
              <select
                aria-label="Task workflow object"
                required
                disabled={!data.permissions.assignTasks}
                value={workflowNodeId}
                onChange={(e) => {
                  setWorkflowNodeId(e.target.value);
                  if (workflowNodes.find((n) => n.id === e.target.value && !n.canEdit)) {
                    setStatus('To Do');
                    setActual(0);
                  }
                }}
              >
                {workflowNodes
                  .filter((n) => n.canEdit || n.canPlan || n.id === editing?.workflowNodeId)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} · {n.status}
                    </option>
                  ))}
              </select>
              <small className="field-help">
                Future objects allow planning. Status and actual hours unlock when prerequisites are
                complete.
              </small>
            </label>
          )}
          {data.permissions.assignTasks && (
            <>
              <label>
                Assignee
                <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                  <option>Unassigned</option>
                  {editing?.assignee &&
                    editing.assignee !== 'Unassigned' &&
                    !data.users.some((u) => u.name === editing.assignee) && (
                      <option value={editing.assignee}>
                        {editing.assignee} (no longer active)
                      </option>
                    )}
                  {data.users
                    .filter((u) => u.resourceEnabled !== false && u.active !== false)
                    .map((u) => (
                      <option key={u.id}>{u.name}</option>
                    ))}
                </select>
              </label>
              <label>
                Estimated MH
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={estimate}
                  onChange={(e) => setEstimate(Number(e.target.value))}
                />
              </label>
            </>
          )}
          <label>
            Planned start
            <input
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              disabled={!data.permissions.assignTasks}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label>
            Due date
            <input
              type="date"
              min={startDate || '1900-01-01'}
              max="2100-12-31"
              disabled={!data.permissions.assignTasks}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </label>
          <label>
            Status
            <ToneSelect
              kind={'status'}
              aria-label="Status"
              disabled={!!editing?.workflowLocked || plannedOnly}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {taskStatuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </ToneSelect>
          </label>
          {data.permissions.updateActualMH && sessionUser(data)?.resourceEnabled !== false && (
            <label>
              Actual MH
              <input
                disabled={
                  timeRequired ||
                  !!editing?.timeEntries?.length ||
                  !!editing?.workflowLocked ||
                  plannedOnly
                }
                type="number"
                min="0"
                step="any"
                value={actual}
                onChange={(e) => setActual(Number(e.target.value))}
              />
              {timeRequired && (
                <small className="field-help">
                  Calculated from the time log. Save the task, then open Details to log time.
                </small>
              )}
            </label>
          )}
          <label>
            Dependency / blocker
            <input
              disabled={!!editing?.workflowLocked}
              value={dependency}
              onChange={(e) => setDependency(e.target.value)}
            />
          </label>
          {data.permissions.raiseEscalations && (
            <>
              <label>
                Escalation flag
                <select
                  disabled={!!editing?.workflowLocked}
                  value={flag}
                  onChange={(e) => setFlag(e.target.value)}
                >
                  <option value="">None</option>
                  <option>Escalation</option>
                  <option>Bottleneck</option>
                </select>
              </label>
              <label>
                Flag reason
                <input
                  disabled={!!editing?.workflowLocked}
                  required={Boolean(flag) || actual > estimate}
                  value={flagReason}
                  onChange={(e) => setFlagReason(e.target.value)}
                />
              </label>
            </>
          )}
          <div className="toolbar">
            <button type="button" onClick={() => setEditing(undefined)}>
              Cancel
            </button>
            <button
              disabled={busy || !title.trim() || !flowReady || (hasWorkflow && !workflowNodeId)}
              type="submit"
            >
              Save task
            </button>
          </div>
        </form>
      ) : (
        <div className="panel">
          {tasks.length ? (
            <table>
              <thead>
                <tr>
                  <th scope="col">WBS</th>
                  <th scope="col">Task / Department</th>
                  <th scope="col">Assignee</th>
                  <th scope="col">Status</th>
                  <th scope="col">Estimated MH</th>
                  <th scope="col">Actual MH</th>
                  <th scope="col">Due</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td>{t.wbs}</td>
                    <td>{t.title}</td>
                    <td>{t.assignee || 'Unassigned'}</td>
                    <td>
                      <ToneBadge value={t.status || 'Not Started'} />{' '}
                      {t.flag && <span className="flag">{t.flag}</span>}
                    </td>
                    <td>{t.mhEstimate ?? 0}</td>
                    <td>{t.mhActual ?? 0}</td>
                    <td>{t.dueDate || '—'}</td>
                    <td>
                      <button onClick={() => setDetail(t)}>Details</button>{' '}
                      {Number(t.level || 3) >= 3 &&
                        (data.permissions.assignTasks || isTaskAssignee(t, data)) && (
                          <button
                            disabled={t.workflowLocked && !t.workflowPlanningAllowed}
                            title={
                              t.workflowLocked
                                ? 'This workflow object is locked or read-only'
                                : undefined
                            }
                            onClick={() => edit(t)}
                          >
                            Edit
                          </button>
                        )}{' '}
                      {data.permissions.createTasks &&
                        (Number(t.level) !== 2 || data.permissions.assignTasks) && (
                          <button
                            disabled={busy || !!t.workflowLocked}
                            onClick={() => {
                              if (Number(t.level) === 2) setRemoving(t);
                              else void remove(t);
                            }}
                          >
                            {Number(t.level) === 2 ? 'Remove department' : 'Delete'}
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="report-empty">
              <h3>
                {onlyMine
                  ? 'No tasks assigned to you'
                  : !project
                    ? 'No accessible projects yet'
                    : 'No tasks in this project yet'}
              </h3>
              <p>
                {onlyMine
                  ? 'Assigned tasks will appear here when your lead allocates work to you.'
                  : !project
                    ? 'Create a project in Project Register, or ask your administrator for project access.'
                    : 'Use + Add to create a task or group related tasks in a department. Estimates, assignments, due dates and progress will appear here.'}
              </p>
            </div>
          )}
        </div>
      )}
      {detail && (
        <section className="panel" data-unsaved={!!comment || undefined} aria-label="Task details">
          <h2>{detail.title}</h2>
          <p>Dependency: {detail.dependency || 'None'}</p>
          <p>Due: {detail.dueDate || 'Not set'}</p>
          {detail.flag && (
            <p>
              {detail.flag}: {detail.flagReason}
            </p>
          )}
          {Number(detail.level || 3) >= 3 && (
            <TimeLog
              task={data.tasks.find((t) => t.id === detail.id) || detail}
              data={data}
              canLog={canRecordTaskTime(detail, data)}
              onSaved={onRefresh}
            />
          )}
          <h3>Escalation history</h3>
          {data.escalations
            .filter((e) => e.taskId === detail.id)
            .map((e) => (
              <p key={e.id}>
                {e.ts} · {e.user}: {e.type} — {e.reason}
              </p>
            ))}
          <h3>Comments</h3>
          {data.comments
            .filter((c) => c.taskId === detail.id)
            .map((c) => (
              <p key={c.id}>
                {c.ts} · {c.user}: {c.text}
              </p>
            ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await request('/tasks/' + detail.id + '/comments', {
                  method: 'POST',
                  body: JSON.stringify({ text: comment }),
                });
                setComment('');
                await onRefresh();
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Comment
              <textarea required value={comment} onChange={(e) => setComment(e.target.value)} />
            </label>
            <button disabled={busy || !comment.trim()}>Add comment</button>
          </form>
          <button onClick={() => setDetail(null)}>Close details</button>
        </section>
      )}
      {departmentDialog && project && (
        <DepartmentDialog
          project={project}
          packages={data.tasks.filter((t) => t.projectId === project.id && Number(t.level) === 2)}
          onClose={() => setDepartmentDialog(false)}
          onSaved={onRefresh}
        />
      )}
      {removing && data.projects.find((p) => p.id === removing.projectId) && (
        <DepartmentDialog
          project={data.projects.find((p) => p.id === removing.projectId)!}
          packages={data.tasks.filter(
            (t) => t.projectId === removing.projectId && Number(t.level) === 2,
          )}
          removing={{
            task: removing,
            count: data.tasks.filter(
              (t) =>
                t.projectId === removing.projectId && String(t.wbs).startsWith(removing.wbs + '.'),
            ).length,
          }}
          onClose={() => setRemoving(null)}
          onSaved={onRefresh}
        />
      )}
    </>
  );
}
