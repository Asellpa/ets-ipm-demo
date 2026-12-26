import { useState } from 'react';
import { ToneBadge } from '../components/ToneBadge';
import ToneSelect from '../components/ToneSelect';
import { isOpenTask, progress } from '../project-utils';
import type { Session, Task } from '../types/api';
import ImportTracker from './ImportTracker';
import { projectQuote } from './reports/project-quote';
import { csvDownload, hours, number, statusOf } from './reports/report-helpers';

type View = 'overview' | 'tasks' | 'team' | 'time' | 'commercial' | 'tools';

/**
 * Apply one report selection to summaries, task rows and filtered exports.
 * Time-entry date filters refer to work dates; the other date filters refer to task start dates.
 */
export default function Reports({
  data,
  onRefresh,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
}) {
  const [view, setView] = useState<View>('overview');
  const [projectId, setProjectId] = useState('all');
  const [status, setStatus] = useState('all');
  const [assignee, setAssignee] = useState('all');
  const [search, setSearch] = useState('');
  const [client, setClient] = useState('');
  const [sector, setSector] = useState('');
  const [release, setRelease] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [lateOnly, setLateOnly] = useState(false);
  const [rate, setRate] = useState('');
  const [page, setPage] = useState(1);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const overdue = (t: Task) => Boolean(t.dueDate && t.dueDate < today && isOpenTask(t));
  const leaves = data.tasks.filter((t) => Number(t.level ?? 3) >= 3);
  const projectMap = new Map(data.projects.map((p) => [p.id, p]));
  const projects = data.projects.filter(
    (p) =>
      (projectId === 'all' || p.id === projectId) &&
      (!client || p.client === client) &&
      (!sector || p.sector === sector) &&
      (!release || p.releaseType === release),
  );
  const ids = new Set(projects.map((p) => p.id));
  const dateError = Boolean(from && to && from > to);
  const tasks = dateError
    ? []
    : leaves.filter(
        (t) =>
          ids.has(t.projectId) &&
          (status === 'all' || statusOf(t) === status) &&
          (view === 'time' || assignee === 'all' || (t.assignee || 'Unassigned') === assignee) &&
          (view === 'time' ||
            ((!from || Boolean(t.startDate && t.startDate >= from)) &&
              (!to || Boolean(t.startDate && t.startDate <= to)))) &&
          (!flagged || Boolean(t.flag)) &&
          (!lateOnly || overdue(t)) &&
          (!search ||
            [t.title, t.wbs, projectMap.get(t.projectId)?.title].some((v) =>
              (v || '').toLowerCase().includes(search.toLowerCase()),
            )),
      );
  const taskFilters =
    status !== 'all' || assignee !== 'all' || from || to || flagged || lateOnly || search;
  const taskProjectIds = new Set(tasks.map((t) => t.projectId));
  const matchingProjects = dateError
    ? []
    : projects.filter((p) => !taskFilters || taskProjectIds.has(p.id));
  const taskProgress = progress(tasks),
    done = taskProgress.done;
  const late = tasks.filter(overdue);
  const estimated = hours(tasks, 'mhEstimate'),
    actual = hours(tasks, 'mhActual');
  const completion = taskProgress.percent;
  const statuses = [
    ...new Set(['Unassigned', 'Assigned', 'In Progress', 'Completed', ...leaves.map(statusOf)]),
  ];
  const assignees = [
    ...new Set(
      leaves.flatMap((t) => [
        t.assignee || 'Unassigned',
        ...(t.timeEntries || []).map((e) => e.user),
      ]),
    ),
  ].sort();
  const activeCount = [
    projectId !== 'all',
    status !== 'all',
    assignee !== 'all',
    !!search,
    !!client,
    !!sector,
    !!release,
    !!from,
    !!to,
    flagged,
    lateOnly,
  ].filter(Boolean).length;
  function reset() {
    setProjectId('all');
    setStatus('all');
    setAssignee('all');
    setSearch('');
    setClient('');
    setSector('');
    setRelease('');
    setFrom('');
    setTo('');
    setFlagged(false);
    setLateOnly(false);
    setPage(1);
  }
  function preset(value: 'all' | 'overdue' | 'flagged' | 'completed') {
    reset();
    if (value === 'overdue') setLateOnly(true);
    if (value === 'flagged') setFlagged(true);
    if (value === 'completed') setStatus('Completed');
    if (value !== 'all') setView('tasks');
  }
  const summaryRows = matchingProjects.map((p) => {
    const rows = tasks.filter((t) => t.projectId === p.id);
    return {
      project: p,
      rows,
      applicable: progress(rows).total,
      done: progress(rows).done,
      late: rows.filter(overdue).length,
      estimate: hours(rows, 'mhEstimate'),
      actual: hours(rows, 'mhActual'),
    };
  });
  const teamRows = [...new Set(tasks.map((t) => t.assignee || 'Unassigned'))]
    .map((name) => {
      const rows = tasks.filter((t) => (t.assignee || 'Unassigned') === name);
      return {
        name,
        count: rows.length,
        done: rows.filter((t) => t.status === 'Completed').length,
        open: rows.filter(isOpenTask).length,
        late: rows.filter(overdue).length,
        estimate: hours(rows, 'mhEstimate'),
        actual: hours(rows, 'mhActual'),
      };
    })
    .sort((a, b) => b.open - a.open);
  function exportTasks() {
    csvDownload('ets-ipm-filtered-tasks.csv', [
      ['Project', 'WBS', 'Task', 'Assignee', 'Status', 'Due date', 'Estimated MH', 'Actual MH'],
      ...tasks.map((t) => [
        projectMap.get(t.projectId)?.title,
        t.wbs,
        t.title,
        t.assignee || 'Unassigned',
        statusOf(t),
        t.dueDate,
        t.mhEstimate ?? 0,
        t.mhActual ?? 0,
      ]),
    ]);
  }
  const empty = (
    <div className="report-empty">
      <span aria-hidden="true">⌕</span>
      <h3>
        {leaves.length || data.projects.length
          ? 'No results for this selection'
          : 'Your reporting workspace is ready'}
      </h3>
      <p>
        {leaves.length || data.projects.length
          ? 'Try clearing the filters or choosing a different project.'
          : 'Create a project and add tasks to see progress, hours and delivery risks here.'}
      </p>
      {activeCount > 0 && <button onClick={reset}>Clear all filters</button>}
    </div>
  );
  const timeRows = tasks
    .flatMap((t) =>
      (t.timeEntries || [])
        .filter(
          (e) =>
            (!from || e.date >= from) &&
            (!to || e.date <= to) &&
            (assignee === 'all' || e.user === assignee),
        )
        .map((e) => ({ task: t, entry: e })),
    )
    .sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  const attention = tasks
    .filter((t) => overdue(t) || t.flag)
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  const pageCount = Math.max(1, Math.ceil(tasks.length / 25));
  const currentPage = Math.min(page, pageCount);
  return (
    <div className="reports-workspace">
      <section className="report-intro">
        {view !== 'tools' && view !== 'time' && data.permissions.exportData && (
          <div>
            <button className="primary" disabled={!tasks.length || dateError} onClick={exportTasks}>
              Export filtered CSV
            </button>
            <small>{tasks.length} matching task rows · current filters</small>
          </div>
        )}
      </section>
      <nav className="report-navigation" aria-label="Report views">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'tasks', label: 'Task details' },
            { id: 'team', label: 'Team workload' },
            { id: 'time', label: 'Time entries' },
            ...(data.permissions.viewCommercialFields
              ? [{ id: 'commercial', label: 'Commercial estimate' }]
              : []),
            ...(data.permissions.exportData || data.permissions.importData
              ? [{ id: 'tools', label: 'Data tools' }]
              : []),
          ] as { id: View; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            aria-current={view === tab.id ? 'page' : undefined}
            onClick={() => setView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      {view !== 'tools' && (
        <>
          <section className="report-filter-card" aria-label="Report filters">
            <div className="report-filter-row">
              <label className="report-search">
                Search tasks or projects
                <input
                  type="search"
                  placeholder="Task name, WBS or project…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Project
                <select
                  aria-label="Project"
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All projects</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Task status
                <ToneSelect
                  kind={'status'}
                  aria-label="Task status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </ToneSelect>
              </label>
              <label>
                Assignee
                <select
                  aria-label="Assignee"
                  value={assignee}
                  onChange={(e) => {
                    setAssignee(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All assignees</option>
                  {assignees.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="report-filter-bottom">
              <div className="report-presets" aria-label="Quick filters">
                <button aria-pressed={!activeCount} onClick={() => preset('all')}>
                  All work
                </button>
                <button aria-pressed={lateOnly} onClick={() => preset('overdue')}>
                  Overdue
                </button>
                <button aria-pressed={flagged} onClick={() => preset('flagged')}>
                  Escalated / flagged
                </button>
                <button aria-pressed={status === 'Completed'} onClick={() => preset('completed')}>
                  Completed
                </button>
              </div>
              <button className="report-reset" disabled={!activeCount} onClick={reset}>
                Reset filters{activeCount ? ` (${activeCount})` : ''}
              </button>
            </div>
            <details className="report-advanced">
              <summary>More filters · client, department and dates</summary>
              <div className="report-filter-row">
                {(
                  [
                    { label: 'Client', value: client, set: setClient, key: 'client' },
                    { label: 'Sector / department', value: sector, set: setSector, key: 'sector' },
                    { label: 'Release type', value: release, set: setRelease, key: 'releaseType' },
                  ] as const
                ).map((f) => (
                  <label key={f.key}>
                    {f.label}
                    <select
                      aria-label={f.label}
                      value={f.value}
                      onChange={(e) => {
                        f.set(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">All</option>
                      {[...new Set(data.projects.map((p) => p[f.key]).filter(Boolean))].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  From date
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => {
                      setFrom(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label>
                  To date
                  <input
                    type="date"
                    min={from}
                    value={to}
                    onChange={(e) => {
                      setTo(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
              </div>
              <p className="muted">
                {view === 'time'
                  ? 'Date range applies to logged work dates. Opening balances have no work date and are excluded.'
                  : 'Date range applies to task start dates. Tasks without a start date are excluded when a date filter is set.'}
              </p>
            </details>
            {dateError && (
              <p className="error" role="alert">
                The end date must be on or after the start date.
              </p>
            )}
          </section>
          <div className="report-scope" aria-live="polite">
            Showing <strong>{matchingProjects.length} projects</strong> and{' '}
            <strong>{tasks.length} tasks</strong>
            {activeCount ? ' with your filters applied' : ' across your accessible workspace'}.
            Hours exclude department totals. Progress excludes cancelled and inapplicable tasks.
          </div>
          {view !== 'time' && (
            <div className="report-metrics">
              <article>
                <small>Projects in view</small>
                <strong>{matchingProjects.length}</strong>
                <span>
                  {taskFilters
                    ? 'Projects with matching tasks'
                    : 'Including projects without tasks'}
                </span>
              </article>
              <article>
                <small>Tasks completed</small>
                <strong>
                  {done}
                  <em> / {taskProgress.total}</em>
                </strong>
                <span>
                  {taskProgress.total
                    ? `${completion}% of applicable tasks`
                    : 'No applicable tasks to measure yet'}
                </span>
                <div
                  className="report-progress"
                  role="progressbar"
                  aria-label="Task completion"
                  aria-valuenow={completion}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: completion + '%' }} />
                </div>
              </article>
              <article className={late.length ? 'metric-warning' : ''}>
                <small>Overdue tasks</small>
                <strong>{late.length}</strong>
                <span>Open tasks past their due date</span>
              </article>
              <article>
                <small>Recorded / estimated hours</small>
                <strong>
                  {number(actual)}
                  <em> / {number(estimated)} h</em>
                </strong>
                <span>
                  {actual > estimated
                    ? `${number(actual - estimated)} h above estimate`
                    : estimated
                      ? `${number(Math.max(0, estimated - actual))} h of estimate not yet recorded`
                      : 'No effort estimates yet'}
                </span>
              </article>
            </div>
          )}
        </>
      )}
      {view === 'overview' && (
        <>
          <div className="report-overview-grid">
            <section className="panel">
              <div className="report-section-heading">
                <div>
                  <h2>Delivery snapshot</h2>
                  <p className="muted">How the selected tasks are progressing.</p>
                </div>
                <button onClick={() => setView('tasks')}>View tasks →</button>
              </div>
              {!tasks.length ? (
                <p className="muted">Task status distribution appears when tasks are available.</p>
              ) : (
                <div className="report-status-bars">
                  {statuses
                    .filter((s) => tasks.some((t) => statusOf(t) === s))
                    .map((s) => {
                      const count = tasks.filter((t) => statusOf(t) === s).length;
                      return (
                        <div key={s}>
                          <span>{s}</span>
                          <div>
                            <i
                              style={{ width: (count / tasks.length) * 100 + '%' }}
                              className={s === 'Completed' ? 'complete' : ''}
                            />
                          </div>
                          <strong>{count}</strong>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
            <section className="panel">
              <div className="report-section-heading">
                <div>
                  <h2>Needs attention</h2>
                  <p className="muted">Overdue tasks and escalation flags.</p>
                </div>
                <span className="report-count">{attention.length}</span>
              </div>
              {attention.length ? (
                <ul className="report-attention">
                  {attention.slice(0, 5).map((t) => (
                    <li key={t.id}>
                      <div>
                        <strong>{t.title}</strong>
                        <small>
                          {projectMap.get(t.projectId)?.title} · {t.assignee || 'Unassigned'}
                        </small>
                      </div>
                      <span className={'report-pill ' + (overdue(t) ? 'late' : '')}>
                        {overdue(t) ? 'Overdue' : t.flag}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="report-calm">
                  <strong>
                    {tasks.length ? 'No overdue or flagged tasks' : 'Nothing to flag yet'}
                  </strong>
                  <p>
                    {tasks.length
                      ? 'The selected work has no overdue dates or escalation flags.'
                      : 'Add tasks and due dates to start monitoring delivery.'}
                  </p>
                </div>
              )}
              {attention.length > 5 && (
                <button onClick={() => preset('overdue')}>Review overdue tasks →</button>
              )}
            </section>
          </div>
          <section className="panel">
            <div className="report-section-heading">
              <div>
                <h2>Project progress</h2>
                <p className="muted">Delivery and effort for each project in this view.</p>
              </div>
            </div>
            {!matchingProjects.length ? (
              empty
            ) : (
              <div className="report-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Project</th>
                      <th scope="col">Stage</th>
                      <th scope="col">Task completion</th>
                      <th scope="col">Overdue</th>
                      <th scope="col">Estimated hours</th>
                      <th scope="col">Recorded hours</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryRows.map((r) => (
                      <tr key={r.project.id}>
                        <td>
                          <button
                            className="report-drilldown"
                            onClick={() => {
                              setProjectId(r.project.id);
                              setView('tasks');
                              setPage(1);
                            }}
                          >
                            {r.project.title}
                          </button>
                          <small className="report-subtext">
                            {r.project.wbs} · {r.project.client || 'Internal'}
                          </small>
                        </td>
                        <td>{r.project.stage || 'Not set'}</td>
                        <td>
                          {r.applicable ? (
                            <>
                              <span>
                                {r.done} / {r.applicable} tasks
                              </span>
                              <div className="report-progress">
                                <i style={{ width: (r.done / r.applicable) * 100 + '%' }} />
                              </div>
                            </>
                          ) : (
                            <span className="muted">No applicable tasks</span>
                          )}
                        </td>
                        <td>
                          <span className={r.late ? 'report-pill late' : ''}>{r.late}</span>
                        </td>
                        <td>{number(r.estimate)} h</td>
                        <td>{number(r.actual)} h</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {view === 'tasks' && (
        <section className="panel">
          <div className="report-section-heading">
            <div>
              <h2>Task report</h2>
              <p className="muted">
                Check ownership, due dates and effort. Export includes every matching row.
              </p>
            </div>
            <span className="report-count">{tasks.length} tasks</span>
          </div>
          {!tasks.length ? (
            empty
          ) : (
            <>
              <div className="report-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Task / project</th>
                      <th scope="col">Assignee</th>
                      <th scope="col">Status</th>
                      <th scope="col">Due date</th>
                      <th scope="col">Estimated hours</th>
                      <th scope="col">Recorded hours</th>
                      <th scope="col">Variance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.slice((currentPage - 1) * 25, currentPage * 25).map((t) => (
                      <tr key={t.id}>
                        <td>
                          <strong>{t.title}</strong>
                          <small className="report-subtext">
                            {t.wbs} · {projectMap.get(t.projectId)?.title}
                          </small>
                          {t.flag && (
                            <small className="report-flag">
                              {t.flag}: {t.flagReason || 'No reason recorded'}
                            </small>
                          )}
                        </td>
                        <td>{t.assignee || 'Unassigned'}</td>
                        <td>
                          <ToneBadge value={statusOf(t)} />
                        </td>
                        <td className={overdue(t) ? 'report-overdue' : ''}>
                          {t.dueDate || 'Not scheduled'}
                          {overdue(t) && <small className="report-subtext">Overdue</small>}
                        </td>
                        <td>{number(t.mhEstimate || 0)} h</td>
                        <td>{number(t.mhActual || 0)} h</td>
                        <td
                          className={
                            (t.mhActual || 0) > (t.mhEstimate || 0) ? 'report-overdue' : ''
                          }
                        >
                          {number((t.mhActual || 0) - (t.mhEstimate || 0))} h
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="report-pagination">
                <span>
                  Page {currentPage} of {pageCount} · 25 rows per page
                </span>
                <div>
                  <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                    Previous
                  </button>
                  <button
                    disabled={currentPage === pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
              <p className="muted">
                Variance = recorded hours minus estimated hours. A negative value does not imply the
                work is finished.
              </p>
            </>
          )}
        </section>
      )}
      {view === 'time' && (
        <section className="panel">
          <div className="report-section-heading">
            <div>
              <h2>Dated time entries</h2>
              <p className="muted">
                {timeRows.length} entries ·{' '}
                {number(timeRows.reduce((sum, r) => sum + r.entry.hours, 0))} recorded hours. Voided
                entries remain visible; undated opening balances are excluded.
              </p>
            </div>
            {data.permissions.exportData && (
              <button
                disabled={!timeRows.length}
                onClick={() =>
                  csvDownload('ets-ipm-time-entries.csv', [
                    [
                      'Project',
                      'Task WBS',
                      'Task',
                      'Entry ID',
                      'Work date',
                      'Logged by',
                      'Hours',
                      'Description',
                      'Corrections',
                      'Last correction reason',
                    ],
                    ...timeRows.map(({ task, entry }) => [
                      projectMap.get(task.projectId)?.title,
                      task.wbs,
                      task.title,
                      entry.id,
                      entry.date,
                      entry.user,
                      entry.hours,
                      entry.description,
                      entry.corrections?.length || 0,
                      entry.corrections?.at(-1)?.reason || '',
                    ]),
                  ])
                }
              >
                Export time entries CSV
              </button>
            )}
          </div>
          {!timeRows.length ? (
            <p className="muted">No dated time entries match these filters.</p>
          ) : (
            <div className="report-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Work date</th>
                    <th scope="col">Task / project</th>
                    <th scope="col">Logged by</th>
                    <th scope="col">Hours</th>
                    <th scope="col">Description</th>
                    <th scope="col">Corrections</th>
                  </tr>
                </thead>
                <tbody>
                  {timeRows.map(({ task, entry }) => (
                    <tr key={task.id + entry.id}>
                      <td>{entry.date}</td>
                      <td>
                        {task.title}
                        <small className="report-subtext">
                          {task.wbs} · {projectMap.get(task.projectId)?.title}
                        </small>
                      </td>
                      <td>{entry.user}</td>
                      <td>
                        {entry.hours}
                        {entry.hours === 0 ? ' (voided)' : ''}
                      </td>
                      <td>{entry.description}</td>
                      <td>
                        {entry.corrections?.length || 0}
                        {entry.corrections?.at(-1)?.reason && (
                          <small className="report-subtext">
                            {entry.corrections.at(-1)?.reason}
                          </small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {view === 'team' && (
        <section className="panel">
          <div className="report-section-heading">
            <div>
              <h2>Team workload</h2>
              <p className="muted">
                Assigned task counts and hours—not availability. Use Resource Planning for daily
                capacity and leave.
              </p>
            </div>
            {data.permissions.exportData && (
              <button
                disabled={!teamRows.length}
                onClick={() =>
                  csvDownload('ets-ipm-team-workload.csv', [
                    [
                      'Assignee',
                      'Tasks',
                      'Open tasks',
                      'Overdue',
                      'Estimated hours',
                      'Recorded hours',
                    ],
                    ...teamRows.map((r) => [r.name, r.count, r.open, r.late, r.estimate, r.actual]),
                  ])
                }
              >
                Export workload CSV
              </button>
            )}
          </div>
          {!teamRows.length ? (
            empty
          ) : (
            <div className="report-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Assignee</th>
                    <th scope="col">Open tasks</th>
                    <th scope="col">Completed tasks</th>
                    <th scope="col">Overdue</th>
                    <th scope="col">Estimated hours</th>
                    <th scope="col">Recorded hours</th>
                  </tr>
                </thead>
                <tbody>
                  {teamRows.map((r) => (
                    <tr key={r.name}>
                      <td>
                        <button
                          className="report-drilldown"
                          onClick={() => {
                            setAssignee(r.name);
                            setView('tasks');
                            setPage(1);
                          }}
                        >
                          {r.name}
                        </button>
                      </td>
                      <td>{r.open}</td>
                      <td>{r.done}</td>
                      <td>{r.late}</td>
                      <td>{number(r.estimate)} h</td>
                      <td>{number(r.actual)} h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {view === 'commercial' && data.permissions.viewCommercialFields && (
        <section className="panel">
          <div className="report-section-heading">
            <div>
              <h2>Commercial estimate</h2>
              <p className="muted">
                Compare each project’s quote with recorded labour. This is an estimate, not
                accounting profit.
              </p>
            </div>
            <label className="report-rate">
              Hourly labour cost
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Enter a cost per hour"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </label>
          </div>
          <p className="permission-note">
            Amounts are in AED. The external quote is used first, then the internal quote, then
            estimated hours at the BU-BU rate. Taxes, expenses and other costs are excluded.
            Recorded hours follow the current task filters; the quote always covers the whole
            project.
          </p>
          {!matchingProjects.some((p) => p.type === 'commercial') ? (
            empty
          ) : (
            <div className="report-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">Quote (AED)</th>
                    <th scope="col">Recorded hours</th>
                    <th scope="col">Estimated labour cost</th>
                    <th scope="col">Quote less recorded labour</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryRows
                    .filter((r) => r.project.type === 'commercial')
                    .map((r) => {
                      const quote = projectQuote(
                        r.project,
                        hours(
                          leaves.filter((t) => t.projectId === r.project.id),
                          'mhEstimate',
                        ),
                      );
                      const price = quote.amount;
                      const cost =
                        rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate) >= 0
                          ? r.actual * Number(rate)
                          : null;
                      return (
                        <tr key={r.project.id}>
                          <td>{r.project.title}</td>
                          <td>
                            {price === null ? quote.entered || 'Not quoted' : number(price)}
                            {quote.source && (
                              <small className="report-subtext">{quote.source}</small>
                            )}
                          </td>
                          <td>{number(r.actual)} h</td>
                          <td>{cost === null ? 'Enter hourly cost' : number(cost)}</td>
                          <td>
                            {price === null
                              ? quote.entered
                                ? 'Enter the quote as an AED amount'
                                : 'Quote required'
                              : cost === null
                                ? 'Enter hourly cost'
                                : number(price - cost)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {view === 'tools' && (data.permissions.importData || data.permissions.exportData) && (
        <>
          <section className="panel">
            <h2>Data tools</h2>
            <p className="muted">
              Import tracker records or download complete accessible datasets. These full downloads
              do not use report filters.
            </p>
            {data.permissions.exportData && (
              <div className="report-tool-grid">
                <article>
                  <h3>Full tracker CSV</h3>
                  <p>Download the project and task hierarchy for spreadsheet work.</p>
                  <a href="/api/export.csv" download>
                    Download tracker CSV →
                  </a>
                </article>
                <article>
                  <h3>Complete data JSON</h3>
                  <p>Download the dataset exposed by your export permissions.</p>
                  <a href="/api/export.json" download>
                    Download data JSON →
                  </a>
                </article>
              </div>
            )}
          </section>
          {data.permissions.importData &&
            (data.permissions.createCommercial && data.permissions.createTasks ? (
              <ImportTracker onImported={onRefresh} />
            ) : (
              <p className="permission-note">
                Tracker import requires Create Commercial Projects and Create Tasks / Work Packages
                in addition to Import Data. Ask your administrator to review your profile.
              </p>
            ))}
        </>
      )}
    </div>
  );
}
