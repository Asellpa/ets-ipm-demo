import { useState, type FormEvent } from 'react';
import { request } from '../api';
import Progress from '../components/Progress';
import ToneSelect from '../components/ToneSelect';
import { isTaskAssignee } from '../lib/task-access';
import { taskStatuses } from '../project-utils';
import { type Project, type Session, type Task } from '../types/api';
import type { WorkNode } from '../types/project-workspace';
import DepartmentDialog from './DepartmentDialog';
/**
 * Show persisted project departments and leaf tasks; do not invent department placeholders on render.
 */
export default function ProjectDepartments({
  project,
  data,
  node,
  onRefresh,
}: {
  project: Project;
  data: Session;
  node: WorkNode;
  onRefresh: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState('');
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('Unassigned');
  const [estimate, setEstimate] = useState('0');
  const [departmentDialog, setDepartmentDialog] = useState(false);
  const [removing, setRemoving] = useState<Task | null>(null);
  const tasks = data.tasks.filter((t) => t.projectId === project.id),
    leaves = tasks.filter((t) => Number(t.level || 3) >= 3),
    packages = tasks.filter((t) => Number(t.level) === 2);
  const ungrouped = leaves.filter((t) => !packages.some((p) => p.wbs === t.parentWbs));
  const groups = [
    ...packages.map((p) => ({ id: p.id, name: p.title, task: p })),
    ...(ungrouped.length ? [{ id: 'ungrouped', name: 'Ungrouped tasks', task: undefined }] : []),
  ];
  async function mutate(path: string, body: unknown, method = 'PATCH') {
    setBusy(true);
    setError('');
    try {
      await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      await onRefresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function groupTasks(group: { id: string; task?: Task }) {
    return group.task ? leaves.filter((t) => t.parentWbs === group.task?.wbs) : ungrouped;
  }
  async function addTask(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const parent = packages.find((p) => p.id === adding);
      if (!parent && adding !== 'ungrouped')
        throw new Error('This department no longer exists. Refresh the project.');
      await request('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          parentWbs: parent?.wbs || project.wbs,
          title,
          assignee: owner,
          department: parent?.title || '',
          mhEstimate: Number(estimate),
          status: owner === 'Unassigned' ? 'Not Started' : 'Assigned',
          workflowNodeId: node.id,
        }),
      });
      setAdding('');
      setTitle('');
      setEstimate('0');
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="project-departments">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <>
        {data.permissions.createTasks && (node.canPlan || node.canEdit) && (
          <div className="toolbar">
            <button disabled={busy} onClick={() => setDepartmentDialog(true)}>
              + Add department
            </button>
          </div>
        )}
        {!groups.length && (
          <div className="report-empty">
            <h3>No departments added</h3>
            <p>Add only the departments working on this project, then create their tasks.</p>
          </div>
        )}
        {groups.map((group) => {
          const { name } = group;
          const children = groupTasks(group);
          return (
            <section className="department-panel" key={group.id} aria-label={name}>
              <header>
                <div>
                  <h3>{name}</h3>
                </div>
                {data.permissions.createTasks && (node.canPlan || node.canEdit) && (
                  <button
                    disabled={busy || !(node.canPlan || node.canEdit)}
                    onClick={() => {
                      setAdding(group.id);
                      setTitle('');
                      setOwner('Unassigned');
                    }}
                  >
                    + Add task
                  </button>
                )}
              </header>
              <Progress tasks={children} />
              {group.task &&
                data.permissions.createTasks &&
                (node.canPlan || node.canEdit) &&
                data.permissions.assignTasks && (
                  <button
                    className="department-remove"
                    aria-label={'Remove department ' + name}
                    disabled={busy}
                    onClick={() => setRemoving(group.task!)}
                  >
                    Remove department
                  </button>
                )}
              {children.map((t) => (
                <div className="department-task" key={t.id}>
                  <small>{t.wbs}</small>
                  <strong>
                    {t.title}
                    {t.defaultRoleId && (
                      <small>Default role: {t.defaultRoleName || 'Configured role'}</small>
                    )}
                  </strong>
                  <label>
                    <span className="sr-only">Owner for {t.title}</span>
                    <select
                      aria-label={'Owner for ' + t.title}
                      disabled={
                        busy || !data.permissions.assignTasks || t.workflowPlanningAllowed === false
                      }
                      value={t.assignee || 'Unassigned'}
                      onChange={(e) => void mutate('/tasks/' + t.id, { assignee: e.target.value })}
                    >
                      <option>Unassigned</option>
                      {data.users
                        .filter(
                          (u) =>
                            u.resourceEnabled !== false &&
                            (!t.defaultRoleId || u.profileId === t.defaultRoleId),
                        )
                        .map((u) => (
                          <option key={u.id}>{u.name}</option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Priority for {t.title}</span>
                    <ToneSelect
                      kind={'priority'}
                      aria-label={'Priority for ' + t.title}
                      disabled={
                        busy || !data.permissions.assignTasks || t.workflowPlanningAllowed === false
                      }
                      value={t.priority || 'Normal'}
                      onChange={(e) => void mutate('/tasks/' + t.id, { priority: e.target.value })}
                    >
                      {['High', 'Normal', 'Low', 'TBD'].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </ToneSelect>
                  </label>
                  <ToneSelect
                    kind={'status'}
                    aria-label={'Task status for ' + t.title}
                    disabled={
                      busy ||
                      t.workflowLocked ||
                      (!data.permissions.assignTasks && !isTaskAssignee(t, data))
                    }
                    value={t.status || 'Not Started'}
                    onChange={(e) => void mutate('/tasks/' + t.id, { status: e.target.value })}
                  >
                    {[...new Set([...taskStatuses, t.status || 'Not Started'])].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </ToneSelect>
                  {data.permissions.createTasks &&
                    (node.canPlan || node.canEdit) &&
                    data.permissions.assignTasks && (
                      <button
                        aria-label={'Delete task ' + t.title}
                        disabled={busy || t.workflowLocked}
                        onClick={() => {
                          if (window.confirm('Delete task ' + t.title + '?'))
                            void mutate('/tasks/' + t.id, undefined, 'DELETE');
                        }}
                      >
                        Delete
                      </button>
                    )}
                </div>
              ))}
              {!children.length && <p className="muted">No tasks in this department yet.</p>}
              {adding === group.id && (
                <form className="editor department-add" onSubmit={(e) => void addTask(e)}>
                  <label>
                    Task title
                    <input
                      aria-label="New task title"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    Task owner
                    <select
                      aria-label="New task owner"
                      disabled={!data.permissions.assignTasks}
                      value={owner}
                      onChange={(e) => setOwner(e.target.value)}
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
                      onChange={(e) => setEstimate(e.target.value)}
                    />
                  </label>
                  <div className="toolbar">
                    <button type="button" onClick={() => setAdding('')}>
                      Cancel
                    </button>
                    <button disabled={busy || !title.trim()}>Create task</button>
                  </div>
                </form>
              )}
            </section>
          );
        })}
        <p className="muted">
          Task progress excludes cancelled and Not Required tasks. Project completion also requires
          all configured workflow sign-offs.
        </p>
      </>
      {departmentDialog && (
        <DepartmentDialog
          project={project}
          packages={packages}
          onClose={() => setDepartmentDialog(false)}
          onSaved={onRefresh}
        />
      )}
      {removing && (
        <DepartmentDialog
          project={project}
          packages={packages}
          removing={{
            task: removing,
            count: tasks.filter((t) => String(t.wbs).startsWith(removing.wbs + '.')).length,
          }}
          onClose={() => setRemoving(null)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
}
