// Private security history. Only explicitly selected server metadata is retained.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const TYPES = [
  'backend_started',
  'login',
  'logout',
  'account_created',
  'account_updated',
  'account_offboarded',
  'password_reset',
];
const OUTCOMES = ['attempt', 'success', 'failure', 'blocked'];
const REASONS = [
  'accepted',
  'invalid_password',
  'credential_unavailable',
  'unknown_account',
  'user_id_mismatch',
  'inactive_account',
  'rate_limited',
  'origin_rejected',
  'identity_managed_externally',
  'request_rejected',
  'operation_failed',
  'logging_unavailable',
];
const FIELDS = [
  'name',
  'username',
  'userId',
  'email',
  'position',
  'profileId',
  'capacity',
  'active',
  'profileDetails',
];
const text = (v, max = 160) => (typeof v === 'string' ? v.slice(0, max) : undefined);
function account(user) {
  if (!user || typeof user !== 'object') return null;
  return Object.fromEntries(
    Object.entries({
      id: text(user.id),
      username: text(user.username),
      userId: text(user.userId),
      active: typeof user.active === 'boolean' ? user.active : undefined,
      profileId: text(user.profileId),
    }).filter(([, v]) => v !== undefined),
  );
}
/**
 * Allowlist event metadata before storage so credentials, request bodies and private staff values are never logged.
 */
function clean(event) {
  if (!event || !TYPES.includes(event.type) || !OUTCOMES.includes(event.outcome)) return null;
  if (
    typeof event.id !== 'string' ||
    !/^\d{13}-[a-f0-9-]{36}$/.test(event.id) ||
    typeof event.ts !== 'string' ||
    !Number.isFinite(Date.parse(event.ts))
  )
    return null;
  const result = {
    id: text(event.id, 80),
    ts: text(event.ts, 30),
    type: event.type,
    outcome: event.outcome,
    backendVersion: text(event.backendVersion, 80),
    instanceId: text(event.instanceId, 80),
    authMode: event.authMode === 'proxy' ? 'proxy' : 'local',
    actor: account(event.actor),
    account: account(event.account),
  };
  if (event.previousAccount) result.previousAccount = account(event.previousAccount);
  if (REASONS.includes(event.reason)) result.reason = event.reason;
  if (typeof event.requestId === 'string') result.requestId = text(event.requestId, 80);
  if (Number.isInteger(event.httpStatus) && event.httpStatus >= 100 && event.httpStatus <= 599)
    result.httpStatus = event.httpStatus;
  if (Array.isArray(event.changedFields))
    result.changedFields = [
      ...new Set(event.changedFields.filter((f) => [...FIELDS, 'password'].includes(f))),
    ];
  if (event.type === 'backend_started') {
    result.storageMode = event.storageMode === 'postgres' ? 'postgres' : 'json';
    if (result.storageMode === 'json') result.dataDirectory = text(event.dataDirectory, 1000);
  }
  return result;
}
function describe(method, pathname) {
  if (method === 'POST' && pathname === '/api/login') return { type: 'login' };
  if (method === 'POST' && pathname === '/api/logout') return { type: 'logout' };
  if (method === 'POST' && ['/api/admin/users', '/api/users'].includes(pathname))
    return { type: 'account_created' };
  let m = pathname.match(/^\/api\/admin\/users\/([^/]+)(?:\/(password|offboard))?$/);
  if (m) {
    if (method === 'PATCH' && !m[2]) return { type: 'account_updated', targetId: m[1] };
    if (method === 'POST' && m[2])
      return {
        type: m[2] === 'password' ? 'password_reset' : 'account_offboarded',
        targetId: m[1],
      };
  }
  m = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (m && ['PATCH', 'DELETE'].includes(method))
    return { type: method === 'PATCH' ? 'account_updated' : 'account_offboarded', targetId: m[1] };
  return null;
}
function filters(params) {
  const limit = Number(params.get('limit') || 50),
    type = params.get('type') || '',
    outcome = params.get('outcome') || '',
    search = params.get('account') || '';
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (type && !TYPES.includes(type)) ||
    (outcome && !OUTCOMES.includes(outcome)) ||
    search.length > 160
  )
    throw Object.assign(Error('Choose valid security-event filters and a limit of 1–100.'), {
      statusCode: 422,
    });
  const date = (key) => {
    const v = params.get(key);
    if (!v) return '';
    const valid =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v) &&
      Number.isFinite(Date.parse(v));
    if (!valid || new Date(v).toISOString() !== (v.includes('.') ? v : v.replace('Z', '.000Z')))
      throw Object.assign(Error('Security-event date filters must be valid UTC timestamps.'), {
        statusCode: 422,
      });
    return new Date(v).toISOString();
  };
  const from = date('from'),
    to = date('to');
  if (from && to && from >= to)
    throw Object.assign(Error('The end date must be after the start date.'), { statusCode: 422 });
  return {
    limit,
    type,
    outcome,
    account: search.trim().toLowerCase(),
    from,
    to,
    cursor: params.get('cursor') || '',
  };
}
function matches(event, f) {
  const identities = [event.account, event.previousAccount]
    .filter(Boolean)
    .flatMap((a) => [a.id, a.username, a.userId])
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return (
    (!f.type || event.type === f.type) &&
    (!f.outcome || event.outcome === f.outcome) &&
    (!f.account || identities.includes(f.account)) &&
    (!f.from || event.ts >= f.from) &&
    (!f.to || event.ts < f.to)
  );
}
/**
 * Read bounded pages of private local security history instead of loading the entire log into bootstrap.
 */
