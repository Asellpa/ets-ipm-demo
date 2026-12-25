const { calendar } = require('./demo-configuration'),
  { workToday } = require('./work-date'),
  { isResource } = require('./resource-policy');
const excluded = new Set([
  'Completed',
  'Lost/Cancelled',
  'Not Required',
  'No-Go (Client)',
  'No-Go (DOA)',
  'Lost (DOA)',
]);
// Uses the same allocation rules as the capacity board. Holidays/weekends are skipped
// when determining consecutive working days. Leave reduces that person's capacity.
function scan(db, spreadHours, at = new Date()) {
  const cal = calendar(db),
    today = workToday(cal.timeZone, at),
    days = [];
  for (let i = 0; i < 60; i++) {
    const d = new Date(today + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    if (cal.workingDays.includes(d.getUTCDay()) && !cal.holidays.includes(key)) days.push(key);
  }
  const projectIds = new Set(db.projects.map((p) => p.id));
  const booked = new Map();
  for (const t of db.tasks) {
    if (
      !t.assigneeId ||
      Number(t.level || 3) < 3 ||
      excluded.has(t.status) ||
      !projectIds.has(t.projectId)
    )
      continue;
    const allocation =
        t.plannedAllocations ||
        spreadHours(
          t.startDate,
          Number(t.mhEstimate || 0),
          Math.max(0.25, Number(db.settings.standardHoursPerDay || 8) - cal.reserveHours),
          t.dueDate,
          cal,
        ),
      byDay = booked.get(t.assigneeId) || {};
    for (const date of days) byDay[date] = (byDay[date] || 0) + Number(allocation[date] || 0);
    booked.set(t.assigneeId, byDay);
  }
  const result = new Map();
  for (const user of db.users.filter((u) => u.active && isResource(u))) {
    let streak = [];
    for (const date of days) {
      const capacity = db.leave.some((l) => l.userId === user.id && l.date === date)
        ? 0
        : Math.max(
            0,
            Number(user.capacity || db.settings.standardHoursPerDay || 8) - cal.reserveHours,
          );
      if ((booked.get(user.id)?.[date] || 0) > capacity + 0.0001) streak.push(date);
      else streak = [];
      if (streak.length === 3) {
        result.set(user.id, streak);
        break;
      }
    }
  }
  return result;
}
/**
 * Persist conflicts across scans; checklist acknowledgements and notification reads must not resolve them.
 */
function sync(db, ctx, at = new Date()) {
  const current = scan(db, ctx.spreadHours, at),
    today = workToday(calendar(db).timeZone, at);
  let changed = false;
  db.capacityWarnings ||= [];
  for (const [uid, dates] of current) {
    if (db.capacityWarnings.some((w) => w.userId === uid && w.status === 'Open')) continue;
    const person = db.users.find((u) => u.id === uid);
    const warning = {
      id: ctx.id('capacity'),
      userId: uid,
      user: person.name,
      workingDates: dates,
      timeZone: calendar(db).timeZone,
      status: 'Open',
      revision: 1,
      openedAt: at.toISOString(),
      notes: [],
    };
    db.capacityWarnings.unshift(warning);
    ctx.audit(db, null, 'Capacity warning opened', {
      entityType: 'capacity-warning',
      entityId: warning.id,
      capacityUserId: uid,
    });
    changed = true;
  }
  for (const warning of db.capacityWarnings.filter((w) => w.status === 'Open')) {
    if (warning.lastReminderDate === today) continue;
    const recipients = db.users
      .filter(
        (u) => u.active && (u.id === warning.userId || ctx.perms(db, u).manageCapacityWarnings),
      )
      .map((u) => ({ userId: u.id }));
    if (recipients.length) {
      ctx.notify(
        db,
        'Capacity review required: ' +
          warning.user +
          '. This warning stays open until a lead resolves it.',
        recipients,
      );
      Object.assign(db.notifications[0], {
        capacityWarningId: warning.id,
        capacityUserId: warning.userId,
      });
    }
    warning.lastReminderDate = today;
    changed = true;
  }
  return { current, changed };
}
function view(db, user, ps, current, team = false) {
  return db.capacityWarnings
    .filter((w) => (team ? ps.manageCapacityWarnings : w.userId === user.id))
    .map((w) => ({
      ...w,
      stillOverbooked: current.has(w.userId),
      canResolve: !!ps.manageCapacityWarnings && w.status === 'Open' && !current.has(w.userId),
    }));
}
/**
 * Expose scoped warnings and permit a reasoned lead resolution only after the underlying conflict is fixed.
 */
async function handle(ctx) {
  const { req, res, url, db, user, ps, body, send, audit, write, now } = ctx;
  if (!/^\/api\/capacity-warnings(?:\/[^/]+\/(?:resolve|notes))?$/.test(url.pathname)) return false;
  const result = sync(db, ctx);
  if (result.changed) write(db);
  if (req.method === 'GET' && url.pathname === '/api/capacity-warnings') {
    const team = url.searchParams.get('scope') === 'team';
    if (team && !ps.manageCapacityWarnings) {
      send(res, 403, { error: 'Review capacity warnings permission required' });
      return true;
    }
    send(res, 200, {
      warnings: view(db, user, ps, result.current, team),
      canManage: !!ps.manageCapacityWarnings,
    });
    return true;
  }
  const [, wid, action] =
    url.pathname.match(/^\/api\/capacity-warnings\/([^/]+)\/(resolve|notes)$/) || [];
  if (req.method !== 'POST' || !wid) {
    send(res, 405, { error: 'Unsupported capacity warning action' });
    return true;
  }
  const warning = db.capacityWarnings.find((w) => w.id === wid);
  if (!warning || (!ps.manageCapacityWarnings && warning.userId !== user.id)) {
    send(res, 404, { error: 'Capacity warning not found' });
    return true;
  }
  if (action === 'resolve' && !ps.manageCapacityWarnings) {
    send(res, 403, { error: 'Only an authorised lead can resolve a capacity warning' });
    return true;
  }
  const b = await body(req);
  if (warning.revision !== b.expectedRevision || warning.status !== 'Open') {
    send(res, 409, { error: 'Warning changed or was resolved. Reload before saving.' });
    return true;
  }
  const text = action === 'resolve' ? b.reason : b.note;
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
    send(res, 422, { error: 'Enter a reason or blocker note of 1–2000 characters' });
    return true;
  }
  if (action === 'resolve') {
    if (result.current.has(warning.userId)) {
      send(res, 409, {
        error: 'Three consecutive working days remain overbooked. Resolve the allocations first.',
      });
      return true;
    }
    Object.assign(warning, {
      status: 'Resolved',
      resolvedById: user.id,
      resolvedBy: user.name,
      resolvedAt: now(),
      resolutionReason: text.trim(),
    });
    audit(db, user, 'Capacity warning resolved', {
      entityType: 'capacity-warning',
      entityId: wid,
      capacityUserId: warning.userId,
      comment: text.trim(),
      changes: [{ field: 'status', from: 'Open', to: 'Resolved' }],
    });
  } else {
    if (warning.notes.length >= 200) {
      send(res, 422, { error: 'This warning has reached its note limit' });
      return true;
    }
    warning.notes.push({ userId: user.id, user: user.name, text: text.trim(), at: now() });
    audit(db, user, 'Capacity blocker note added', {
      entityType: 'capacity-warning',
      entityId: wid,
      capacityUserId: warning.userId,
      comment: text.trim(),
    });
  }
  warning.revision++;
  write(db);
  send(res, 200, { ok: true });
  return true;
}
module.exports = { scan, sync, view, handle };
