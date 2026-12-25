import { useEffect, useState } from 'react';
import { request } from '../api';
import Progress from '../components/Progress';
import { ToneBadge } from '../components/ToneBadge';
import ToneSelect from '../components/ToneSelect';
import { projectStatuses, statusTone } from '../project-utils';
import { type Project, type Session } from '../types/api';
import { eligibleTypes } from '../workflow-catalog';
import ProjectEditor from './ProjectEditor';
import ProjectPopup from './ProjectPopup';
import type { RegisterConfig, RegisterField } from './RegisterConfiguration';
const stages = ['RFQ', 'Awarded', 'In Progress', 'Escalated', 'Completed'];
/**
 * Render the permission-filtered register/Kanban and configured row actions.
 * Indexed task lookups avoid repeatedly scanning the whole task collection for each project cell.
 */
export default function Projects({
  data,
  onRefresh,
  onConfigure,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
  onConfigure?: () => void;
}) {
  const [openedId, setOpenedId] = useState('');
  const [tab, setTab] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Project | null | undefined>();
  const [view, setView] = useState<'grid' | 'kanban'>('grid');
  const [group, setGroup] = useState<'status' | 'stage' | 'workflow'>('status');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState('');
  const [register, setRegister] = useState<{
    fields: RegisterField[];
    config: RegisterConfig;
  } | null>(null);
  useEffect(() => {
    let active = true;
    request<{ fields: RegisterField[]; config: RegisterConfig }>('/register-config')
      .then((r) => {
        if (active) setRegister(r);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  const rows = data.projects.filter(
    (p) =>
      (tab === 'all' || (p.projectTypeId || p.type) === (tab === 'eer' ? 'internal_eer' : tab)) &&
      [p.title, p.wbs, p.client, p.owner, p.aircraft, p.registration].some((v) =>
        String(v ?? '')
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
  );
  const canCreate = eligibleTypes(
    data.projectTypes || [],
    data.permissions.createCommercial,
    data.permissions.createEER,
  ).some((t) => tab === 'all' || t.id === (tab === 'eer' ? 'internal_eer' : tab));
  const taskIndex = new Map<string, typeof data.tasks>(),
    departmentCounts = new Map<string, number>();
  for (const t of data.tasks) {
    if (Number(t.level) === 2)
      departmentCounts.set(t.projectId, (departmentCounts.get(t.projectId) || 0) + 1);
    if (Number(t.level || 3) >= 3) {
      const list = taskIndex.get(t.projectId) || [];
      list.push(t);
      taskIndex.set(t.projectId, list);
    }
  }
  const leaves = (p: Project) => taskIndex.get(p.id) || [];
  const phase = (p: Project) => {
    const f = data.workflowSummaries?.[p.id];
    return f
      ? f.isComplete
        ? p.signedOffBy
          ? 'Signed off'
          : 'Ready for project sign-off'
        : f.active.join(' + ') || 'In progress'
      : 'No workflow';
  };
  const bucket = (p: Project) =>
    group === 'workflow'
      ? phase(p)
      : group === 'stage'
        ? p.stage || 'Unspecified'
        : p.status || 'Not Started';
  const present = [...new Set(rows.map(bucket))];
  const order = group === 'status' ? projectStatuses : group === 'stage' ? stages : [];
  const columns = order
    .filter((s) => present.includes(s))
    .concat(present.filter((s) => !order.includes(s)));
  async function saved(p?: Project) {
    setEditing(undefined);
    await onRefresh();
    if (p) {
      if (editing === null) {
        setSearch('');
        if (tab !== 'all') setTab(p.projectTypeId || p.type);
      }
      setOpenedId(p.id);
    }
  }
  async function change(p: Project, body: unknown) {
    setBusy(true);
    setError('');
    try {
      await request('/projects/' + p.id, { method: 'PATCH', body: JSON.stringify(body) });
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setDragged('');
    }
  }
  const canEdit = (p: Project) =>
    !!data.permissions.editProjects &&
    (p.type !== 'commercial' ||
      (!!data.permissions.viewCommercial &&
        (p.stage !== 'RFQ' || !!data.permissions.viewRFQEngineering)));
  const canMove = (p: Project) =>
    canEdit(p) &&
    (group !== 'stage' || p.type !== 'commercial' || !!data.permissions.viewCommercialFields);
  if (editing !== undefined)
    return (
      <ProjectEditor
        clients={data.clients || []}
        users={data.users}
        project={editing || undefined}
        initialType={tab === 'all' ? undefined : tab === 'eer' ? 'internal_eer' : tab}
        canCommercial={!!(data.permissions.createCommercial || editing?.type === 'commercial')}
        canEer={!!(data.permissions.createEER || (editing && editing.type !== 'commercial'))}
        canViewCommercialFields={!!data.permissions.viewCommercialFields}
        onSaved={saved}
        onConfigure={onConfigure}
        onCancel={() => setEditing(undefined)}
      />
    );
  const visible =
    register?.config.columns
      .map((key) => register.fields.find((f) => f.key === key))
      .filter((f): f is RegisterField => !!f)
      .filter(
        (f) =>
          f.key === 'title' ||
          !rows.length ||
          rows.some((p) => p.fieldAccess?.[f.key] !== 'hidden'),
      ) || [];
  function cell(p: Project, f: RegisterField) {
    const tasks = leaves(p),
      raw = f.restricted ? p.pricing?.[f.key] : (p as unknown as Record<string, unknown>)[f.key];
    const value = String(raw ?? '');
    if (f.key === 'progress') return <Progress tasks={tasks} />;
    if (f.key === 'hours')
      return `${tasks.reduce((v, t) => v + Number(t.mhEstimate || 0), 0)} / ${tasks.reduce((v, t) => v + Number(t.mhActual || 0), 0)} h`;
    if (f.key === 'workflow') return phase(p);
    if (f.key === 'title')
      return (
        <button className="project-title-link" onClick={() => setOpenedId(p.id)}>
          {p.title}
        </button>
      );
    if (
      register?.config.editable.includes(f.key) &&
      (!p.fieldAccess?.[f.key] || p.fieldAccess[f.key] === 'edit') &&
      canEdit(p) &&
      (!(f.restricted || f.key === 'stage') ||
        p.type !== 'commercial' ||
        !!data.permissions.viewCommercialFields)
    )
      return f.key === 'client' && p.type === 'commercial' ? (
        <select
          aria-label={f.label + ' for ' + p.title}
          disabled={busy}
          value={value}
          onChange={(e) => void change(p, { client: e.target.value, registerEdit: true })}
        >
          <option value="">Select client…</option>
          {value && !(data.clients || []).some((c) => c.name === value) && (
            <option disabled value={value}>
              {value} (saved name)
            </option>
          )}
          {(data.clients || []).map((c) => (
            <option key={c.id}>{c.name}</option>
          ))}
        </select>
      ) : f.key === 'owner' ? (
        <select
          aria-label={f.label + ' for ' + p.title}
          disabled={busy}
          value={value}
          onChange={(e) => void change(p, { owner: e.target.value, registerEdit: true })}
        >
          <option value="">Unassigned</option>
          {value && !data.users.some((u) => u.name === value) && (
            <option disabled value={value}>
              {value} (unavailable)
            </option>
          )}
          {data.users.map((u) => (
            <option key={u.id} value={u.name}>
              {u.name}
            </option>
          ))}
        </select>
      ) : ['status', 'priority', 'stage'].includes(f.key) ? (
        <ToneSelect
          kind={f.key === 'priority' ? 'priority' : 'status'}
          aria-label={f.label + ' for ' + p.title}
          disabled={busy}
          value={value}
          onChange={(e) => void change(p, { [f.key]: e.target.value, registerEdit: true })}
        >
          {[
            ...new Set([
              value,
              ...(f.key === 'status'
                ? projectStatuses
                : f.key === 'stage'
                  ? stages
                  : ['High', 'Normal', 'Low', 'TBD']),
            ]),
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </ToneSelect>
      ) : (
        <input
          key={p.id + f.key + value}
          aria-label={f.label + ' for ' + p.title}
          disabled={busy}
          defaultValue={value}
          type={['startDate', 'edd'].includes(f.key) ? 'date' : 'text'}
          min="1900-01-01"
          max="2100-12-31"
          onBlur={(e) => {
            if (e.target.value !== value)
              void change(p, { [f.key]: e.target.value, registerEdit: true });
          }}
        />
      );
    return ['status', 'priority', 'stage'].includes(f.key) ? (
      <ToneBadge value={value} kind={f.key === 'priority' ? 'priority' : 'status'} />
    ) : (
      value || '—'
    );
  }
  return (
    <>
      <div className="toolbar project-register-toolbar">
        <div className="tabs">
          {[
            ...new Set([
              ...(register?.config.projectTypeOrder || ['all', 'commercial', 'eer']).map((id) =>
                id === 'eer' ? 'internal_eer' : id,
              ),
              ...(data.projectTypes || []).map((t) => t.id),
            ]),
          ].map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className={tab === t ? 'selected' : ''}
              onClick={() => setTab(t)}
            >
              {t === 'all'
                ? 'All projects'
                : data.projectTypes?.find((x) => x.id === t)?.name ||
                  (t === 'commercial' ? 'Projects' : 'Internal')}
            </button>
          ))}
        </div>
        <div className="project-register-actions">
          <input
            aria-label="Search projects"
            placeholder="Search projects, clients or aircraft"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {canCreate && <button onClick={() => setEditing(null)}>+ New project</button>}
        </div>
      </div>
      <div className="toolbar project-view-controls">
        <nav className="tabs" aria-label="Project views">
          <button aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
            Grid
          </button>
          <button aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}>
            Kanban
          </button>
        </nav>
        <span className="muted project-count">{rows.length} projects</span>
        {view === 'kanban' && (
          <div className="project-view-options">
            <label>
              Group projects by
              <select
                aria-label="Group projects by"
                value={group}
                onChange={(e) => setGroup(e.target.value as typeof group)}
              >
                <option value="status">Status</option>
                <option value="stage">Project stage</option>
                <option value="workflow">Workflow phase</option>
              </select>
            </label>
            <details className="status-colour-key">
              <summary>Status colours</summary>
              <div className="kanban-legend" aria-label="Project colour legend">
                <span className="tone-yellow">On hold</span>
                <span className="tone-green">In progress</span>
                <span className="tone-red">Lost / cancelled</span>
                <span className="tone-teal">Completed</span>
                <span className="tone-purple">Review</span>
                <span className="tone-blue">Not started / other</span>
              </div>
            </details>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {view === 'kanban' ? (
        <div className="project-kanban compact" aria-label="Project Kanban">
          {columns.map((column) => (
            <section
              className="project-kanban-column"
              key={column}
              aria-label={column + ' projects'}
              onDragOver={(e) => {
                if (dragged) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const p = rows.find((p) => p.id === dragged);
                if (p && group !== 'workflow' && canMove(p)) void change(p, { [group]: column });
              }}
            >
              <h2>
                <i className={'status-dot tone-' + statusTone(column)} />
                {column}
                <small>{rows.filter((p) => bucket(p) === column).length}</small>
              </h2>
              {rows
                .filter((p) => bucket(p) === column)
                .map((p) => {
                  const tasks = leaves(p);
                  const deptCount = departmentCounts.get(p.id) || 0;
                  const flagged = tasks.filter((t) => t.flag).length;
                  return (
                    <article
                      key={p.id}
                      className={
                        'project-kanban-card tone-' + statusTone(p.status || p.stage || '')
                      }
                      draggable={group !== 'workflow' && canMove(p) && !busy}
                      role="button"
                      tabIndex={0}
                      aria-label={'Open project ' + p.title}
                      onClick={() => {
                        if (!dragged) setOpenedId(p.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setOpenedId(p.id);
                        }
                      }}
                      onDragStart={() => setDragged(p.id)}
                      onDragEnd={() => setTimeout(() => setDragged(''), 0)}
                    >
                      <div className="card-title">
                        <strong className="project-title-link">{p.title}</strong>
                        <ToneBadge value={p.priority || 'Normal'} kind="priority" />
                      </div>
                      <p>
                        <code>WBS {p.wbs}</code> {p.aircraft} · {p.client}
                      </p>
                      <span
                        className={
                          'project-status-tag tone-' + statusTone(p.status || p.stage || '')
                        }
                      >
                        {p.status || p.stage || 'Not Started'}
                      </span>
                      <small>
                        {deptCount} departments{flagged ? ` · ${flagged} flagged` : ''}
                      </small>
                      <Progress tasks={tasks} />
                    </article>
                  );
                })}
            </section>
          ))}
        </div>
      ) : (
        <div className="panel project-register-scroll">
          {!register ? (
            <p>Loading register…</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {visible.map((f) => (
                    <th scope="col" key={f.key}>
                      {f.label}
                    </th>
                  ))}
                  {!!(register.config.actions || ['tasks', 'edit']).length && (
                    <th scope="col">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.flatMap((p) => [
                  <tr key={p.id}>
                    {visible.map((f) => (
                      <td key={f.key} className={'register-' + f.key}>
                        {cell(p, f)}
                      </td>
                    ))}
                    {(register.config.actions || ['tasks', 'edit']).length > 0 && (
                      <td>
                        {(register.config.actions || ['tasks', 'edit']).includes('tasks') &&
                          leaves(p).length > 0 && (
                            <button
                              aria-expanded={expanded.has(p.id)}
                              aria-label={
                                (expanded.has(p.id) ? 'Collapse' : 'Expand') +
                                ' tasks for ' +
                                p.title
                              }
                              onClick={() =>
                                setExpanded((v) => {
                                  const next = new Set(v);
                                  if (next.has(p.id)) next.delete(p.id);
                                  else next.add(p.id);
                                  return next;
                                })
                              }
                            >
                              {expanded.has(p.id) ? 'Hide tasks' : 'Tasks'} ({leaves(p).length}){' '}
                              {expanded.has(p.id) ? '▴' : '▾'}
                            </button>
                          )}
                        {data.permissions.editProjects &&
                          (register.config.actions || ['tasks', 'edit']).includes('edit') && (
                            <button onClick={() => setEditing(p)}>Edit</button>
                          )}
                      </td>
                    )}
                  </tr>,
                  ...(expanded.has(p.id)
                    ? leaves(p).map((t) => (
                        <tr className="project-task-grid-row" key={t.id}>
                          <td colSpan={visible.length + 1}>
                            <small>{t.wbs}</small> {t.title} · {t.assignee} · {t.status} ·{' '}
                            {t.mhEstimate || 0}/{t.mhActual || 0} h
                          </td>
                        </tr>
                      ))
                    : []),
                ])}
              </tbody>
            </table>
          )}
        </div>
      )}
      {!rows.length && (
        <div className="empty">
          <h3>No projects in this view</h3>
          {search ? (
            <button onClick={() => setSearch('')}>Clear search</button>
          ) : (
            canCreate && <p>Choose + New project to use a saved workflow.</p>
          )}
        </div>
      )}
      {openedId && data.projects.some((p) => p.id === openedId) && (
        <ProjectPopup
          key={openedId}
          project={data.projects.find((p) => p.id === openedId)!}
          data={data}
          onRefresh={onRefresh}
          onClose={() => setOpenedId('')}
        />
      )}
    </>
  );
}
