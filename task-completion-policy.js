const crypto = require('node:crypto');
function required(db) {
  return db.settings?.taskCompletionRequiresTime !== false;
}
function hasHours(t) {
  return (t.timeEntries || []).some((e) => Number(e.hours) > 0);
}
/**
 * Bind zero-hours approval to the task's current title, assignee, estimate and workflow object.
 * A scope change must not silently reuse approval for different work.
 */
function scope(t) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        title: t.title,
        assigneeId: t.assigneeId || null,
        mhEstimate: t.mhEstimate || 0,
        workflowNodeId: t.workflowNodeId || '',
      }),
    )
    .digest('hex');
}
/**
 * Accept only recorded approval evidence whose saved scope still matches the task.
 */
function validZero(t) {
  return (
    !!t.zeroHoursApproval &&
    !hasHours(t) &&
    Number(t.mhActual || 0) === 0 &&
    t.zeroHoursApproval.scope === scope(t)
  );
}
function version(t) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        scope: scope(t),
        status: t.status,
        mhActual: t.mhActual || 0,
        entries: (t.timeEntries || []).map((e) => [e.id, e.revision || 1, e.hours]),
        approval: t.zeroHoursApproval || null,
      }),
    )
    .digest('hex');
}
function validCompletion(db, t) {
  return (
    !required(db) ||
    Number(t.level || 3) < 3 ||
    t.status !== 'Completed' ||
    hasHours(t) ||
    validZero(t)
  );
}
/**
 * Require both time capabilities and an authorised lead/administrative scope for another person's time approval.
 */
function canApprove(p, user, ps) {
  return (
    !!ps.manageTime &&
    !!ps.updateActualMH &&
    !!([p.managerId, p.supervisorId].includes(user.id) || ps.manageTeam || ps.manageUsers)
  );
}
function approve(t, p, user, ps, reason) {
  if (!canApprove(p, user, ps))
    return {
      status: 403,
      error:
        'A named project lead or staff administrator with staff-time approval permission must approve zero hours',
    };
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 2000)
    return { status: 422, error: 'Enter a zero-hours approval reason of 1–2000 characters' };
  if (Number(t.mhActual || 0) > 0 || hasHours(t))
    return {
      status: 422,
      error: 'This task has actual time; a zero-hours approval is not applicable',
    };
  t.zeroHoursApproval = {
    approvedById: user.id,
    approvedBy: user.name,
    approvedAt: new Date().toISOString(),
    reason: reason.trim(),
    scope: scope(t),
  };
  return null;
}
/**
 * Block individual task completion without positive dated work or current authorised zero-hours evidence.
 * Client-supplied history or aggregate totals are not substitutes for that evidence.
 */
function completion(db, t, p, user, ps, body = {}) {
  if (
    !required(db) ||
    Number(t.level || 3) < 3 ||
    t.status !== 'Completed' ||
    hasHours(t) ||
    validZero(t)
  )
    return null;
  if (body.zeroHoursReason !== undefined) return approve(t, p, user, ps, body.zeroHoursReason);
  return {
    status: 409,
    error:
      'Record dated time or obtain a lead-approved zero-hours reason before completing this task',
  };
}
async function handle(ctx) {
  const { req, res, url, db, user, ps, body, send, audit, write, project, canReadTask, WF } = ctx;
  if (url.pathname === '/api/task-completion-policy') {
    if (!ps.manageSettings) {
      send(res, 403, { error: 'Manage Settings permission required' });
      return true;
    }
    const value = required(db),
      configVersion = require('./demo-configuration').configVersion(value);
    if (req.method === 'GET') {
      send(res, 200, { required: value, version: configVersion });
      return true;
    }
    if (req.method !== 'PUT') {
      send(res, 405, { error: 'Use GET or PUT' });
      return true;
    }
    const b = await body(req);
    if (b.expectedVersion !== configVersion) {
      send(res, 409, { error: 'Completion rules changed. Reload before saving.' });
      return true;
    }
    if (typeof b.required !== 'boolean') {
      send(res, 422, { error: 'Require time must be true or false' });
      return true;
    }
    db.settings.taskCompletionRequiresTime = b.required;
    audit(db, user, 'Updated task completion policy', {
      entityType: 'settings',
      changes: [{ field: 'taskCompletionRequiresTime', from: value, to: b.required }],
    });
    write(db);
    send(res, 200, { ok: true });
    return true;
  }
  const m = url.pathname.match(/^\/api\/tasks\/([^/]+)\/zero-hours-approval$/);
  if (!m) return false;
  if (req.method !== 'POST') {
    send(res, 405, { error: 'Use POST to approve zero hours' });
    return true;
  }
  const t = db.tasks.find((t) => t.id === m[1]),
    p = t && project(db, t.projectId);
  if (!t || !canReadTask(t, ps, p, db, user)) {
    send(res, 404, { error: 'Task not found' });
    return true;
  }
  if (!canApprove(p, user, ps)) {
    send(res, 403, {
      error: 'Staff-time approval permission and project lead or staff management access required',
    });
    return true;
  }
  if (
    Number(t.level || 3) < 3 ||
    ['Not Required', 'Lost/Cancelled', 'No-Go (Client)', 'No-Go (DOA)', 'Lost (DOA)'].includes(
      t.status,
    ) ||
    !WF.canUpdateTask(db, p, user, ps, t)
  ) {
    send(res, 403, {
      error: 'Approve zero hours on an active individual task; workflow locks still apply',
    });
    return true;
  }
  const b = await body(req);
  if (b.expectedVersion !== version(t)) {
    send(res, 409, { error: 'Task changed. Reload the time log before approving.' });
    return true;
  }
  const previous = t.zeroHoursApproval || null;
  const error = approve(t, p, user, ps, b.reason);
  if (error) {
    send(res, error.status, { error: error.error });
    return true;
  }
  if (t.workflowNodeId) db.projectWorkflows[p.id].revision++;
  audit(db, user, 'Approved zero hours on ' + t.wbs, {
    entityType: 'task',
    entityId: t.id,
    projectId: p.id,
    workflowNodeId: t.workflowNodeId,
    comment: t.zeroHoursApproval.reason,
    changes: [{ field: 'zeroHoursApproval', from: previous, to: t.zeroHoursApproval }],
  });
  write(db);
  send(res, 200, { ok: true });
  return true;
}
module.exports = {
  validCompletion,
  required,
  hasHours,
  scope,
  validZero,
  version,
  canApprove,
  approve,
  completion,
  handle,
};
