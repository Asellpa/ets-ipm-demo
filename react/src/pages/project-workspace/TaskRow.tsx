import { useState } from 'react';
import { request } from '../../api';
import TimeLog from '../../components/TimeLog';
import ToneSelect from '../../components/ToneSelect';
import { canApproveTaskTime } from '../../lib/task-access';
import { taskStatuses } from '../../project-utils';
import { type Session, type Task } from '../../types/api';

/**
 * Offer task changes and time recording for the current object using its returned access and lock state.
 */
export function TaskRow({
  task,
  data,
  canUpdate,
  canLog,
  parentBusy,
  onSaved,
}: {
  task: Task;
  data: Session;
  canUpdate: boolean;
  canLog: boolean;
  parentBusy: boolean;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function setStatus(status: string) {
    setBusy(true);
    setError('');
    try {
      await request('/tasks/' + encodeURIComponent(task.id), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="linked-task">
      <div className="project-task-row">
        <div>
          <strong>{task.title}</strong>
          <small>
            {task.assignee} · {task.mhEstimate || 0} estimated hours
          </small>
        </div>
        <label>
          Status
          <ToneSelect
            kind={'status'}
            aria-label={'Status for ' + task.title}
            disabled={!canUpdate || busy || parentBusy}
            value={task.status || 'To Do'}
            onChange={(e) => void setStatus(e.target.value)}
          >
            {[...new Set([...taskStatuses, task.status || 'To Do'])].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </ToneSelect>
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {(canLog ||
        !!task.timeEntries?.length ||
        canApproveTaskTime(task, data) ||
        !!task.zeroHoursApproval) && (
        <TimeLog task={task} data={data} canLog={canLog} onSaved={onSaved} />
      )}
    </div>
  );
}
