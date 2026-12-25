import { useEffect, useState } from 'react';
import { request } from '../api';
import CapacityWarnings from '../components/CapacityWarnings';
import { isOpenTask } from '../project-utils';
import { type Session } from '../types/api';
import type { Capacity } from '../types/resources';
import { Assignment } from './resources/Assignment';
import { LeaveDialog } from './resources/LeaveDialog';
import { displayDate, monday, n, shift, weekend } from './resources/resource-dates';
import { WorkCalendar } from './settings/WorkCalendar';

/**
 * Display backend-computed working capacity and planned allocations.
 * Calendar edits, leave, allocation changes and recorded actual time remain distinct operations.
 */
export default function Resources({
  data,
  onRefresh,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
}) {
  const [start, setStart] = useState(monday);
  const [days, setDays] = useState(7);
  const [tab, setTab] = useState<'capacity' | 'workload' | 'leave' | 'calendar' | 'warnings'>(
    'capacity',
  );
  const [filter, setFilter] = useState('all');
  const [capacity, setCapacity] = useState<Capacity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selection, setSelection] = useState<{ user: string; date?: string } | null>(null);
  const [leaveDialog, setLeaveDialog] = useState<{ user: string; date: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelection(null);
    request<Capacity>('/capacity?start=' + encodeURIComponent(start) + '&days=' + days)
      .then((result) => {
        if (active) {
          setCapacity(result);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [start, days, refresh]);
  async function reload() {
    await onRefresh();
    setRefresh((v) => v + 1);
  }
  const rows = (capacity?.rows || []).filter((r) => filter === 'all' || r.user === filter);
  const cells = rows.flatMap((r) => r.cells);
  const booked = cells.reduce((a, c) => a + c.booked, 0),
    available = cells.reduce((a, c) => a + c.capacity, 0),
    free = cells.reduce((a, c) => a + c.free, 0);
  const overloaded = rows.filter((r) => r.cells.some((c) => c.booked > c.capacity)).length;
  const away = rows.filter((r) => r.cells.some((c) => c.leave)).length;
  const dates = Array.from({ length: days }, (_, i) => shift(start, i));
  const current = rows.find((r) => r.user === selection?.user);
  const selectedCells =
    current?.cells.filter((c) => !selection?.date || c.date === selection.date) || [];
  const taskIds = new Set(selectedCells.flatMap((c) => c.allocations.map((a) => a.taskId)));
  const selectedTasks = data.tasks.filter((t) => taskIds.has(t.id));
  const visibleLeave = data.permissions.manageLeave
    ? data.leave
    : (capacity?.rows || []).flatMap((r) =>
        r.cells
          .filter((c) => c.leave)
          .map((c) => ({
            id: r.user + ':' + c.date,
            user: r.user,
            date: c.date,
            type: c.leave,
            note: '',
          })),
      );
  const shownLeave = visibleLeave
    .filter(
      (l) =>
        (filter === 'all' || l.user === filter) &&
        l.date >= start &&
        l.date <= dates[dates.length - 1],
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="resource-workspace">
      <div className="resource-top">
        <nav className="report-navigation" aria-label="Resource planning views">
          {(
            [
              'capacity',
              'workload',
              'leave',
              ...(data.permissions.manageCalendar ? ['calendar' as const] : []),
              ...(data.permissions.manageCapacityWarnings ? ['warnings' as const] : []),
            ] as const
          ).map((t) => (
            <button
              aria-current={tab === t ? 'page' : undefined}
              key={t}
              onClick={() => {
                if (
                  document.querySelector('[data-unsaved=true]') &&
                  !window.confirm('Discard unsaved calendar changes?')
                )
                  return;
                setTab(t);
                setSelection(null);
              }}
            >
              {t === 'capacity'
                ? 'Capacity'
                : t === 'workload'
                  ? 'Workload'
                  : t === 'calendar'
                    ? 'Working calendar'
                    : t === 'warnings'
                      ? 'Capacity warnings'
                      : 'Leave & availability'}
            </button>
          ))}
        </nav>
        {data.permissions.manageLeave && (
          <button
            className="primary"
            disabled={!data.users.length}
            onClick={() => setLeaveDialog({ user: filter === 'all' ? '' : filter, date: start })}
          >
            + Record leave
          </button>
        )}
      </div>
      <section className="resource-controls">
        <div className="resource-period">
          <button aria-label="Previous period" onClick={() => setStart(shift(start, -days))}>
            ←
          </button>
          <button onClick={() => setStart(monday())}>This week</button>
          <button aria-label="Next period" onClick={() => setStart(shift(start, days))}>
            →
          </button>
          <strong>
            {displayDate(start)} – {displayDate(dates[dates.length - 1])}
          </strong>
        </div>
        <div className="resource-inputs">
          <label>
            Start date
            <input
              aria-label="Start date"
              required
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={start}
              onChange={(e) => {
                if (e.target.value) setStart(e.target.value);
              }}
            />
          </label>
          <label>
            Days
            <select
              aria-label="Days"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {[7, 14, 30].map((v) => (
                <option key={v} value={v}>
                  {v} days
                </option>
              ))}
            </select>
          </label>
          <label>
            Team member filter
            <select
              aria-label="Team member filter"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setSelection(null);
              }}
            >
              <option value="all">Everyone</option>
              {data.users
                .filter((u) => u.resourceEnabled !== false)
                .map((u) => (
                  <option key={u.id}>{u.name}</option>
                ))}
            </select>
          </label>
          <button
            disabled={loading}
            onClick={() => void reload().catch((e) => setError((e as Error).message))}
          >
            Refresh
          </button>
        </div>
      </section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {tab === 'warnings' ? (
        <CapacityWarnings team />
      ) : tab === 'calendar' ? (
        <WorkCalendar onSaved={reload} />
      ) : loading ? (
        <section className="panel" aria-live="polite">
          Loading capacity…
        </section>
      ) : error ? (
        <section className="panel">Capacity could not be loaded. Use Refresh to retry.</section>
      ) : (
        <>
          <div className="report-metrics resource-metrics">
            <article>
              <small>Available capacity</small>
              <strong>
                {n(available)}
                <em> h</em>
              </strong>
              <span>After leave, holidays and reserve</span>
            </article>
            <article>
              <small>Booked / free hours</small>
              <strong>
                {n(booked)}
                <em> / {n(free)} h</em>
              </strong>
              <span>Free hours calculated per person and day</span>
            </article>
            <article className={overloaded ? 'metric-warning' : ''}>
              <small>Overloaded people</small>
              <strong>{overloaded}</strong>
              <span>At least one day above capacity</span>
            </article>
            <article>
              <small>People away</small>
              <strong>{away}</strong>
              <span>With leave in the selected period</span>
            </article>
          </div>
          {tab === 'capacity' && (
            <section className="panel">
              <div className="report-section-heading">
                <div>
                  <h2>Weekly capacity board</h2>
                  <p className="muted">
                    Select a day to see its tasks. Hours are planned from task estimates, not actual
                    hours.
                  </p>
                </div>
              </div>
              <div className="capacity-legend">
                <span>◉ Available</span>
                <span>◉ Fully booked</span>
                <span>◉ Overbooked</span>
                <span>◉ Away / weekend</span>
              </div>
              {!rows.length ? (
                <p className="muted">No team members match this selection.</p>
              ) : (
                <div className="capacity-scroll">
                  <table className="capacity-board">
                    <thead>
                      <tr>
                        <th scope="col">Team member</th>
                        {dates.map((date) => (
                          <th
                            scope="col"
                            key={date}
                            className={weekend(date) ? 'capacity-weekend' : ''}
                          >
                            <small>
                              {new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
                                weekday: 'short',
                              })}
                            </small>
                            {displayDate(date)}
                            <span className="sr-only"> {date}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.user}>
                          <th scope="row">
                            <strong>{row.user}</strong>
                            <small>
                              {row.position || 'Team member'} · {row.capacity} h/day
                            </small>
                          </th>
                          {row.cells.map((c) => {
                            const over = c.booked > c.capacity;
                            return (
                              <td key={c.date}>
                                <button
                                  className={
                                    'capacity-cell ' +
                                    (over
                                      ? 'over'
                                      : c.leave || c.nonWorking
                                        ? 'away'
                                        : c.booked && c.free === 0
                                          ? 'full'
                                          : 'free')
                                  }
                                  aria-label={`${row.user}, ${c.date}, ${n(c.booked)} booked, ${n(c.free)} free${c.leave ? ', ' + c.leave : ''}`}
                                  onClick={() => setSelection({ user: row.user, date: c.date })}
                                >
                                  {(c.booked > 0 || (!c.leave && !c.nonWorking)) && (
                                    <strong>{n(c.booked)} booked</strong>
                                  )}
                                  {c.leave ? (
                                    <strong>{c.leave}</strong>
                                  ) : c.nonWorking && !c.booked ? (
                                    <strong>Non-working day</strong>
                                  ) : null}
                                  <small>
                                    {over
                                      ? n(c.booked - c.capacity) + ' h overbooked'
                                      : c.leave || c.nonWorking
                                        ? 'No capacity'
                                        : n(c.free) + ' h free'}
                                  </small>
                                  <div className="capacity-fill">
                                    <i
                                      style={{
                                        width:
                                          Math.min(
                                            100,
                                            c.capacity
                                              ? (c.booked / c.capacity) * 100
                                              : c.booked
                                                ? 100
                                                : 0,
                                          ) + '%',
                                      }}
                                    />
                                  </div>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="muted capacity-explanation">
                Task estimates follow the configured working days and holidays between planned start
                and finish. Without a finish date, daily capacity after the reserve is used. Leave
                stays visible as a conflict; non-working schedules show zero-capacity bookings.
              </p>
            </section>
          )}
          {tab === 'workload' && data.permissions.assignTasks && (
            <section className="panel">
              <h2>Plan workflow tasks</h2>
              <p className="muted">
                Schedule upcoming objects before they start. Workflow prerequisites still block
                execution. Unassigned tasks and tasks without dates do not appear as personal
                bookings.
              </p>
              {data.tasks
                .filter((t) => isOpenTask(t) && (filter === 'all' || t.assignee === filter))
                .map((t) => (
                  <Assignment
                    key={
                      t.id +
                      ':' +
                      t.assignee +
                      ':' +
                      t.mhEstimate +
                      ':' +
                      t.startDate +
                      ':' +
                      t.dueDate
                    }
                    task={t}
                    data={data}
                    onSaved={reload}
                  />
                ))}
            </section>
          )}
          {tab === 'workload' && (
            <section className="panel">
              <div className="report-section-heading">
                <div>
                  <h2>Workload by person</h2>
                  <p className="muted">
                    Hours within the selected period. Select a person to review or reassign their
                    booked tasks.
                  </p>
                </div>
              </div>
              {rows.length ? (
                <div className="report-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Team member</th>
                        <th scope="col">Booked hours</th>
                        <th scope="col">Capacity</th>
                        <th scope="col">Free hours</th>
                        <th scope="col">Utilisation</th>
                        <th scope="col">Overbooked days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const b = r.cells.reduce((a, c) => a + c.booked, 0),
                          c = r.cells.reduce((a, c) => a + c.capacity, 0);
                        return (
                          <tr key={r.user}>
                            <td>
                              <button
                                className="report-drilldown"
                                onClick={() => setSelection({ user: r.user })}
                              >
                                {r.user}
                              </button>
                            </td>
                            <td>{n(b)} h</td>
                            <td>{n(c)} h</td>
                            <td>{n(r.cells.reduce((a, c) => a + c.free, 0))} h</td>
                            <td>
                              {c
                                ? n((b / c) * 100) + '%'
                                : b
                                  ? 'Booked without capacity'
                                  : 'No capacity'}
                            </td>
                            <td>{r.cells.filter((c) => c.booked > c.capacity).length}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No people match the selected filter.</p>
              )}
            </section>
          )}
          {tab === 'leave' && (
            <section className="panel">
              <h2>Recorded leave</h2>
              <p className="muted">
                Absences within the selected period. Choose a different date range to see other
                records.
              </p>
              {!shownLeave.length ? (
                <div className="report-empty">
                  <h3>No leave recorded in this period</h3>
                  <p>Record leave, training or other unavailability to keep capacity accurate.</p>
                </div>
              ) : (
                shownLeave.map((l) => (
                  <p className="leave-record" key={l.id}>
                    {l.user} · {l.date} · {l.type}
                    {l.note && <small>{l.note}</small>}
                    {data.permissions.manageLeave && (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError('');
                          try {
                            await request('/leave/' + encodeURIComponent(l.id), {
                              method: 'DELETE',
                            });
                            await reload();
                            setMessage('Leave removed');
                          } catch (e) {
                            setError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Remove leave
                      </button>
                    )}
                  </p>
                ))
              )}
            </section>
          )}
          {selection && current && (
            <section className="panel resource-detail" aria-label="Selected resource tasks">
              <div className="report-section-heading">
                <div>
                  <h2>
                    {selection.user} ·{' '}
                    {selection.date ? displayDate(selection.date) : 'Selected period'}
                  </h2>
                  <p className="muted">
                    {n(selectedCells.reduce((a, c) => a + c.booked, 0))} h booked ·{' '}
                    {n(selectedCells.reduce((a, c) => a + c.capacity, 0))} h capacity
                  </p>
                </div>
                <button onClick={() => setSelection(null)}>Close details</button>
              </div>
              {selectedTasks.length ? (
                selectedTasks.map((t) => (
                  <Assignment
                    key={t.id + ':' + t.assignee}
                    task={t}
                    data={data}
                    onSaved={async () => {
                      await reload();
                      setMessage('Task assignment saved');
                    }}
                  />
                ))
              ) : (
                <p className="muted">No tasks are booked for this selection.</p>
              )}
              {data.permissions.manageLeave && selection.date && (
                <button
                  onClick={() => setLeaveDialog({ user: selection.user, date: selection.date! })}
                >
                  Record leave for this day
                </button>
              )}
            </section>
          )}
        </>
      )}
      {leaveDialog && (
        <LeaveDialog
          data={data}
          initial={leaveDialog}
          onClose={() => setLeaveDialog(null)}
          onSave={async () => {
            await reload();
            setTab('leave');
            setMessage('Leave saved');
          }}
        />
      )}
    </div>
  );
}