function filePage(file, f) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw Error('Security history is not a regular file');
  let end = stat.size;
  if (f.cursor) {
    if (!/^file:\d+$/.test(f.cursor))
      throw Object.assign(Error('Invalid security-event cursor.'), { statusCode: 422 });
    end = Number(f.cursor.slice(5));
    if (!Number.isSafeInteger(end) || end < 0 || end > stat.size)
      throw Object.assign(Error('Security history changed. Reload the latest events.'), {
        statusCode: 422,
      });
  }
  const start = Math.max(0, end - 1024 * 1024),
    buffer = Buffer.alloc(end - start),
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  let count = 0;
  try {
    while (count < buffer.length) {
      const n = fs.readSync(fd, buffer, count, buffer.length - count, start + count);
      if (!n) break;
      count += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  const bytes = buffer.subarray(0, count),
    first = start ? bytes.indexOf(10) + 1 : 0,
    events = [];
  let lineEnd = bytes.length,
    next = start + (first || 0),
    damagedEntries = 0;
  if (start && first === 0)
    return { events: [], nextCursor: start ? 'file:' + start : null, damagedEntries: 1 };
  while (lineEnd > first) {
    if (bytes[lineEnd - 1] === 10) lineEnd--;
    if (lineEnd <= first) {
      next = start + first;
      break;
    }
    const previous = bytes.lastIndexOf(10, lineEnd - 1),
      lineStart = Math.max(first, previous + 1),
      raw = bytes.subarray(lineStart, lineEnd).toString('utf8');
    next = start + lineStart;
    lineEnd = lineStart;
    if (!raw.trim()) continue;
    let event;
    try {
      event = clean(JSON.parse(raw));
    } catch {
      event = null;
    }
    if (!event) {
      damagedEntries++;
      continue;
    }
    if (matches(event, f)) events.push(event);
    if (events.length >= f.limit) break;
  }
  return { events, nextCursor: next > 0 ? 'file:' + next : null, damagedEntries };
}
/**
 * Provide a private append/query adapter for the selected store; normal domain exports must not expose this history.
 */
function create({ dataDir, version, store, authMode = 'local' }) {
  const file = path.join(dataDir, 'security-events.jsonl'),
    instanceId = crypto.randomUUID();
  let unavailable = false;
  function entry(meta) {
    return clean({
      ...meta,
      id: Date.now().toString().padStart(13, '0') + '-' + crypto.randomUUID(),
      ts: new Date().toISOString(),
      backendVersion: version,
      instanceId,
      authMode,
    });
  }
  async function record(meta) {
    const event = entry(meta);
    if (!event) throw Error('Invalid security event');
    try {
      if (store) await store.appendSecurityEvent(event);
      else {
        let separator = '';
        if (fs.existsSync(file)) {
          const stat = fs.lstatSync(file);
          if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Invalid security history file');
          if (stat.size) {
            const tail = Buffer.alloc(1),
              read = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
            try {
              if (fs.readSync(read, tail, 0, 1, stat.size - 1) && tail[0] !== 10) separator = '\n';
            } finally {
              fs.closeSync(read);
            }
          }
        }
        const fd = fs.openSync(
          file,
          fs.constants.O_APPEND |
            fs.constants.O_CREAT |
            fs.constants.O_WRONLY |
            (fs.constants.O_NOFOLLOW || 0),
          0o600,
        );
        try {
          fs.writeFileSync(fd, separator + JSON.stringify(event) + '\n');
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
      }
      unavailable = false;
      return event;
    } catch {
      unavailable = true;
      throw Object.assign(
        Error('Security history is unavailable. No account operation was started.'),
        { statusCode: 503 },
      );
    }
  }
  function initialise(req, description) {
    if (description) req.securityEvent = { ...description };
  }
  async function begin(req, db, user) {
    const event = req.securityEvent;
    if (!event || event.started) return;
    event.actor = account(user);
    event.db = db;
    if (event.targetId) {
      const target = db.users.find((u) => u.id === event.targetId);
      event.account = account(target);
      event.previousAccount = account(target);
      event.before = Object.fromEntries(
        FIELDS.map((k) => [k, JSON.stringify(target?.[k] ?? null)]),
      );
    }
    if (event.type === 'account_created') event.beforeIds = new Set(db.users.map((u) => u.id));
    await record({ ...event, reason: undefined, outcome: 'attempt', requestId: req.requestId });
    event.started = true;
  }
  function loginAccount(req, db, login, uid) {
    const exact = db.users.find(
      (u) =>
        (String(u.username || '').toLowerCase() === login ||
          String(u.name || '').toLowerCase() === login) &&
        String(u.userId || '') === uid,
    );
    const named = db.users.filter(
      (u) =>
        String(u.username || '').toLowerCase() === login ||
        String(u.name || '').toLowerCase() === login,
    );
    const target = exact || (named.length === 1 ? named[0] : null);
    if (req.securityEvent) {
      req.securityEvent.account = account(target);
      req.securityEvent.reason = exact
        ? 'invalid_password'
        : target
          ? 'user_id_mismatch'
          : 'unknown_account';
    }
    return exact;
  }
  async function complete(req, res) {
    const event = req.securityEvent;
    if (!event || event.finished) return;
    event.finished = true;
    const status = res._pendingResponse?.code || res.statusCode || 500,
      success = status < 400;
    if (success && event.db && event.targetId)
      event.account = account(event.db.users.find((u) => u.id === event.targetId));
    if (success && event.beforeIds) {
      const added = event.db.users.filter((u) => !event.beforeIds.has(u.id));
      if (added.length === 1) event.account = account(added[0]);
    }
    if (success && event.before) {
      const target = event.db.users.find((u) => u.id === event.targetId);
      event.changedFields = FIELDS.filter(
        (k) => event.before[k] !== JSON.stringify(target?.[k] ?? null),
      );
    }
    if (success && event.type === 'password_reset') event.changedFields = ['password'];
    const outcome = success ? 'success' : [403, 405, 429].includes(status) ? 'blocked' : 'failure';
    try {
      await record({
        ...event,
        outcome,
        httpStatus: status,
        reason: success
          ? 'accepted'
          : event.reason || (status < 500 ? 'request_rejected' : 'operation_failed'),
        requestId: req.requestId,
      });
    } catch {
      // A JSON account write may already have committed. Retain its earlier attempt
      // and report degraded logging instead of incorrectly claiming the write failed.
      console.error(
        JSON.stringify({
          event: 'security_log_write_failed',
          requestId: req.requestId,
          backendVersion: version,
        }),
      );
      if (res._pendingResponse) res._pendingResponse.headers['X-Security-Log-Status'] = 'degraded';
    }
  }
  async function list(params) {
    const f = filters(params);
    try {
      const page = store ? await store.listSecurityEvents(f) : filePage(file, f);
      return { ...page, events: page.events.map(clean).filter(Boolean), available: !unavailable };
    } catch (e) {
      if (e.statusCode) throw e;
      unavailable = true;
      throw Object.assign(
        Error('Security history could not be read. Contact your administrator.'),
        { statusCode: 503 },
      );
    }
  }
  async function started() {
    await record({
      type: 'backend_started',
      outcome: 'success',
      reason: 'accepted',
      storageMode: store ? 'postgres' : 'json',
      dataDirectory: store ? undefined : dataDir,
    });
  }
  return {
    file,
    record,
    initialise,
    begin,
    loginAccount,
    complete,
    list,
    started,
    status: () => !unavailable,
  };
}
module.exports = { create, clean, account, describe, filters, matches, filePage, TYPES, OUTCOMES };
