import { useState } from 'react';
import { request } from '../../api';
import { type Session, type Task } from '../../types/api';

/**
 * Edit an eligible task's planned owner/dates/hours; saving is not automatic rescheduling or actual-time logging.
 */
export function Assignment({
  task,
  data,
  onSaved,
}: {
  task: Task;
  data: Session;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState(task.assignee || 'Unassigned');
  const [estimate, setEstimate] = useState(task.mhEstimate || 0);
  const [start, setStart] = useState(task.startDate || '');
  const [finish, setFinish] = useState(task.dueDate || '');
  const [custom, setCustom] = useState(!!task.plannedAllocations);
  const [allocations, setAllocations] = useState(
    Object.entries(task.plannedAllocations || {}).map(([date, hours]) => ({ date, hours })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="resource-assignment">
      <div>
        <strong>{task.title}</strong>
        <small>
          {data.projects.find((p) => p.id === task.projectId)?.title} · {task.wbs} · {task.status}
        </small>
      </div>
      {data.permissions.assignTasks ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              if (custom && new Set(allocations.map((a) => a.date)).size !== allocations.length)
                throw new Error('Use each allocation date only once');
              await request('/tasks/' + encodeURIComponent(task.id), {
                method: 'PATCH',
                body: JSON.stringify({
                  assignee: value,
                  mhEstimate: estimate,
                  startDate: start,
                  dueDate: finish,
                  plannedAllocations: custom
                    ? Object.fromEntries(allocations.map((a) => [a.date, a.hours]))
                    : null,
                }),
              });
              await onSaved();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <select
            aria-label={'Assign ' + task.title}
            value={value}
            disabled={busy}
            onChange={(e) => setValue(e.target.value)}
          >
            <option>Unassigned</option>
            {data.users
              .filter(
                (u) =>
                  u.active !== false &&
                  u.resourceEnabled !== false &&
                  (!task.defaultRoleId ||
                    u.profileId === task.defaultRoleId ||
                    u.id === task.assigneeId),
              )
              .map((u) => (
                <option key={u.id}>{u.name}</option>
              ))}
          </select>
          <label>
            Estimated hours
            <input
              aria-label={'Estimated hours for ' + task.title}
              type="number"
              min="0"
              step="0.01"
              value={estimate}
              onChange={(e) => setEstimate(Number(e.target.value))}
            />
          </label>
          <label>
            Planned start
            <input
              aria-label={'Planned start for ' + task.title}
              required
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Planned finish
            <input
              aria-label={'Planned finish for ' + task.title}
              type="date"
              min={start || '1900-01-01'}
              max="2100-12-31"
              value={finish}
              onChange={(e) => setFinish(e.target.value)}
            />
          </label>
          <details>
            <summary>Daily allocation</summary>
            <label>
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => setCustom(e.target.checked)}
              />
              Set hours by date
            </label>
            {custom && (
              <>
                <p className="muted">
                  Total must equal {estimate} h. Leave and weekends remain visible as conflicts.
                </p>
                {allocations.map((a, i) => (
                  <div className="toolbar" key={i}>
                    <label>
                      Allocation date
                      <input
                        required
                        type="date"
                        min={start || '1900-01-01'}
                        max={finish || '2100-12-31'}
                        value={a.date}
                        onChange={(e) =>
                          setAllocations((prev) =>
                            prev.map((v, j) => (j === i ? { ...v, date: e.target.value } : v)),
                          )
                        }
                      />
                    </label>
                    <label>
                      Allocated hours
                      <input
                        required
                        type="number"
                        min="0.01"
                        max="24"
                        step="0.01"
                        value={a.hours}
                        onChange={(e) =>
                          setAllocations((prev) =>
                            prev.map((v, j) =>
                              j === i ? { ...v, hours: Number(e.target.value) } : v,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setAllocations((prev) => prev.filter((_, j) => i !== j))}
                    >
                      Remove day
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setAllocations((prev) => [...prev, { date: start, hours: 0 }])}
                >
                  + Add day
                </button>
              </>
            )}
          </details>
          <button disabled={busy || task.workflowPlanningAllowed === false}>Save assignment</button>
        </form>
      ) : (
        <span>{task.assignee || 'Unassigned'}</span>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
