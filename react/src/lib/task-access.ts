import type { Session, Task } from '../types/api';

/**
 * Prefer the immutable account ID when present; retain the server-supplied legacy-name fallback.
 */
export function isTaskAssignee(
  task: { assignee?: string; assigneeId?: string | null },
  data: Session,
) {
  return data.actorId && Object.hasOwn(task, 'assigneeId')
    ? task.assigneeId === data.actorId
    : task.assignee === data.user;
}

/**
 * Resolve the current resource by ID, accepting a legacy display name only when it is unique.
 */
export function sessionUser(data: Session) {
  return data.actorId
    ? data.users.find((u) => u.id === data.actorId)
    : data.users.filter((u) => u.name === data.user).length === 1
      ? data.users.find((u) => u.name === data.user)
      : undefined;
}

/**
 * Decide whether to offer lead time-approval controls. The server repeats scope and capability checks.
 */
export function canApproveTaskTime(task: Task, data: Session) {
  const p = data.projects.find((p) => p.id === task.projectId),
    me = sessionUser(data);
  return (
    !!data.permissions.manageTime &&
    !!data.permissions.updateActualMH &&
    !!(
      data.permissions.manageTeam ||
      data.permissions.manageUsers ||
      (me && [p?.managerId, p?.supervisorId].includes(me.id))
    )
  );
}

/**
 * Gate the time-entry UI by resource eligibility, task locks and ownership/lead authority.
 * The API remains responsible for dates, totals, approval reasons and record access.
 */
export function canRecordTaskTime(task: Task, data: Session) {
  return (
    !!data.permissions.updateActualMH &&
    !task.workflowLocked &&
    Number(task.level || 3) >= 3 &&
    !!task.assigneeId &&
    (canApproveTaskTime(task, data) ||
      (isTaskAssignee(task, data) && sessionUser(data)?.resourceEnabled !== false))
  );
}
