const DemoConfig = require('./demo-configuration');
const TaskPolicy = require('./task-completion-policy');
// Only validators are cached. Authentication is checked on every request; the
// internal state fingerprint is never sent to clients. Role-scoped response ETags
// remain unchanged when an unrelated private record changes.
const bootstrapValidators = new Map();
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const WF = require('./workflow-runtime');
const Register = require('./register-fields');
const { isResource } = require('./resource-policy');
const { workToday } = require('./work-date');

const PORT = process.env.PORT || 5174;
const ROOT = __dirname;
const DATA = process.env.ETS_DATA_DIR
  ? path.resolve(process.env.ETS_DATA_DIR)
  : path.join(ROOT, 'data');
const DB = path.join(DATA, 'db.json');
const SEED = path.join(DATA, 'seed.json');
const Production = require('./production/config.cjs');
Production.assert();
const Pg = require('./production/postgres-store.cjs');
const store = process.env.DATABASE_URL ? Pg.create() : null;
const Files = require('./production/files.cjs');
const sessions = Pg.securityMap('sessions');
// Browsers share cookies across ports on the same host. Keep TEST separate.
const testInstance = process.env.ETS_TEST_INSTANCE === '1';
const sessionCookie = testInstance ? 'ets_test_session' : 'ets_session';
const roadmap =
  testInstance &&
  !store &&
  process.env.AUTH_MODE === 'local' &&
  process.env.NODE_ENV !== 'production' &&
  path.basename(DATA) === '.ipm-test'
    ? require('./scripts/test-roadmap.cjs')
    : null;
const tokenKey = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const RequestSecurity = require('./request-security');
const Records = require('./record-validation');
const Assignment = require('./assignment-policy');
const TrackerImport = require('./tracker-import');
const SERVER_VERSION =
  process.env.APP_VERSION ||
  (() => {
    try {
      return require('child_process')
        .execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
          cwd: ROOT,
          stdio: ['ignore', 'pipe', 'ignore'],
        })
        .toString()
        .trim();
    } catch {
      return 'unversioned';
    }
  })();
const SecurityEvents = require('./security-events');
const securityEvents = SecurityEvents.create({
  dataDir: DATA,
  version: SERVER_VERSION,
  store,
  authMode: process.env.AUTH_MODE,
});

if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });
if (!store && process.env.NODE_ENV !== 'production' && !fs.existsSync(DB) && fs.existsSync(SEED))
  fs.copyFileSync(SEED, DB);

const { PERMS, DEFAULT_PROFILES, fullPermissions } = require('./auth-profiles');

// Permission values must be booleans; coercing strings such as "false" grants access.
/**
 * Keep protected system administration outside business-role delegation.
 */
function profilePermissionError(value) {
  if (value === undefined) return '';
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return 'Permissions must be an object of boolean values';
  for (const [key, enabled] of Object.entries(value)) {
    if (!PERMS.includes(key)) return 'Unknown permission: ' + key;
    if (typeof enabled !== 'boolean') return 'Permission ' + key + ' must be true or false';
  }
  return '';
}
const WORKFLOW_ACCESS = new Set(['hidden', 'view', 'edit', 'complete', 'approve']);
function normalizeWorkflowPermissions(config, profiles) {
  if (!config) return null;
  const cfg = structuredClone(config);
  function normalise(item, allowed) {
    if (item.permissions === undefined) return;
    if (
      !item.permissions ||
      typeof item.permissions !== 'object' ||
      Array.isArray(item.permissions)
    )
      throw Error('Permissions must be an object');
    const result = {};
    for (const [key, value] of Object.entries(item.permissions)) {
      const profile = profiles.find((p) => p.id === key) || profiles.find((p) => p.name === key);
      if (!profile) throw Error('Workflow references an unknown profile: ' + key);
      if (!allowed.has(value))
        throw Error('Invalid workflow access for ' + profile.name + ': ' + value);
      if (key === profile.id || !Object.hasOwn(result, profile.id))
        result[profile.id] =
          profile.id === 'prof-admin' ? (allowed.has('approve') ? 'approve' : 'edit') : value;
    }
    item.permissions = result;
  }
  for (const w of cfg.workflows || [])
    for (const item of [...(w.nodes || []), ...(w.objects || [])]) {
      normalise(item, WORKFLOW_ACCESS);
      for (const field of item.fields || []) normalise(field, new Set(['hidden', 'view', 'edit']));
    }
  return cfg;
}
const DEFAULT_PROFILE_IDS = new Set(DEFAULT_PROFILES.map((p) => p.id));

function id(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
function now() {
  return new Date().toISOString();
}
/**
 * Create a salted one-way scrypt credential; plaintext passwords must never enter audit/security-event records.
 */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return {
    passwordSalt: salt,
    passwordHash: crypto.scryptSync(String(password), salt, 64).toString('hex'),
  };
}
function verifyPassword(password, user) {
  if (!user?.passwordHash || !user?.passwordSalt) return false;
  const got = crypto.scryptSync(String(password), user.passwordSalt, 64);
  const exp = Buffer.from(user.passwordHash, 'hex');
  return got.length === exp.length && crypto.timingSafeEqual(got, exp);
}
/**
 * Normalise stored shapes and supported legacy defaults without inventing credentials for existing named accounts.
 */
function normalize(db) {
  db.users ||= [];
  db.projects ||= [];
  db.tasks ||= [];
  db.projectSequences ||= {};
  for (const type of ['commercial', 'internal_eer']) {
    const values = db.projects
      .map((p) => String(p.wbs || ''))
      .filter((w) => (type === 'commercial' ? /^\d+$/.test(w) : /^EER-\d+$/.test(w)))
      .map((w) => Number(type === 'commercial' ? w : w.slice(4)));
    db.projectSequences[type] = Math.max(db.projectSequences[type] || 0, 0, ...values);
  }
  db.notifications ||= [];
  db.audit ||= [];
  db.projectWorkflows ||= {};
  db.projectLinks ||= [];
  db.workflowConfig = WF.upgradeConfig(db.workflowConfig);
  db.feedback ||= [];
  db.comments ||= [];
  db.escalations ||= [];
  db.leave ||= [];
  db.settings ||= {
    standardHoursPerDay: 8,
    commercialFields: [
      'pricing',
      'rom',
      'poStatus',
      'negotiationNotes',
      'offerDetails',
      'agreementDetails',
    ],
    departments: ['Certification', 'M&I', 'P&S', 'Engineering', 'DOA', 'Internal'],
  };
  db.profiles ||= structuredClone(DEFAULT_PROFILES);
  for (const d of DEFAULT_PROFILES) {
    let p = db.profiles.find((x) => x.id === d.id);
    if (!p) {
      db.profiles.push(structuredClone(d));
      continue;
    }
    p.permissions ||= {};
    for (const k of PERMS) {
      if (!(k in p.permissions)) p.permissions[k] = !!d.permissions[k];
    }
    if (p.id === 'prof-admin') p.permissions = fullPermissions();
    if (p.id === 'prof-app-admin') p.permissions = { ...fullPermissions(), manageRoles: false };
  }
  for (const p of db.profiles) if (p.id !== 'prof-admin') p.permissions.manageRoles = false;
  for (const u of db.users) {
    u.id ||= id('u');
    u.username ||= u.name;
    u.userId ||=
      u.name === 'Stephan'
        ? '123'
        : String(u.id).replace(/\D/g, '') || String(Math.floor(Math.random() * 9000 + 1000));
    u.email ||= '';
    u.position ||= u.role || '';
    if (
      String(u.username || u.name)
        .trim()
        .toLowerCase() === 'sysadmin'
    )
      u.resourceEnabled = false;
    u.capacity = u.resourceEnabled === false ? 0 : Number(u.capacity ?? 8);
    u.active = u.active !== false;
    u.profileId ||=
      u.name === 'Stephan'
        ? 'prof-admin'
        : u.role === 'LTSE'
          ? 'prof-ltse'
          : u.role === 'TSE/JTSE'
            ? 'prof-tse'
            : 'prof-senior';
    delete u.password;
    delete u.role;
  }
  Assignment.normalize(db);
  require('./clients').normalize(db);
  require('./shift-checklists').normalize(db);
  db.workflowConfig = normalizeWorkflowPermissions(db.workflowConfig, db.profiles);
  return db;
}
const read = () => normalize(store ? store.read() : JSON.parse(fs.readFileSync(DB, 'utf8')));
const write = (db) => {
  require('./project-signoff').withdrawIfWorkReopened(db);
  if (store) {
    store.write(db);
    return;
  }
  const temp = DB + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(normalize(db), null, 2));
  fs.renameSync(temp, DB);
};
/**
 * Parse one bounded JSON object and cache that promise per request. Domain-specific allowlists/validation belong to handlers.
 */
function body(req) {
  if (req._bodyPromise) return req._bodyPromise;
  return (req._bodyPromise = new Promise((resolve, reject) => {
    let size = 0,
      parts = [],
      failed = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > 5 * 1024 * 1024) {
        if (!failed) {
          failed = true;
          reject(Object.assign(Error('Request exceeds 5 MB'), { statusCode: 413 }));
        }
        parts = [];
      } else if (!failed) parts.push(c);
    });
    req.on('end', () => {
      if (failed) return;
      try {
        const text = Buffer.concat(parts).toString('utf8'),
          value = text ? JSON.parse(text) : {};
        if (!value || typeof value !== 'object' || Array.isArray(value))
          throw new SyntaxError('Request body must be a JSON object');
        resolve(value);
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(Error('Request aborted')));
  }));
}
function cookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie || '')
      .split(';')
      .map((v) => v.trim())
      .filter(Boolean)
      .flatMap((v) => {
        try {
          const i = v.indexOf('=');
          if (i < 1) return [];
          return [[decodeURIComponent(v.slice(0, i)), decodeURIComponent(v.slice(i + 1))]];
        } catch {
          return [];
        }
      }),
  );
}
function revokeUserSessions(uid) {
  for (const [token, session] of sessions) {
    if (session.userId === uid) sessions.delete(token);
  }
}
/**
 * Revoke sessions when access is disabled so reactivation cannot revive a previously valid session.
 */
function applyAccountStatus(target, patch) {
  if (!Object.hasOwn(patch, 'active')) return;
  target.active = patch.active;
  if (!target.active) revokeUserSessions(target.id);
}
/**
 * Ask project leads to reassign the open work of someone who has just lost access.
 * Falls back to the acting administrator when a project has no active lead who can see it.
 */
function notifyOpenWork(db, target, actor) {
  const open = db.tasks.filter(
    (t) =>
      Number(t.level || 3) >= 3 &&
      Assignment.owns(db, t, target) &&
      !['Completed', ...Records.excludedTaskStatuses].includes(t.status),
  );
  const counts = new Map();
  for (const t of open) counts.set(t.projectId, (counts.get(t.projectId) || 0) + 1);
  for (const [pid, count] of counts) {
    const p = project(db, pid),
      leads = db.users.filter(
        (u) =>
          p &&
          u.active &&
          [p.managerId, p.supervisorId].includes(u.id) &&
          canReadTask({}, perms(db, u), p, db, u),
      );
    notify(
      db,
      `${target.name} no longer has access. Reassign ${count} open ${count === 1 ? 'task' : 'tasks'} in project ${p?.wbs || pid}`,
      (leads.length ? leads : [actor]).map((u) => ({ userId: u.id })),
    );
  }
  return open.length;
}
/**
 * Expire local sessions by absolute/idle age and record activity only for a still-valid session.
 */
function sessionOf(req) {
  const t = cookies(req)[sessionCookie],
    key = t && tokenKey(t),
    s = key && sessions.get(key);
  if (
    s &&
    (Date.now() - s.createdAt > 28800000 || Date.now() - (s.lastActive || s.createdAt) > 1800000)
  ) {
    sessions.delete(key);
    return null;
  }
  if (s) {
    s.lastActive = Date.now();
    sessions.set(key, s);
  }
  return s;
}
function currentUser(req, db) {
  if (process.env.AUTH_MODE === 'proxy') return Production.identity(req, db);
  const s = sessionOf(req);
  return s && db.users.find((u) => u.id === s.userId && u.active);
}
function profileOf(db, u) {
  return db.profiles.find((p) => p.id === u?.profileId);
}
function perms(db, u) {
  return profileOf(db, u)?.permissions || {};
}
function send(res, code, obj, type = 'application/json', extra = {}) {
  const response = {
    code,
    out: type === 'application/json' ? JSON.stringify(obj) : obj,
    headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra },
  };
  if (res._bufferResponse) {
    res._pendingResponse = response;
    return;
  }
  res.writeHead(response.code, response.headers);
  res.end(response.out);
}
/**
 * Establish the authenticated context before protected routing; each handler must still enforce capabilities and record scope.
 */
function requireAuth(req, res) {
  const db = read(),
    user = currentUser(req, db);
  if (!user) {
    send(res, 401, { error: 'Authentication required' });
    return null;
  }
  return { db, user, profile: profileOf(db, user), permissions: perms(db, user) };
}
function audit(db, user, text, meta = {}) {
  const ap = project(db, meta.projectId);
  db.audit.unshift({
    ...(ap || meta.projectType
      ? { projectType: ap?.type || meta.projectType, projectStage: ap?.stage || meta.projectStage }
      : {}),
    id: id('a'),
    ts: now(),
    user: user?.name || 'System',
    role: profileOf(db, user)?.name || '',
    text,
    ...meta,
  });
}
function notify(db, text, recipients = [{ all: true }]) {
  db.notifications.unshift(
    Assignment.notice(db, { id: id('n'), ts: now(), text, recipients, readBy: [] }),
  );
}
/**
 * Return a copy with effective mapped-field and commercial masks applied; never mutate the stored project while redacting.
 */
function safeProject(p, ps, db, user) {
  const x = structuredClone(p);
  const access = require('./field-access').mappedAccess(db, p, user, ps, WF);
  x.fieldAccess = access;
  if (access.clientFocal === 'hidden') delete x.clientContactIds;
  if (access.client === 'hidden') {
    delete x.clientId;
    delete x.clientContactIds;
  }
  for (const [key, level] of Object.entries(access))
    if (level === 'hidden') {
      if (key === 'title') x.title = 'Project ' + p.wbs;
      else delete x[key];
      if (x.pricing) delete x.pricing[key];
    }
  if (!ps.viewCommercialFields)
    for (const key of require('./financial-access').financialMappings(
      db?.projectWorkflows?.[p.id]?.nodes,
    )) {
      if (key === 'title') x.title = 'Project ' + p.wbs;
      else delete x[key];
    }
  if (p.type !== 'commercial' || !ps.viewCommercialFields)
    for (const k of [
      'pricing',
      'rom',
      'poStatus',
      'negotiationNotes',
      'offerDetails',
      'agreementDetails',
    ])
      delete x[k];
  if (p.type === 'commercial' && p.stage === 'RFQ' && !ps.viewRFQEngineering)
    for (const k of ['scope', 'requiredInputs', 'deliverables', 'remarks']) delete x[k];
  return x;
}
/**
 * Redact changed-field details after the caller has filtered event/project visibility.
 * This helper alone does not decide whether the event itself may be disclosed.
 */
function safeAudit(a, ps, db, user) {
  const x = structuredClone(a);
  if (!ps.manageUsers && x.changes)
    x.changes = x.changes.filter((c) => c.field !== 'profileDetails');
  const p = project(db, a.projectId || a.entityId);
  if (p && x.changes) {
    const access = require('./field-access').mappedAccess(db, p, user, ps, WF);
    x.changes = x.changes.filter(
      (c) =>
        access[c.field] !== 'hidden' &&
        !(
          c.field === 'pricing' &&
          Object.keys(p.pricing || {}).some((key) => access[key] === 'hidden')
        ),
    );
  }
  if (!ps.viewCommercialFields && x.changes) {
    const keys = require('./financial-access').financialMappings(
      db?.projectWorkflows?.[a.projectId || a.entityId]?.nodes,
    );
    x.changes = x.changes.filter((c) => !keys.has(c.field));
  }
  if (!ps.viewCommercialFields && x.changes)
    x.changes = x.changes.filter(
      (c) =>
        ![
          'pricing',
          'rom',
          'poStatus',
          'negotiationNotes',
          'offerDetails',
          'agreementDetails',
        ].includes(c.field),
    );
  return x;
}
function canReadTask(t, ps, p, db, user) {
  return (
    !!t &&
    !!p &&
    (p.type !== 'commercial' ||
      (ps.viewCommercial && (p.stage !== 'RFQ' || ps.viewRFQEngineering))) &&
    (!t.workflowNodeId || !db || WF.canRead(db, p, user, ps, t.workflowNodeId))
  );
}
function validDate(v) {
  return (
    typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v
  );
}
function planningDateError(start, end, endLabel = 'Due date') {
  for (const value of [start, end])
    if (value && (!validDate(value) || value < '1900-01-01' || value > '2100-12-31'))
      return 'Dates must be valid calendar dates between 1900 and 2100';
  if (start && end && end < start) return `${endLabel} cannot precede start date`;
  return '';
}
const PROJECT_TEXT_FIELDS = [
  ...Register.fields.filter((f) => !f.computed).map((f) => f.key),
  'managerId',
  'supervisorId',
  'sector',
  'requiredInputs',
  'deliverables',
  'projectManager',
  'internalClient',
  'projectTimeline',
  'requestDate',
  'completionDate',
  'taskClassification',
  'department',
  'workshareStatus',
  'negotiationNotes',
  'offerDetails',
  'agreementDetails',
];
function projectDateError(p) {
  return planningDateError(p.startDate, p.edd, 'Expected delivery date');
}
function taskError(t) {
  const textError = Records.textError(t, [
    'title',
    'department',
    'assignee',
    'priority',
    'dependency',
    'action',
    'remarks',
    'flagReason',
  ]);
  if (textError) return textError;
  if (Records.statusError(t.status)) return Records.statusError(t.status);
  if (!String(t.title || '').trim()) return 'Task title is required';
  if (![t.mhActual, t.mhEstimate].every((n) => Number.isFinite(Number(n)) && Number(n) >= 0))
    return 'Man-hours must be finite and non-negative';
  if (t.flag && !['Escalation', 'Bottleneck'].includes(t.flag)) return 'Invalid escalation flag';
  if (t.flag && !String(t.flagReason || '').trim()) return 'A flag reason is required';
  return planningDateError(t.startDate, t.dueDate);
}

function safeTask(t, ps, p) {
  const x = structuredClone(t);
  x.zeroHoursVersion = TaskPolicy.version(t);
  x.zeroHoursApproved = TaskPolicy.validZero(t);
  if (p?.type === 'commercial' && p?.stage === 'RFQ' && !ps.viewRFQEngineering) {
    for (const k of [
      'mhEstimate',
      'mhActual',
      'timeEntries',
      'actualOpeningBalance',
      'plannedAllocations',
      'department',
      'dependency',
      'action',
      'remarks',
    ])
      delete x[k];
  }
  return x;
}
function project(db, pid) {
  return db.projects.find((p) => p.id === pid);
}
function taskLevel(t, p) {
  if (t.level) return Number(t.level);
  const rest = String(t.wbs || '')
    .replace(String(p?.wbs || ''), '')
    .replace(/^\./, '');
  return rest ? rest.split('.').length + 1 : 1;
}
function nextWbs(db, p, parent) {
  parent = String(parent || p.wbs);
  const depth = parent.split('.').length + 1;
  const nums = db.tasks
    .filter(
      (t) =>
        t.projectId === p.id &&
        String(t.wbs).startsWith(parent + '.') &&
        String(t.wbs).split('.').length === depth,
    )
    .map((t) => Number(String(t.wbs).split('.').pop()))
    .filter(Number.isFinite);
  return `${parent}.${(nums.length ? Math.max(...nums) : 0) + 1}`;
}
function diff(a, b, fields) {
  return fields
    .filter((k) => JSON.stringify(a[k] ?? '') !== JSON.stringify(b[k] ?? ''))
    .map((k) => ({ field: k, from: a[k] ?? '', to: b[k] ?? '' }));
}
function mime(p) {
  return p.endsWith('.woff2')
    ? 'font/woff2'
    : p.endsWith('.woff')
      ? 'font/woff'
      : p.endsWith('.css')
        ? 'text/css'
        : p.endsWith('.js')
          ? 'application/javascript'
          : p.endsWith('.html')
            ? 'text/html'
            : 'application/octet-stream';
}
function csv(v) {
  if (typeof v === 'string' && /^[=+@\t\r-]/.test(v)) v = "'" + v;
  return `"${String(v ?? '').replaceAll('"', '""')}"`;
}
const { spreadHours } = require('./capacity-planning');

function isSystemAdmin(user) {
  return user?.profileId === 'prof-admin';
}
function protectedUser(db, user, target, nextProfile) {
  if (isSystemAdmin(user)) return false;
  if (isSystemAdmin(target) || nextProfile === 'prof-admin') return true;
  const actor = perms(db, user);
  return [target?.profileId, nextProfile]
    .filter(Boolean)
    .some((id) =>
      PERMS.some((key) => db.profiles.find((p) => p.id === id)?.permissions?.[key] && !actor[key]),
    );
}
function ownerError(db, value, current) {
  if (value !== undefined && typeof value !== 'string')
    return 'Project owner must be selected from existing users';
  return value && value !== current && !db.users.some((u) => u.active && u.name === value)
    ? 'Project owner must be an active existing user'
    : '';
}
function accountInputError(db, patch, uid) {
  if (Object.hasOwn(patch, 'active') && typeof patch.active !== 'boolean')
    return 'Active must be a boolean';
  const previous = db.users.find((u) => u.id === uid) || {},
    next = { ...previous, ...patch };
  if (Object.hasOwn(patch, 'name') && !String(patch.name ?? '').trim()) return 'Name is required';
  if (
    !uid &&
    ![undefined, null, ''].includes(patch.capacity) &&
    !(Number(patch.capacity) > 0 && Number(patch.capacity) <= 24) &&
    !(Number(patch.capacity) === 0 && !isResource(patch))
  )
    return 'Daily capacity must be greater than zero and at most 24';
  const newEmail = String(patch.email ?? '').trim();
  if (
    newEmail &&
    newEmail !== String(previous.email || '').trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)
  )
    return 'Enter a valid email address';
  if (process.env.AUTH_MODE !== 'proxy') return '';
  if (next.active === false) return '';
  const email = String(next.email || '')
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return 'A valid company identity email is required';
  if (
    db.users.some(
      (u) =>
        u.id !== uid &&
        u.active &&
        String(u.email || '')
          .trim()
          .toLowerCase() === email,
    )
  )
    return 'Email is already assigned to an active account';
  return '';
}
function activeAdminCount(db) {
  return db.users.filter(
    (u) =>
      u.active &&
      profileOf(db, u)?.permissions?.manageUsers &&
      profileOf(db, u)?.permissions?.manageRoles,
  ).length;
}
function profileExists(db, pid) {
  return db.profiles.some((p) => p.id === pid);
}
function uniqueUserConflict(db, uid, username, userId) {
  return db.users.some(
    (x) =>
      x.id !== uid &&
      (String(x.username || '').toLowerCase() ===
        String(username || '')
          .trim()
          .toLowerCase() ||
        String(x.userId || '') === String(userId || '').trim()),
  );
}

function workflowTemplate(db, p, requested) {
  const type = DemoConfig.types(db).find((t) => t.id === (p.projectTypeId || p.type));
  return db.workflowConfig.workflows.find(
    (w) => w.id === (requested || type?.workflowId) && WF.available(w, p.type),
  );
}
function leadError(db, b) {
  for (const key of ['managerId', 'supervisorId'])
    if (b[key]) {
      const u = db.users.find((u) => u.id === b[key] && u.active);
      if (!u || !isResource(u) || !perms(db, u).assignTasks)
        return 'Project managers and supervisors must be active named team members with task assignment permission; administration-only accounts are excluded';
    }
  return '';
}
/**
 * Attach a validated template snapshot and configured recurring work without rewriting the catalogue.
 */
function attachWorkflow(db, p, w, user) {
  const instance = WF.create(w, user.id);
  db.projectWorkflows[p.id] = instance;
  p.workflowId = w.id;
  p.workflowVersion = instance.version;
  p.workflowSchemaVersion = 3;
  for (const node of instance.nodes)
    for (const title of node.taskTemplates) {
      const wbs = nextWbs(db, p, p.wbs);
      db.tasks.push({
        id: id('t'),
        projectId: p.id,
        wbs,
        parentWbs: p.wbs,
        level: 3,
        title,
        assignee: 'Unassigned',
        status: 'To Do',
        mhEstimate: 0,
        mhActual: 0,
        startDate: p.startDate || new Date().toISOString().slice(0, 10),
        dueDate: '',
        workflowNodeId: node.id,
        flag: '',
        flagReason: '',
      });
    }
  for (const node of instance.nodes)
    for (const dept of node.departments || []) {
      const wbs = nextWbs(db, p, p.wbs);
      db.tasks.push({
        id: id('wp'),
        projectId: p.id,
        wbs,
        parentWbs: p.wbs,
        level: 2,
        title: dept.name,
        department: dept.name,
        assignee: 'Unassigned',
        assigneeId: null,
        status: 'In Progress',
        mhEstimate: 0,
        mhActual: 0,
        workflowNodeId: node.id,
      });
      for (const task of dept.tasks || [])
        db.tasks.push({
          id: id('t'),
          projectId: p.id,
          wbs: nextWbs(db, p, wbs),
          parentWbs: wbs,
          level: 3,
          title: task.title,
          department: dept.name,
          assignee: 'Unassigned',
          assigneeId: null,
          defaultRoleId: task.roleId || '',
          defaultRoleName: db.profiles.find((p) => p.id === task.roleId)?.name || '',
          status: 'To Do',
          mhEstimate: task.hours,
          mhActual: 0,
          startDate: p.startDate || '',
          dueDate: '',
          workflowNodeId: node.id,
        });
    }
  WF.refresh(instance);
}
function workflowAuditVisible(db, a, user, ps) {
  if (
    a.entityType === 'capacity-warning' &&
    !ps.manageCapacityWarnings &&
    a.capacityUserId !== user.id
  )
    return false;
  if (a.entityType === 'client' && !ps.viewClients) return false;
  if (
    a.entityType === 'checklist' &&
    !ps.reviewChecklists &&
    db.checklistRuns.find((r) => r.id === a.entityId)?.userId !== user.id
  )
    return false;
  if (a.entityType === 'checklist-template' && !ps.manageChecklists) return false;
  const pid = a.projectId || (['project', 'workflow'].includes(a.entityType) ? a.entityId : null);
  if (pid) {
    const p = project(db, pid);
    if (!p) return isSystemAdmin(user);
    if (!canReadTask({}, ps, p, db, user)) return false;
  }
  if (a.dataGroup === 'commercial' && !ps.viewCommercialFields) return false;
  if (a.workflowNodeId) {
    const p = project(db, a.projectId);
    return p && WF.canRead(db, p, user, ps, a.workflowNodeId);
  }
  if (a.entityType === 'task') {
    const t = db.tasks.find((t) => t.id === a.entityId);
    if (t?.workflowNodeId) return canReadTask(t, ps, project(db, t.projectId), db, user);
  }
  return true;
}
function workflowNotify(db, p, user, before) {
  const instance = db.projectWorkflows[p.id];
  if (!instance) return;
  WF.refresh(instance);
  for (const node of instance.nodes) {
    if (
      instance.states[node.id].status === 'In progress' &&
      before?.[node.id]?.status !== 'In progress'
    ) {
      const recipients = db.users
        .filter(
          (u) =>
            u.active &&
            [p.managerId, p.supervisorId].includes(u.id) &&
            WF.canRead(db, p, u, perms(db, u), node.id),
        )
        .map((u) => ({ userId: u.id }));
      if (recipients.length) {
        notify(db, 'Project ' + p.wbs + ': ' + node.name + ' is ready', recipients);
        Object.assign(db.notifications[0], { projectId: p.id, workflowNodeId: node.id });
        if (node.type === 'notification') instance.states[node.id].notificationSentAt = now();
      }
    }
  }
}

let mutationQueue = Promise.resolve();
/**
 * Route requests through transport/origin checks, authentication and domain-specific guards.
 * Keep public probes/sign-in deliberately separate from protected API handlers.
 */
async function handle(req, res) {
  let release;
  try {
    const u = new URL(req.url, 'http://localhost');
    if (!RequestSecurity.originAllowed(req)) {
      if (req.securityEvent) req.securityEvent.reason = 'origin_rejected';
      return send(res, 403, { error: 'Request origin is not allowed' });
    }
    if (u.pathname.startsWith('/api/') && !['GET', 'HEAD'].includes(req.method)) {
      const previous = mutationQueue;
      mutationQueue = new Promise((resolve) => {
        release = resolve;
      });
      await previous;
    }

    if (process.env.AUTH_MODE === 'proxy' && ['/api/login', '/api/logout'].includes(u.pathname)) {
      if (req.securityEvent) req.securityEvent.reason = 'identity_managed_externally';
      return send(res, 405, { error: 'Use your company identity session to sign in or sign out' });
    }
    if (req.method === 'POST' && u.pathname === '/api/login') {
      const b = await body(req),
        db = read(),
        login = String(b.user || '')
          .trim()
          .toLowerCase(),
        uid = String(b.id || '').trim();
      const user = securityEvents.loginAccount(req, db, login, uid);
      await securityEvents.begin(req, db);
      if (RequestSecurity.blocked(req, login)) {
        req.securityEvent.reason = 'rate_limited';
        return send(
          res,
          429,
          { error: 'Too many login attempts. Try again in 15 minutes.' },
          'application/json',
          { 'Retry-After': '900' },
        );
      }
      if (!user || !user.active || !verifyPassword(b.password, user)) {
        if (user && !user.active) req.securityEvent.reason = 'inactive_account';
        else if (
          user &&
          (!user.passwordSalt || !/^([a-f0-9]{128})$/i.test(user.passwordHash || ''))
        )
          req.securityEvent.reason = 'credential_unavailable';
        RequestSecurity.failed(req, login);
        return send(res, 401, { error: 'Invalid credentials or inactive account' });
      }
      RequestSecurity.succeeded(req, login);
      req.securityEvent.actor = SecurityEvents.account(user);
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(tokenKey(token), {
        userId: user.id,
        createdAt: Date.now(),
        lastActive: Date.now(),
      });
      user.lastLoginAt = now();
      write(db);
      return send(res, 200, { ok: true, user: user.name }, 'application/json', {
        'Set-Cookie': `${sessionCookie}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${RequestSecurity.secureCookie(req) ? '; Secure' : ''}`,
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/logout') {
      const db = read(),
        user = currentUser(req, db);
      req.securityEvent.account = SecurityEvents.account(user);
      await securityEvents.begin(req, db, user);
      const t = cookies(req)[sessionCookie];
      if (t) sessions.delete(tokenKey(t));
      return send(res, 200, { ok: true }, 'application/json', {
        'Set-Cookie':
          sessionCookie +
          '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' +
          (RequestSecurity.secureCookie(req) ? '; Secure' : ''),
      });
    }

    let A = null;
    if (u.pathname.startsWith('/api/')) {
      A = requireAuth(req, res);
      if (!A) return;
    }
    const db = A?.db,
      user = A?.user,
      ps = A?.permissions || {};
    if (req.securityEvent) await securityEvents.begin(req, db, user);

    if (u.pathname === '/api/test/roadmap') {
      if (!roadmap?.permitted(db, user)) return send(res, 404, { error: 'Page unavailable' });
      if (!['GET', 'PUT'].includes(req.method))
        return send(res, 405, { error: 'Method not allowed' });
      const update = req.method === 'PUT' ? await body(req) : undefined;
      return send(res, 200, roadmap.access(DATA, update));
    }

    if (u.pathname === '/api/admin/security-events') {
      if (!isSystemAdmin(user))
        return send(res, 403, { error: 'System Administrator access required' });
      if (req.method !== 'GET') return send(res, 405, { error: 'Security events are read-only' });
      return send(res, 200, await securityEvents.list(u.searchParams));
    }

    if (u.pathname === '/api/preferences') {
      const appearance = ['light', 'dark', 'system'].includes(user.preferences?.appearance)
        ? user.preferences.appearance
        : 'system';
      if (req.method === 'GET') return send(res, 200, { appearance });
      if (req.method === 'PATCH') {
        const b = await body(req);
        if (
          !b ||
          typeof b !== 'object' ||
          Array.isArray(b) ||
          Object.keys(b).some((k) => k !== 'appearance') ||
          !['light', 'dark', 'system'].includes(b.appearance)
        )
          return send(res, 422, { error: 'Choose Light, Dark or Device appearance' });
        user.preferences = { ...user.preferences, appearance: b.appearance };
        write(db);
        return send(res, 200, { appearance: b.appearance });
      }
      return send(res, 405, { error: 'Method not allowed' });
    }

    if (
      await DemoConfig.handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        body,
        send,
        audit,
        write,
        id,
        now,
        project,
        canReadTask,
        WF,
      })
    )
      return;
    if (
      await TaskPolicy.handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        body,
        send,
        audit,
        write,
        project,
        canReadTask,
        WF,
      })
    )
      return;
    if (
      await require('./capacity-warnings').handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        body,
        send,
        audit,
        write,
        id,
        now,
        perms,
        notify,
        spreadHours,
      })
    )
      return;
    if (u.pathname.startsWith('/api/project-links'))
      return send(res, 410, { error: 'Project linking has been retired' });
    if (
      await require('./clients').handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        audit,
        write,
        id,
        now,
        safeProject,
      })
    )
      return;
    if (
      await require('./shift-checklists').handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        body,
        send,
        audit,
        write,
        id,
        now,
      })
    )
      return;
    if (
      await require('./field-configuration').handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        audit,
        write,
        normalizeWorkflowPermissions,
      })
    )
      return;
    // Shared workflow configuration; server validates references and requires administrator access to edit.
    if (u.pathname === '/api/workflow-config') {
      if (req.method === 'GET') {
        if (!ps.manageSettings)
          return send(res, 403, { error: 'Manage Settings permission required' });
        let config;
        try {
          config = normalizeWorkflowPermissions(db.workflowConfig, db.profiles);
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
        return send(res, 200, {
          version: require('./field-configuration').version(db),
          types: DemoConfig.types(db),
          config,
          profiles: db.profiles.map((p) => ({ id: p.id, name: p.name })),
          runtimeEnforced: true,
        });
      }
      if (req.method === 'PUT') {
        if (!ps.manageSettings)
          return send(res, 403, { error: 'Manage Settings permission required' });
        const payload = await body(req),
          cfg = payload.config;
        if (
          payload.expectedVersion !== undefined &&
          payload.expectedVersion !== require('./field-configuration').version(db)
        )
          return send(res, 409, {
            error: 'Project settings changed. Reload workflows before saving.',
          });
        if (cfg)
          cfg.templateCatalog = { ...db.workflowConfig.templateCatalog, ...cfg.templateCatalog };
        if (
          !cfg ||
          !Array.isArray(cfg.workflows) ||
          !Array.isArray(cfg.projectTypes) ||
          !cfg.register ||
          !cfg.resource
        )
          return send(res, 400, { error: 'Invalid workflow configuration' });
        const ids = new Set(cfg.workflows.map((w) => w.id));
        if (ids.size !== cfg.workflows.length)
          return send(res, 400, { error: 'Duplicate workflow IDs' });
        if (!cfg.workflows.length)
          return send(res, 400, { error: 'At least one workflow is required' });
        if (cfg.workflows.some((w) => w.archived !== undefined && typeof w.archived !== 'boolean'))
          return send(res, 422, { error: 'Invalid workflow archive status' });
        if (!cfg.workflows.some((w) => !w.archived))
          return send(res, 422, { error: 'Keep at least one workflow available' });
        const defaults = db.settings.projectTypes || cfg.projectTypes;
        for (const type of defaults) {
          const target = cfg.workflows.find((w) => w.id === type.workflowId);
          if (!target || !WF.available(target, type.kind || type.id))
            return send(res, 422, {
              error:
                'Choose an available, compatible default workflow for ' +
                type.name +
                ' in Project types first.',
            });
        }
        for (const w of cfg.workflows) {
          if (w.projectType && !['commercial', 'internal_eer'].includes(w.projectType))
            return send(res, 400, { error: 'Invalid workflow project type' });
          const runtimeError = WF.validate(w);
          if (runtimeError) return send(res, 400, { error: runtimeError });
          if (
            (w.nodes || []).some((n) =>
              (n.departments || []).some((d) =>
                (d.tasks || []).some(
                  (t) =>
                    t.roleId &&
                    !db.profiles.some((p) => p.id === t.roleId && p.id !== 'prof-admin'),
                ),
              ),
            )
          )
            return send(res, 422, { error: 'Choose valid default task roles' });
          if (
            w.nodes?.some(
              (n) =>
                n.parallelWithPrevious !== undefined && typeof n.parallelWithPrevious !== 'boolean',
            )
          )
            return send(res, 400, { error: 'Parallel setting must be boolean' });
          if (
            !w.id ||
            !String(w.name || '').trim() ||
            !w.stages?.length ||
            new Set(w.stages).size !== w.stages.length ||
            w.stages.some((s) => !String(s).trim())
          )
            return send(res, 400, { error: 'Workflow name and unique non-empty stages required' });
          if (w.nodes) {
            if (!Array.isArray(w.nodes)) return send(res, 400, { error: 'Invalid workflow nodes' });
            const nids = new Set(w.nodes.map((n) => n.id));
            if (nids.size !== w.nodes.length)
              return send(res, 400, { error: 'Duplicate node IDs' });
            for (const n of w.nodes) {
              if (
                !n.id ||
                !String(n.name || '').trim() ||
                ![
                  'stage',
                  'object',
                  'taskgroup',
                  'approval',
                  'signoff',
                  'decision',
                  'milestone',
                  'notification',
                ].includes(n.type) ||
                !['manual', 'fields', 'children', 'tasks', 'approval', 'signoff'].includes(
                  n.completion,
                )
              )
                return send(res, 400, { error: 'Invalid workflow node' });
              let cur = n,
                seen = new Set([n.id]);
              while (cur.parent) {
                if (!nids.has(cur.parent) || seen.has(cur.parent))
                  return send(res, 400, { error: 'Invalid or circular node parent' });
                seen.add(cur.parent);
                cur = w.nodes.find((x) => x.id === cur.parent);
              }
            }
          }

          if (!Array.isArray(w.stages) || !Array.isArray(w.objects))
            return send(res, 400, { error: 'Invalid workflow structure' });
          const objIds = new Set(w.objects.map((o) => o.id));
          if (objIds.size !== w.objects.length)
            return send(res, 400, { error: 'Duplicate object IDs' });
          for (const o of w.objects) {
            if (!o.name || !w.stages.includes(o.stage))
              return send(res, 400, { error: 'Invalid object name or stage' });
            if (o.parent && !objIds.has(o.parent))
              return send(res, 400, { error: 'Parent must belong to the same workflow' });
            let cursor = o,
              seen = new Set([o.id]);
            while (cursor.parent) {
              if (seen.has(cursor.parent))
                return send(res, 400, { error: 'Circular object hierarchy' });
              seen.add(cursor.parent);
              cursor = w.objects.find((x) => x.id === cursor.parent);
              if (!cursor) break;
            }
          }
        }
        if (
          cfg.projectTypes.some(
            (t) =>
              cfg.workflows.find((w) => w.id === t.workflowId)?.projectType &&
              cfg.workflows.find((w) => w.id === t.workflowId).projectType !== t.id,
          )
        )
          return send(res, 400, { error: 'Default workflow must match its project type' });
        if (cfg.projectTypes.some((t) => !ids.has(t.workflowId)))
          return send(res, 400, { error: 'Project type references an unknown workflow' });
        let validated;
        try {
          validated = normalizeWorkflowPermissions(cfg, db.profiles);
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
        const previous = new Map(db.workflowConfig.workflows.map((w) => [w.id, !!w.archived]));
        for (const w of validated.workflows) {
          if (previous.has(w.id) && previous.get(w.id) !== !!w.archived) {
            audit(db, user, (w.archived ? 'Archived' : 'Restored') + ' workflow ' + w.name, {
              entityType: 'settings',
              entityId: w.id,
            });
          }
        }
        db.workflowConfig = validated;
        audit(db, user, 'Updated workflow configuration');
        write(db);
        return send(res, 200, {
          ok: true,
          version: require('./field-configuration').version(db),
          config: db.workflowConfig,
          types: DemoConfig.types(db),
        });
      }
    }

    if (
      await require('./object-attachments').handleAttachments({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        canReadTask,
        project,
        audit,
        write,
        id,
        now,
      })
    )
      return;

    if (req.method === 'GET' && u.pathname === '/api/workflow-templates')
      return send(res, 200, {
        protocolVersion: 2,
        defaultManagerId: ps.assignTasks && isResource(user) ? user.id : '',
        workflows: db.workflowConfig.workflows
          .filter((w) => !w.archived)
          .map((w) => ({
            id: w.id,
            name: w.name,
            projectType: w.projectType,
            description: w.description,
            preview: WF.preview(w, user, ps),
          })),
        projectTypes: DemoConfig.types(db),
        managers: db.users
          .filter((u) => u.active && isResource(u) && perms(db, u).assignTasks)
          .map((u) => ({ id: u.id, name: u.name })),
      });
    if (/^\/api\/projects\/[^/]+\/workflow(?:\/nodes\/[^/]+)?$/.test(u.pathname)) {
      const parts = u.pathname.split('/'),
        p = project(db, parts[3]);
      if (!p || !canReadTask({}, ps, p, db, user))
        return send(res, 404, {
          error: 'Project workflow not found or engineering access is restricted',
        });
      if (req.method === 'GET' && parts.length === 5)
        return send(res, 200, {
          workflow: WF.view(db, p, user, ps),
          canAttach: !!(ps.editProjects && ps.assignTasks),
        });
      if (req.method === 'POST' && parts.length === 5) {
        if (!ps.editProjects || !ps.assignTasks)
          return send(res, 403, { error: 'Project editing and assignment permissions required' });
        if (db.projectWorkflows[p.id])
          return send(res, 409, {
            error: 'This project already has a saved workflow. Its version is preserved.',
          });
        const b = await body(req),
          w = workflowTemplate(db, p, b.workflowId);
        if (!w) return send(res, 422, { error: 'Select a valid workflow' });
        attachWorkflow(db, p, w, user);
        workflowNotify(db, p, user, {});
        audit(db, user, 'Attached project workflow ' + w.name, {
          entityType: 'project',
          entityId: p.id,
          projectId: p.id,
        });
        write(db);
        return send(res, 201, { workflow: WF.view(db, p, user, ps) });
      }
      if (req.method === 'PATCH' && parts.length === 7) {
        const instance = db.projectWorkflows[p.id];
        if (!instance) return send(res, 404, { error: 'Project has no workflow' });
        const b = await body(req),
          before = structuredClone(instance.states),
          beforeClient = p.client,
          result = WF.transition(db, p, user, ps, parts[6], b);
        if (result.error) return send(res, result.status, { error: result.error });
        if (p.client !== beforeClient) {
          delete p.clientId;
          delete p.clientContactIds;
          require('./clients').link(db, p);
          DemoConfig.syncFocals(db, p);
        }
        if (
          p.signedOffBy &&
          instance.nodes.some((n) => instance.states[n.id].status !== 'Completed')
        ) {
          delete p.signedOffBy;
          delete p.signedOffAt;
          delete p.signoffComment;
          p.status = 'In Progress';
          audit(db, user, 'Project sign-off withdrawn after workflow reopening', {
            entityType: 'project',
            entityId: p.id,
            projectId: p.id,
          });
        }
        workflowNotify(db, p, user, before);
        audit(db, user, 'Workflow object ' + b.action, {
          entityType: 'workflow',
          entityId: p.id,
          projectId: p.id,
          workflowNodeId: parts[6],
          action: b.action,
          comment: String(b.comment || '').slice(0, 3000),
        });
        write(db);
        return send(res, 200, { workflow: WF.view(db, p, user, ps) });
      }
    }

    if (
      await require('./project-signoff').handle({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        project,
        canReadTask,
        audit,
        write,
        now,
      })
    )
      return;
    if (req.method === 'GET' && u.pathname === '/api/admin/data-quality') {
      if (!isSystemAdmin(user))
        return send(res, 403, { error: 'System Administrator access required' });
      const groups = {};
      for (const p of db.projects) (groups[String(p.wbs)] ||= []).push(p.id);
      return send(res, 200, {
        duplicateProjectCodes: Object.entries(groups)
          .filter(([, ids]) => ids.length > 1)
          .map(([wbs, projectIds]) => ({ wbs, projectIds })),
        ambiguousTaskAssignments: db.tasks
          .filter((t) => t.assignee !== 'Unassigned' && !t.assigneeId)
          .map((t) => ({ taskId: t.id, wbs: t.wbs, assignee: t.assignee })),
      });
    }
    if (u.pathname === '/api/register-config') {
      if (req.method === 'GET')
        return send(res, 200, {
          fields: Register.fields.filter((f) => !f.restricted || ps.viewCommercialFields),
          config: {
            ...Register.defaults,
            ...db.settings.registerConfig,
            editable: (db.settings.registerConfig?.editable || Register.defaults.editable).filter(
              (k) => k !== 'title',
            ),
          },
          projectTypes: DemoConfig.types(db),
        });
      if (req.method === 'PUT') {
        if (!ps.manageSettings)
          return send(res, 403, { error: 'Manage Settings permission required' });
        const c = await body(req),
          error = Register.error(
            c,
            DemoConfig.types(db).map((t) => t.id),
          );
        if (error) return send(res, 422, { error });
        db.settings.registerConfig = {
          ...Register.defaults,
          ...db.settings.registerConfig,
          columns: c.columns,
          editable: c.editable,
          actions: c.actions || Register.defaults.actions,
          ...(c.projectTypeOrder ? { projectTypeOrder: c.projectTypeOrder } : {}),
        };
        audit(db, user, 'Updated project register columns', { entityType: 'settings' });
        write(db);
        return send(res, 200, { ok: true });
      }
    }
    if (req.method === 'GET' && u.pathname === '/api/bootstrap') {
      const pmap = Object.fromEntries(db.projects.map((p) => [p.id, p]));
      const visibleProjects = db.projects.filter(
        (p) => p.type !== 'commercial' || ps.viewCommercial,
      );
      const warningSync = require('./capacity-warnings').sync(db, {
        id,
        audit,
        notify,
        perms,
        spreadHours,
      });
      if (warningSync.changed) write(db);
      const workDate = workToday(DemoConfig.calendar(db).timeZone),
        stateFingerprint = crypto
          .createHash('sha256')
          .update(workDate)
          .update(JSON.stringify(db))
          .digest('hex'),
        previousValidator = bootstrapValidators.get(user.id);
      if (
        previousValidator?.stateFingerprint === stateFingerprint &&
        req.headers['if-none-match'] === previousValidator.etag
      )
        return send(res, 304, '', 'text/plain', { ETag: previousValidator.etag });
      const visibleIds = new Set(visibleProjects.map((p) => p.id));
      const notifications = db.notifications
        .filter(
          (n) => !n.capacityWarningId || n.capacityUserId === user.id || ps.manageCapacityWarnings,
        )
        .filter((n) => Assignment.canReadNotice(n, user))
        .filter(
          (n) =>
            !n.workflowNodeId ||
            (project(db, n.projectId) &&
              WF.canRead(db, project(db, n.projectId), user, ps, n.workflowNodeId)),
        );
      const packet = {
        ...(roadmap?.permitted(db, user) ? { testRoadmap: true } : {}),
        workDate,
        authMode: process.env.AUTH_MODE === 'proxy' ? 'proxy' : 'local',
        actorId: user.id,
        projectTypes: DemoConfig.types(db),
        preferences: {
          appearance: ['light', 'dark', 'system'].includes(user.preferences?.appearance)
            ? user.preferences.appearance
            : 'system',
        },
        user: user.name,
        userId: user.userId,
        profile: profileOf(db, user)?.name,
        permissions: ps,
        clients: require('./clients').options(db, ps),
        users: db.users
          .filter((x) => x.active)
          .map((x) => ({
            id: x.id,
            name: x.name,
            position: x.position,
            capacity: x.capacity,
            resourceEnabled: isResource(x),
            profileId: x.profileId,
          })),
        projectLinks: [],
        projects: visibleProjects.map((p) => safeProject(p, ps, db, user)),
        workflowSummaries: Object.fromEntries(
          visibleProjects
            .filter((p) => canReadTask({}, ps, p, db, user) && db.projectWorkflows[p.id])
            .map((p) => {
              const w = WF.view(db, p, user, ps);
              return [
                p.id,
                {
                  name: w.name,
                  completed: w.completed,
                  total: w.total,
                  isComplete: w.isComplete,
                  active: w.nodes
                    .filter((n) => !n.parent && n.status === 'In progress')
                    .map((n) => n.name),
                },
              ];
            }),
        ),
        tasks: db.tasks
          .filter(
            (t) => visibleIds.has(t.projectId) && canReadTask(t, ps, pmap[t.projectId], db, user),
          )
          .map((t) => ({
            ...safeTask(t, ps, pmap[t.projectId]),
            level: taskLevel(t, pmap[t.projectId]),
            workflowPlanningAllowed: WF.canPlanTask(db, pmap[t.projectId], user, ps, t),
            workflowLocked:
              !!t.workflowNodeId && !WF.canUpdateTask(db, pmap[t.projectId], user, ps, t),
          })),
        comments: db.comments.filter((c) =>
          canReadTask(
            db.tasks.find((t) => t.id === c.taskId),
            ps,
            pmap[c.projectId],
            db,
            user,
          ),
        ),
        escalations: ps.viewReports
          ? db.escalations.filter((e) =>
              canReadTask(
                db.tasks.find((t) => t.id === e.taskId),
                ps,
                pmap[e.projectId],
                db,
                user,
              ),
            )
          : [],
        notifications,
        audit: ps.viewAudit
          ? db.audit
              .filter((a) => workflowAuditVisible(db, a, user, ps))
              .map((a) => safeAudit(a, ps, db, user))
          : [],
        leave: db.leave.filter((l) => ps.manageLeave || l.userId === user.id),
        settings: db.settings,
      };
      const etag =
        '"' + crypto.createHash('sha256').update(JSON.stringify(packet)).digest('hex') + '"';
      bootstrapValidators.set(user.id, { stateFingerprint, etag });
      if (bootstrapValidators.size > 1000)
        bootstrapValidators.delete(bootstrapValidators.keys().next().value);
      if (req.headers['if-none-match'] === etag)
        return send(res, 304, '', 'text/plain', { ETag: etag });
      return send(res, 200, packet, 'application/json', { ETag: etag });
    }

    if (req.method === 'GET' && u.pathname === '/api/feedback') {
      const feedback = db.feedback
        .filter((f) => ps.manageFeedback || f.createdById === user.id)
        .map(({ screenshot, ...f }) => ({ ...f, hasScreenshot: !!screenshot }));
      return send(res, 200, { feedback, canManage: !!ps.manageFeedback });
    }
    if (req.method === 'POST' && u.pathname === '/api/feedback') {
      const b = await body(req),
        text = String(b.description || '').trim();
      if (
        !['Bug', 'Suggestion', 'Question'].includes(b.type) ||
        text.length < 5 ||
        text.length > 5000
      )
        return send(res, 422, { error: 'Choose a feedback type and enter 5–5000 characters' });
      if (String(b.expected || '').length > 2000 || String(b.page || '').length > 120)
        return send(res, 422, { error: 'Feedback context is too long' });
      let screenshot;
      if (b.screenshot) {
        const image = b.screenshot;
        if (
          !['image/png', 'image/jpeg'].includes(image.mime) ||
          typeof image.data !== 'string' ||
          image.data.length > 1400000 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)
        )
          return send(res, 422, { error: 'Screenshot must be PNG or JPEG, at most 1 MB' });
        const bytes = Buffer.from(image.data, 'base64');
        const valid =
          image.mime === 'image/png'
            ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        if (!valid || bytes.length > 1048576)
          return send(res, 422, { error: 'Invalid screenshot or file exceeds 1 MB' });
        screenshot = await Files.store({ mime: image.mime, data: image.data });
      }
      const feedback = {
        id: id('fb'),
        type: b.type,
        description: text,
        expected: String(b.expected || '').trim(),
        page: String(b.page || '').trim(),
        createdAt: now(),
        createdById: user.id,
        createdBy: user.name,
        serverVersion: SERVER_VERSION,
        status: 'New',
        adminNote: '',
        screenshot,
      };
      db.feedback.unshift(feedback);
      audit(db, user, 'Submitted demo feedback', { entityType: 'feedback', entityId: feedback.id });
      write(db);
      return send(res, 201, { ok: true, id: feedback.id });
    }
    if (req.method === 'GET' && /^\/api\/feedback\/[^/]+\/screenshot$/.test(u.pathname)) {
      const f = db.feedback.find((f) => f.id === u.pathname.split('/')[3]);
      if (!f || (!ps.manageFeedback && f.createdById !== user.id))
        return send(res, 404, { error: 'Feedback not found' });
      if (!f.screenshot) return send(res, 404, { error: 'Screenshot not found' });
      return send(res, 200, Files.bytes(f.screenshot), f.screenshot.mime, {
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition':
          'inline; filename="feedback-screenshot.' +
          (f.screenshot.mime === 'image/png' ? 'png' : 'jpg') +
          '"',
      });
    }
    if (req.method === 'PATCH' && /^\/api\/feedback\/[^/]+$/.test(u.pathname)) {
      if (!ps.manageFeedback)
        return send(res, 403, { error: 'Manage Feedback permission required' });
      const f = db.feedback.find((f) => f.id === u.pathname.split('/').pop());
      if (!f) return send(res, 404, { error: 'Feedback not found' });
      const b = await body(req);
      if (Object.keys(b).some((k) => !['status', 'adminNote'].includes(k)))
        return send(res, 422, { error: 'Only status and reviewer note may be changed' });
      if (b.status !== undefined && !['New', 'In progress', 'Resolved'].includes(b.status))
        return send(res, 422, { error: 'Invalid feedback status' });
      if (
        b.adminNote !== undefined &&
        (typeof b.adminNote !== 'string' || b.adminNote.length > 3000)
      )
        return send(res, 422, { error: 'Reviewer note must be at most 3000 characters' });
      if (b.status !== undefined) f.status = b.status;
      if (b.adminNote !== undefined) f.adminNote = b.adminNote.trim();
      f.updatedAt = now();
      f.updatedBy = user.name;
      audit(db, user, 'Updated feedback ' + f.id + ' — ' + f.status, {
        entityType: 'feedback',
        entityId: f.id,
      });
      write(db);
      return send(res, 200, { ok: true });
    }

    if (req.method === 'GET' && u.pathname === '/api/admin/users') {
      if (!ps.manageUsers) return send(res, 403, { error: 'Manage Users permission required' });
      return send(res, 200, {
        authMode: process.env.AUTH_MODE === 'proxy' ? 'proxy' : 'local',
        users: db.users.map((x) => ({
          id: x.id,
          name: x.name,
          username: x.username,
          userId: x.userId,
          email: x.email,
          position: x.position,
          capacity: x.capacity,
          resourceEnabled: isResource(x),
          profileId: x.profileId,
          active: x.active,
          profileDetails: x.profileDetails || {},
          lastLoginAt: x.lastLoginAt || '',
          offboardedAt: x.offboardedAt || '',
          offboardReason: x.offboardReason || '',
        })),
        profiles: db.profiles
          .filter((p) => isSystemAdmin(user) || p.id !== 'prof-admin')
          .map((p) => ({ id: p.id, name: p.name })),
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/admin/users') {
      if (!ps.manageUsers) return send(res, 403, { error: 'Manage Users permission required' });
      const b = await body(req);
      if (b.profileDetails !== undefined && DemoConfig.profileError(db, b.profileDetails))
        return send(res, 422, { error: DemoConfig.profileError(db, b.profileDetails) });
      const identityError = accountInputError(db, b);
      if (identityError) return send(res, 422, { error: identityError });
      if (
        !b.name ||
        !b.username ||
        !b.userId ||
        (process.env.AUTH_MODE !== 'proxy' && !b.password) ||
        !b.profileId
      )
        return send(res, 400, {
          error: 'Name, username, User ID, password and profile are required',
        });
      if (process.env.AUTH_MODE !== 'proxy' && String(b.password).length < 6)
        return send(res, 400, { error: 'Password must be at least 6 characters' });
      if (protectedUser(db, user, null, b.profileId))
        return send(res, 403, { error: 'You cannot assign a role with access above your own' });
      if (!profileExists(db, b.profileId))
        return send(res, 400, { error: 'Assigned profile does not exist' });
      if (uniqueUserConflict(db, null, b.username, b.userId))
        return send(res, 409, { error: 'Username or User ID already exists' });
      const nu = {
        id: id('u'),
        name: String(b.name).trim(),
        username: String(b.username).trim(),
        userId: String(b.userId).trim(),
        email: String(b.email || '').trim(),
        position: String(b.position || '').trim(),
        capacity: Number(b.capacity || 8),
        profileDetails: b.profileDetails || {},
        profileId: b.profileId,
        active: b.active !== false,
        createdAt: now(),
        createdBy: user.name,
        ...(process.env.AUTH_MODE === 'proxy' ? {} : hashPassword(b.password)),
      };
      db.users.push(nu);
      audit(db, user, `Created user ${nu.name}`, { entityType: 'user', entityId: nu.id });
      write(db);
      return send(res, 201, { ok: true, id: nu.id });
    }
    if (req.method === 'PATCH' && /^\/api\/admin\/users\/[^/]+$/.test(u.pathname)) {
      if (!ps.manageUsers) return send(res, 403, { error: 'Manage Users permission required' });
      const uid = u.pathname.split('/').pop(),
        target = db.users.find((x) => x.id === uid);
      if (!target) return send(res, 404, { error: 'User not found' });
      const b = await body(req),
        before = structuredClone(target);
      if (b.profileDetails !== undefined && DemoConfig.profileError(db, b.profileDetails))
        return send(res, 422, { error: DemoConfig.profileError(db, b.profileDetails) });
      const identityError = accountInputError(db, b, uid);
      if (identityError) return send(res, 422, { error: identityError });
      if (protectedUser(db, user, target, b.profileId))
        return send(res, 403, { error: 'You cannot manage an account with access above your own' });
      if (
        Object.hasOwn(b, 'capacity') &&
        (!Number.isFinite(Number(b.capacity)) ||
          Number(b.capacity) < (isResource(target) ? 0.01 : 0) ||
          Number(b.capacity) > 24 ||
          (!isResource(target) && Number(b.capacity) !== 0))
      )
        return send(res, 422, { error: 'Daily capacity must be greater than zero and at most 24' });
      const nextUsername = Object.hasOwn(b, 'username')
          ? String(b.username).trim()
          : target.username,
        nextUserId = Object.hasOwn(b, 'userId') ? String(b.userId).trim() : target.userId;
      if (!nextUsername || !nextUserId)
        return send(res, 400, { error: 'Username and User ID are required' });
      if (uniqueUserConflict(db, uid, nextUsername, nextUserId))
        return send(res, 409, { error: 'Username or User ID already exists' });
      if (Object.hasOwn(b, 'profileId') && !profileExists(db, b.profileId))
        return send(res, 400, { error: 'Assigned profile does not exist' });
      if (
        isSystemAdmin(target) &&
        (b.active === false || (b.profileId && b.profileId !== 'prof-admin')) &&
        db.users.filter((x) => x.active && isSystemAdmin(x)).length <= 1
      )
        return send(res, 400, { error: 'At least one active System Administrator must remain' });
      const wouldDeactivate = Object.hasOwn(b, 'active') && b.active === false;
      const wouldLoseAdmin =
        Object.hasOwn(b, 'profileId') &&
        b.profileId !== target.profileId &&
        (!db.profiles.find((p) => p.id === b.profileId)?.permissions?.manageUsers ||
          !db.profiles.find((p) => p.id === b.profileId)?.permissions?.manageRoles);
      if (target.id === user.id && (wouldDeactivate || wouldLoseAdmin))
        return send(res, 400, {
          error: 'You cannot deactivate your own account or remove your own administrator access',
        });
      if (
        target.active &&
        profileOf(db, target)?.permissions?.manageUsers &&
        profileOf(db, target)?.permissions?.manageRoles &&
        (wouldDeactivate || wouldLoseAdmin) &&
        activeAdminCount(db) <= 1
      )
        return send(res, 400, { error: 'At least one active administrator must remain' });
      for (const k of ['name', 'username', 'userId', 'email', 'position', 'profileId'])
        if (Object.hasOwn(b, k)) target[k] = String(b[k]).trim();
      if (Object.hasOwn(b, 'capacity')) target.capacity = Number(b.capacity);
      applyAccountStatus(target, b);
      const openTasks = before.active && !target.active ? notifyOpenWork(db, target, user) : 0;
      if (b.profileDetails !== undefined)
        target.profileDetails = { ...target.profileDetails, ...b.profileDetails };
      Assignment.renamed(db, target);
      const changes = diff(before, target, [
        'name',
        'username',
        'userId',
        'email',
        'position',
        'profileId',
        'capacity',
        'active',
        'profileDetails',
      ]);
      if (changes.length)
        audit(db, user, `Updated user ${target.name}: ${changes.map((c) => c.field).join(', ')}`, {
          entityType: 'user',
          entityId: target.id,
          changes,
        });
      write(db);
      return send(res, 200, { ok: true, openTasks });
    }
    if (req.method === 'POST' && /^\/api\/admin\/users\/[^/]+\/password$/.test(u.pathname)) {
      if (process.env.AUTH_MODE === 'proxy')
        return send(res, 405, { error: 'Passwords are managed by your company identity provider' });
      if (!ps.manageUsers) return send(res, 403, { error: 'Manage Users permission required' });
      const uid = u.pathname.split('/')[4],
        target = db.users.find((x) => x.id === uid),
        b = await body(req);
      if (!target) return send(res, 404, { error: 'User not found' });
      if (protectedUser(db, user, target))
        return send(res, 403, {
          error: 'You cannot reset the password of an account with access above your own',
        });
      if (!b.password || String(b.password).length < 6)
        return send(res, 400, { error: 'Password must be at least 6 characters' });
      Object.assign(target, hashPassword(b.password));
      target.passwordChangedAt = now();
      revokeUserSessions(uid);
      audit(db, user, `Reset password for ${target.name}`, {
        entityType: 'user',
        entityId: target.id,
      });
      write(db);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && /^\/api\/admin\/users\/[^/]+\/offboard$/.test(u.pathname)) {
      if (!ps.manageUsers) return send(res, 403, { error: 'Manage Users permission required' });
      const uid = u.pathname.split('/')[4],
        target = db.users.find((x) => x.id === uid),
        b = await body(req);
      if (!target) return send(res, 404, { error: 'User not found' });
      if (protectedUser(db, user, target))
        return send(res, 403, {
          error: 'Only System Administrators can offboard System Administrators',
        });
      if (isSystemAdmin(target) && db.users.filter((x) => x.active && isSystemAdmin(x)).length <= 1)
        return send(res, 400, { error: 'At least one active System Administrator must remain' });
      if (target.id === user.id)
        return send(res, 400, { error: 'You cannot offboard your own account' });
      if (
        target.active &&
        profileOf(db, target)?.permissions?.manageUsers &&
        profileOf(db, target)?.permissions?.manageRoles &&
        activeAdminCount(db) <= 1
      )
        return send(res, 400, { error: 'At least one active administrator must remain' });
      const openTasks = target.active ? notifyOpenWork(db, target, user) : 0;
      target.active = false;
      target.offboardedAt = now();
      target.offboardedBy = user.name;
      target.offboardReason = String(b.reason || '').trim();
      revokeUserSessions(uid);
      audit(db, user, `Offboarded user ${target.name}`, {
        entityType: 'user',
        entityId: target.id,
        changes: [
          { field: 'active', from: true, to: false },
          { field: 'reason', from: '', to: target.offboardReason },
        ],
      });
      write(db);
      return send(res, 200, { ok: true, openTasks });
    }

    if (req.method === 'GET' && u.pathname === '/api/admin/profiles') {
      if (!DemoConfig.canAdmin(user, ps))
        return send(res, 403, { error: 'Business role management permission required' });
      return send(res, 200, {
        profiles: db.profiles.filter(
          (p) => isSystemAdmin(user) || !['prof-admin', 'prof-app-admin'].includes(p.id),
        ),
        permissions: PERMS.filter(
          (k) => isSystemAdmin(user) || !['manageRoles', 'manageBusinessRoles'].includes(k),
        ),
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/admin/profiles') {
      if (!DemoConfig.canAdmin(user, ps))
        return send(res, 403, { error: 'Business role management permission required' });
      const b = await body(req);
      const permissionError = profilePermissionError(b.permissions);
      if (permissionError) return send(res, 400, { error: permissionError });
      if (
        !isSystemAdmin(user) &&
        (b.permissions?.manageRoles || b.permissions?.manageBusinessRoles)
      )
        return send(res, 403, { error: 'Administrator delegation is protected' });
      if (b.permissions?.manageRoles)
        return send(res, 400, { error: 'Role management is reserved for System Administrator' });
      if (!isSystemAdmin(user) && Object.entries(b.permissions || {}).some(([k, v]) => v && !ps[k]))
        return send(res, 403, { error: 'You cannot grant permissions above your own' });
      if (!String(b.name || '').trim())
        return send(res, 400, { error: 'Profile name is required' });
      if (db.profiles.some((p) => p.name.toLowerCase() === String(b.name).trim().toLowerCase()))
        return send(res, 409, { error: 'Profile name already exists' });
      const p = {
        id: id('prof'),
        name: String(b.name).trim(),
        description: String(b.description || '').trim(),
        permissions: Object.fromEntries(PERMS.map((k) => [k, !!b.permissions?.[k]])),
      };
      db.profiles.push(p);
      audit(db, user, `Created role profile ${p.name}`, { entityType: 'profile', entityId: p.id });
      write(db);
      return send(res, 201, { ok: true, id: p.id });
    }
    if (req.method === 'PATCH' && /^\/api\/admin\/profiles\/[^/]+$/.test(u.pathname)) {
      if (!DemoConfig.canAdmin(user, ps))
        return send(res, 403, { error: 'Business role management permission required' });
      const pid = u.pathname.split('/').pop(),
        p = db.profiles.find((x) => x.id === pid);
      if (!p) return send(res, 404, { error: 'Profile not found' });
      const b = await body(req),
        before = structuredClone(p);
      if (b.status !== undefined && Records.statusError(b.status, 'project'))
        return send(res, 422, { error: Records.statusError(b.status, 'project') });
      const permissionError = profilePermissionError(b.permissions);
      if (permissionError) return send(res, 400, { error: permissionError });
      if (
        !isSystemAdmin(user) &&
        (['prof-admin', 'prof-app-admin'].includes(pid) || p.permissions.manageBusinessRoles)
      )
        return send(res, 403, {
          error: 'System administrator and delegated administrator roles are protected',
        });
      if (!isSystemAdmin(user) && Object.entries(b.permissions || {}).some(([k, v]) => v && !ps[k]))
        return send(res, 403, { error: 'You cannot grant permissions above your own' });
      if (pid !== 'prof-admin' && b.permissions?.manageRoles)
        return send(res, 400, { error: 'Role management is reserved for System Administrator' });
      if (['prof-admin', 'prof-app-admin'].includes(pid)) {
        if (Object.hasOwn(b, 'name') && String(b.name).trim() !== p.name)
          return send(res, 400, { error: 'Built-in administrator profile name is protected' });
        if (
          b.permissions &&
          PERMS.some(
            (k) =>
              Object.hasOwn(b.permissions, k) &&
              b.permissions[k] !== !(pid === 'prof-app-admin' && k === 'manageRoles'),
          )
        )
          return send(res, 400, { error: 'Built-in administrator permissions are protected' });
      }
      let migratedWorkflow;
      try {
        migratedWorkflow = normalizeWorkflowPermissions(db.workflowConfig, db.profiles);
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
      if (Object.hasOwn(b, 'name')) {
        const nm = String(b.name).trim();
        if (!nm) return send(res, 400, { error: 'Profile name is required' });
        if (db.profiles.some((x) => x.id !== pid && x.name.toLowerCase() === nm.toLowerCase()))
          return send(res, 409, { error: 'Profile name already exists' });
        p.name = nm;
      }
      if (Object.hasOwn(b, 'description')) p.description = String(b.description || '').trim();
      if (b.permissions)
        for (const k of PERMS)
          if (Object.hasOwn(b.permissions, k)) p.permissions[k] = !!b.permissions[k];
      if (pid === 'prof-admin') p.permissions = fullPermissions();
      if (migratedWorkflow) db.workflowConfig = migratedWorkflow;
      audit(db, user, `Updated role profile ${p.name}`, {
        entityType: 'profile',
        entityId: p.id,
        changes: diff(before, p, ['name', 'description', 'permissions']),
      });
      write(db);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && /^\/api\/admin\/profiles\/[^/]+$/.test(u.pathname)) {
      if (!DemoConfig.canAdmin(user, ps))
        return send(res, 403, { error: 'Business role management permission required' });
      const pid = u.pathname.split('/').pop();
      if (DEFAULT_PROFILE_IDS.has(pid))
        return send(res, 400, { error: 'Default profiles cannot be deleted' });
      if (
        db.tasks.some((t) => t.defaultRoleId === pid) ||
        db.workflowConfig.workflows.some((w) =>
          (w.nodes || []).some((n) =>
            (n.departments || []).some((d) => (d.tasks || []).some((t) => t.roleId === pid)),
          ),
        )
      )
        return send(res, 409, { error: 'Role is used by default task assignments' });
      if (db.users.some((x) => x.profileId === pid))
        return send(res, 409, { error: 'Profile is assigned to users' });
      const p = db.profiles.find((x) => x.id === pid);
      if (!p) return send(res, 404, { error: 'Profile not found' });
      if (!isSystemAdmin(user) && p.permissions.manageBusinessRoles)
        return send(res, 403, { error: 'Delegated administrator roles are protected' });
      for (const w of db.workflowConfig?.workflows || [])
        for (const item of [...(w.nodes || []), ...(w.objects || [])])
          if (item.permissions) {
            delete item.permissions[pid];
            delete item.permissions[p.name];
          }
      for (const w of [
        ...(db.workflowConfig?.workflows || []),
        ...Object.values(db.projectWorkflows || {}),
      ])
        for (const node of w.nodes || [])
          for (const field of node.fields || [])
            if (field.permissions) {
              delete field.permissions[pid];
              delete field.permissions[p.name];
            }
      for (const t of db.checklistTemplates)
        if (t.roleIds.includes(pid)) {
          t.roleIds = t.roleIds.filter((id) => id !== pid);
          t.revision++;
          if (!t.roleIds.length) t.active = false;
        }
      db.profiles = db.profiles.filter((x) => x.id !== pid);
      audit(db, user, `Deleted role profile ${p.name}`, { entityType: 'profile', entityId: pid });
      write(db);
      return send(res, 200, { ok: true });
    }

    if (req.method === 'POST' && u.pathname === '/api/projects') {
      const b = await body(req),
        selectedType = DemoConfig.resolveType(db, b),
        type = selectedType?.kind || selectedType?.id;
      if (!selectedType)
        return send(res, 422, { error: 'Choose an active configured project type' });
      if (b.status === 'Completed' || b.stage === 'Completed')
        return send(res, 422, {
          error:
            'Create the project first, then complete its workflow and use Project Action to sign off',
        });
      if (type === 'commercial' && !ps.createCommercial)
        return send(res, 403, { error: 'Create Commercial permission required' });
      if (type === 'internal_eer' && !ps.createEER)
        return send(res, 403, { error: 'Create EER permission required' });
      if (typeof b.title === 'string') b.title = b.title.trim();
      if (!b.title) delete b.title;
      const recordError = Records.textError(b, PROJECT_TEXT_FIELDS) || Records.projectError(b);
      if (recordError) return send(res, 422, { error: recordError });
      const ownerValidation = ownerError(db, b.owner);
      if (ownerValidation) return send(res, 422, { error: ownerValidation });
      if (b.status !== undefined && Records.statusError(b.status, 'project'))
        return send(res, 422, { error: Records.statusError(b.status, 'project') });
      if (
        b.wbs !== undefined &&
        (typeof b.wbs !== 'string' ||
          !b.wbs.trim() ||
          db.projects.some((p) => String(p.wbs) === b.wbs.trim()))
      )
        return send(res, 422, { error: 'Project WBS must be nonempty and unique' });
      const allocatedWbs = b.wbs?.trim() || Records.nextProjectWbs(db, type);
      const p = {
        id: id('p'),
        wbs: allocatedWbs,
        type,
        projectTypeId: selectedType.id,
        client: b.client || (type === 'internal_eer' ? 'Internal' : ''),
        title: b.title || 'Untitled project',
        aircraft: b.aircraft || '',
        registration: b.registration || '',
        releaseType: b.releaseType || '',
        sector: b.sector || '',
        owner: b.owner || user.name,
        priority: b.priority || 'Normal',
        stage: type === 'commercial' ? b.stage || 'RFQ' : b.stage || 'In Progress',
        status: b.status || b.stage || (type === 'commercial' ? 'RFQ' : 'In Progress'),
        scope: b.scope || '',
        edd: b.edd || '',
        startDate: b.startDate || '',
        requiredInputs: b.requiredInputs || '',
        deliverables: b.deliverables || '',
        clientFocal: b.clientFocal || '',
        doaFocal: b.doaFocal || '',
        projectManager: b.projectManager || '',
        site: b.site || '',
        sage: b.sage || '',
        nreStatus: b.nreStatus || '',
        remarks: b.remarks || '',
        pricing:
          type === 'commercial'
            ? {
                rom: b.rom || '',
                poStatus: b.poStatus || '',
                negotiationNotes: b.negotiationNotes || '',
                offerDetails: b.offerDetails || '',
                agreementDetails: b.agreementDetails || '',
              }
            : undefined,
      };
      const dateError = projectDateError(p);
      if (dateError) return send(res, 422, { error: dateError });
      const leads = leadError(db, b);
      if (leads) return send(res, 422, { error: leads });
      p.managerId =
        b.managerId || (!b.supervisorId && ps.assignTasks && isResource(user) ? user.id : '');
      p.supervisorId = b.supervisorId || '';
      if (p.managerId) p.projectManager = db.users.find((u) => u.id === p.managerId)?.name || '';
      if (!b.workflowId)
        return send(res, 422, { error: 'Select an existing workflow before creating a project' });
      if (!p.managerId && !p.supervisorId)
        return send(res, 422, {
          error: 'Assign a project manager or supervisor for mandatory parent sign-off',
        });
      const template = workflowTemplate(db, p, b.workflowId);
      if (!template) return send(res, 422, { error: 'Select a valid workflow' });
      // A copy of the Projects tracker opens with the same register status as its source.
      if (
        type === 'commercial' &&
        !b.status &&
        ['commercial', 'commercial-tracker'].includes(template.sourceWorkflowId || template.id)
      )
        p.status = 'Not Started';
      require('./clients').link(db, p);
      db.projects.unshift(p);
      attachWorkflow(db, p, template, user);
      workflowNotify(db, p, user, {});
      audit(
        db,
        user,
        `Created ${type === 'commercial' ? 'Commercial project' : 'Internal EER'} ${p.wbs}`,
        { entityType: 'project', entityId: p.id, projectId: p.id },
      );
      if (
        type === 'internal_eer' &&
        !['Senior Management', 'System Administrator'].includes(profileOf(db, user)?.name)
      )
        notify(db, `New Internal EER ${p.wbs} created by ${user.name}`, [
          'LTSE',
          'Senior Management',
          'System Administrator',
        ]);
      write(db);
      return send(res, 201, { ok: true, project: safeProject(p, ps, db, user) });
    }
    if (req.method === 'PATCH' && /^\/api\/projects\/[^/]+$/.test(u.pathname)) {
      if (!ps.editProjects) return send(res, 403, { error: 'Edit Projects permission required' });
      const pid = u.pathname.split('/').pop(),
        p = project(db, pid);
      if (!p) return send(res, 404, { error: 'Project not found' });
      if (
        p.type === 'commercial' &&
        (!ps.viewCommercial || (p.stage === 'RFQ' && !ps.viewRFQEngineering))
      )
        return send(res, 403, { error: 'Commercial access required' });
      const b = await body(req),
        before = structuredClone(p);
      if (b.status !== undefined && Records.statusError(b.status, 'project'))
        return send(res, 422, { error: Records.statusError(b.status, 'project') });
      if (
        !ps.viewCommercialFields &&
        Object.keys(b).some((key) =>
          require('./financial-access')
            .financialMappings(db.projectWorkflows[p.id]?.nodes)
            .has(key),
        )
      )
        return send(res, 403, { error: 'Commercial-data permission required for this field' });
      const fieldRules = require('./field-access').mappedAccess(db, p, user, ps, WF);
      if (
        Object.keys(b).some(
          (key) =>
            fieldRules[key] === 'hidden' ||
            (fieldRules[key] === 'view' &&
              JSON.stringify(b[key]) !== JSON.stringify(p[key] ?? p.pricing?.[key] ?? '')),
        )
      )
        return send(res, 403, {
          error: 'This field is hidden, read-only or locked by its workflow object',
        });
      if (Object.hasOwn(b, 'owner')) {
        const error = ownerError(db, b.owner, p.owner);
        if (error) return send(res, 422, { error });
      }
      if (b.registerEdit) {
        const c = db.settings.registerConfig || Register.defaults;
        if (
          Object.keys(b).some(
            (k) =>
              k !== 'registerEdit' &&
              (k === 'title' || !c.columns.includes(k) || !c.editable.includes(k)),
          )
        )
          return send(res, 403, { error: 'This field is read-only in the register' });
      }
      const permissionError = profilePermissionError(b.permissions);
      if (permissionError) return send(res, 400, { error: permissionError });
      if (
        p.type === 'commercial' &&
        !ps.viewCommercialFields &&
        [
          'rom',
          'poStatus',
          'negotiationNotes',
          'offerDetails',
          'agreementDetails',
          'pricing',
          'stage',
        ].some((k) => Object.hasOwn(b, k))
      )
        return send(res, 403, {
          error: 'Commercial fields and handover require management permission',
        });
      const recordError =
        Records.textError(b, PROJECT_TEXT_FIELDS) || Records.projectError(b, before);
      if (recordError) return send(res, 422, { error: recordError });
      const fields = [
        'managerId',
        'supervisorId',
        'client',
        'title',
        'aircraft',
        'registration',
        'releaseType',
        'sector',
        'owner',
        'priority',
        'stage',
        'status',
        'scope',
        'edd',
        'startDate',
        'requiredInputs',
        'deliverables',
        'clientFocal',
        'doaFocal',
        'projectManager',
        'site',
        'sage',
        'nreStatus',
        'remarks',
        'doaScope',
        'customerSupport',
        'programme',
        'internalClient',
        'projectTimeline',
        'requestDate',
        'completionDate',
        'taskClassification',
        'department',
        'workshareStatus',
      ];
      if (['managerId', 'supervisorId'].some((k) => Object.hasOwn(b, k))) {
        if (!ps.assignTasks)
          return send(res, 403, {
            error: 'Task assignment permission required to appoint project leads',
          });
        const leads = leadError(db, b);
        if (leads) return send(res, 422, { error: leads });
      }
      if (b.workflowId && b.workflowId !== p.workflowId)
        return send(res, 409, {
          error: 'Existing workflow versions cannot be changed through project editing',
        });
      if (
        (b.status === 'Completed' || b.stage === 'Completed') &&
        db.tasks.some(
          (t) =>
            t.projectId === p.id &&
            Number(t.level || 3) >= 3 &&
            ![
              'Completed',
              'Not Required',
              'Lost/Cancelled',
              'No-Go (Client)',
              'No-Go (DOA)',
              'Lost (DOA)',
            ].includes(t.status),
        )
      )
        return send(res, 409, {
          error: 'Complete or cancel all applicable tasks before completing the project',
        });
      if (
        db.projectWorkflows[p.id] &&
        (b.status === 'Completed' || b.stage === 'Completed') &&
        db.projectWorkflows[p.id].nodes.some(
          (n) => db.projectWorkflows[p.id].states[n.id].status !== 'Completed',
        )
      )
        return send(res, 409, {
          error: 'Complete and sign off all workflow objects before marking the project Completed',
        });
      if (
        (b.status === 'Completed' || b.stage === 'Completed') &&
        (p.status !== 'Completed' || !p.signedOffBy)
      )
        return send(res, 422, {
          error: 'Use Project Action → Sign off project to complete this project',
        });
      const candidate = { ...p };
      for (const k of fields) if (Object.hasOwn(b, k)) candidate[k] = b[k];
      const dateError = projectDateError(candidate);
      if (dateError) return send(res, 422, { error: dateError });
      for (const k of fields) if (Object.hasOwn(b, k)) p[k] = b[k];
      if (p.type === 'commercial' && ps.viewCommercialFields) {
        p.pricing ||= {};
        for (const k of ['rom', 'poStatus', 'negotiationNotes', 'offerDetails', 'agreementDetails'])
          if (Object.hasOwn(b, k)) p.pricing[k] = b[k];
      }
      if (Object.hasOwn(b, 'client') && p.client !== before.client) {
        delete p.clientId;
        delete p.clientContactIds;
        require('./clients').link(db, p);
        DemoConfig.syncFocals(db, p);
      }
      if (Object.hasOwn(b, 'managerId'))
        p.projectManager = db.users.find((u) => u.id === p.managerId)?.name || '';
      if (p.status !== 'Completed' && before.status === 'Completed') {
        delete p.signedOffBy;
        delete p.signedOffAt;
        delete p.signoffComment;
      }
      const changes = diff(before, p, fields.concat(['pricing', 'clientContactIds']));
      if (changes.length)
        audit(db, user, `Updated project ${p.wbs}: ${changes.map((c) => c.field).join(', ')}`, {
          entityType: 'project',
          entityId: p.id,
          projectId: p.id,
          changes,
        });
      write(db);
      return send(res, 200, { ok: true, project: safeProject(p, ps, db, user) });
    }
    if (req.method === 'DELETE' && /^\/api\/projects\/[^/]+$/.test(u.pathname)) {
      if (!ps.deleteProjects)
        return send(res, 403, { error: 'Delete Projects permission required' });
      const pid = u.pathname.split('/').pop(),
        p = project(db, pid);
      if (!p) return send(res, 404, { error: 'Project not found' });
      if (p.type === 'commercial' && !ps.viewCommercial)
        return send(res, 403, { error: 'Project visibility permission required' });
      const tids = db.tasks.filter((t) => t.projectId === pid).map((t) => t.id);
      db.projects = db.projects.filter((x) => x.id !== pid);
      db.tasks = db.tasks.filter((t) => t.projectId !== pid);
      db.comments = db.comments.filter((c) => !tids.includes(c.taskId));
      db.escalations = db.escalations.filter((e) => !tids.includes(e.taskId));
      db.objectAttachments = (db.objectAttachments || []).filter((f) => f.projectId !== pid);
      delete db.projectWorkflows[pid];
      db.projectLinks = db.projectLinks.filter(
        (l) => l.projectId !== pid && l.linkedProjectId !== pid,
      );
      audit(db, user, `Deleted project ${p.wbs} and ${tids.length} tasks`, {
        entityType: 'project',
        entityId: pid,
        projectId: pid,
        projectType: p.type,
        projectStage: p.stage,
      });
      write(db);
      return send(res, 200, { ok: true });
    }

    if (
      await require('./department-actions').handleDepartmentRemoval({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        project,
        canReadTask,
        audit,
        write,
      })
    )
      return;
    if (req.method === 'POST' && u.pathname === '/api/work-packages') {
      if (!ps.createTasks) return send(res, 403, { error: 'Create Tasks permission required' });
      const b = await body(req),
        p = project(db, b.projectId);
      if (!p) return send(res, 404, { error: 'Project not found' });
      if (!canReadTask({}, ps, p, db, user))
        return send(res, 403, { error: 'Project engineering access required' });
      const wbs = nextWbs(db, p, p.wbs),
        t = {
          id: id('wp'),
          projectId: p.id,
          wbs,
          parentWbs: p.wbs,
          level: 2,
          title: b.title || 'Work package',
          department: b.department || b.title || 'Engineering',
          assignee: ps.assignTasks ? b.assignee || 'Unassigned' : 'Unassigned',
          priority: b.priority || 'Normal',
          status: b.status || 'In Progress',
          mhEstimate: Number(b.mhEstimate || 0),
          mhActual: Number(b.mhActual || 0),
          startDate: b.startDate || new Date().toISOString().slice(0, 10),
          dueDate: b.dueDate || '',
          dependency: '',
          action: b.action || '',
          remarks: b.remarks || '',
          flag: '',
          flagReason: '',
        };
      t.title = String(t.title).trim();
      t.department = t.title;
      if (!t.title || t.title.length > 120)
        return send(res, 422, { error: 'Department name must be 1–120 characters' });
      if (
        db.tasks.some(
          (d) =>
            d.projectId === p.id &&
            Number(d.level) === 2 &&
            require('./department-actions').canonical(d.title) ===
              require('./department-actions').canonical(t.title),
        )
      )
        return send(res, 409, { error: 'This department already exists in the project' });
      if (b.workflowNodeId) {
        if (Number(t.level) === 2)
          return send(res, 422, {
            error: 'Link individual tasks, not work package totals, to workflow objects',
          });
        const error = WF.editError(db, p, user, ps, b.workflowNodeId);
        if (error) return send(res, 403, { error });
        t.workflowNodeId = b.workflowNodeId;
      }
      if (Number(t.mhActual) > 0 && (!ps.updateActualMH || !isResource(user)))
        return send(res, 403, {
          error: 'Actual hours require Update Actual MH permission and a named resource account',
        });
      const assignmentError = Assignment.assign(db, t, ps.assignTasks ? b.assigneeId : undefined);
      if (assignmentError) return send(res, 422, { error: assignmentError });
      const validation = taskError(t);
      if (validation) return send(res, 422, { error: validation });
      if (
        t.assignee !== 'Unassigned' &&
        !db.users.some((u) => u.active && isResource(u) && u.name === t.assignee)
      )
        return send(res, 422, { error: 'Assignee must be an active team member' });
      db.tasks.push(t);
      if (t.workflowNodeId) db.projectWorkflows[p.id].revision++;
      audit(db, user, `Created Level 2 work package ${wbs}`, {
        entityType: 'task',
        entityId: t.id,
        workflowNodeId: t.workflowNodeId,
        projectId: p.id,
      });
      write(db);
      return send(res, 201, { ok: true, task: safeTask(t, ps, p) });
    }
    if (req.method === 'POST' && u.pathname === '/api/tasks') {
      if (!ps.createTasks) return send(res, 403, { error: 'Create Tasks permission required' });
      const b = await body(req),
        p = project(db, b.projectId);
      if (!p) return send(res, 404, { error: 'Project not found' });
      if (!b.workflowNodeId) {
        const node = db.projectWorkflows[p.id]?.nodes.find((n) => WF.nodeView(n) === 'departments');
        if (node) b.workflowNodeId = node.id;
      }
      if (!canReadTask({}, ps, p, db, user))
        return send(res, 403, { error: 'Project engineering access required' });
      const parent = b.parentWbs || p.wbs;
      if (
        parent !== p.wbs &&
        !db.tasks.some((t) => t.projectId === p.id && t.wbs === parent && Number(t.level) === 2)
      )
        return send(res, 400, { error: 'Invalid parent work package' });
      const wbs = nextWbs(db, p, parent),
        t = {
          id: id('t'),
          projectId: p.id,
          wbs,
          parentWbs: parent,
          level: 3,
          title: b.title || 'New task',
          department: b.department || 'Engineering',
          assignee: ps.assignTasks ? b.assignee || 'Unassigned' : 'Unassigned',
          priority: b.priority || 'Normal',
          status:
            b.assignee && b.assignee !== 'Unassigned' && (!b.status || b.status === 'To Do')
              ? 'Assigned'
              : b.status || 'To Do',
          mhEstimate: Number(b.mhEstimate || 0),
          mhActual: Number(b.mhActual || 0),
          startDate: b.startDate || new Date().toISOString().slice(0, 10),
          dueDate: b.dueDate || '',
          dependency: b.dependency || '',
          action: b.action || '',
          remarks: b.remarks || '',
          flag: b.flag || '',
          flagReason: b.flagReason || '',
        };
      if (!ps.assignTasks) t.assignee = 'Unassigned';
      if (b.workflowNodeId) {
        if (Number(t.level) === 2)
          return send(res, 422, {
            error: 'Link individual tasks, not work package totals, to workflow objects',
          });
        const error = WF.editError(db, p, user, ps, b.workflowNodeId);
        t.workflowNodeId = b.workflowNodeId;
        if (
          error &&
          !(
            WF.canPlanTask(db, p, user, ps, t) &&
            ['Not Started', 'To Do', 'Assigned'].includes(t.status) &&
            !t.mhActual
          )
        )
          return send(res, 403, { error });
      }
      if (Number(t.mhActual) > 0 && (!ps.updateActualMH || !isResource(user)))
        return send(res, 403, {
          error: 'Actual hours require Update Actual MH permission and a named resource account',
        });
      const assignmentError = Assignment.assign(db, t, ps.assignTasks ? b.assigneeId : undefined);
      if (assignmentError) return send(res, 422, { error: assignmentError });
      const validation = taskError(t);
      if (validation) return send(res, 422, { error: validation });
      if (
        t.assignee !== 'Unassigned' &&
        !db.users.some((u) => u.active && isResource(u) && u.name === t.assignee)
      )
        return send(res, 422, { error: 'Assignee must be an active team member' });
      if (TaskPolicy.required(db) && t.mhActual > 0)
        return send(res, 422, {
          error:
            'Create the task first, then record dated time; actual hours come from its time log',
        });
      const completionError = TaskPolicy.completion(db, t, p, user, ps, b);
      if (completionError)
        return send(res, completionError.status, { error: completionError.error });
      if (t.zeroHoursApproval)
        audit(db, user, 'Approved zero hours during task creation', {
          entityType: 'task',
          entityId: t.id,
          projectId: p.id,
          workflowNodeId: t.workflowNodeId,
          comment: t.zeroHoursApproval.reason,
          changes: [{ field: 'zeroHoursApproval', from: null, to: t.zeroHoursApproval }],
        });
      if (
        t.mhActual > t.mhEstimate &&
        (!['Escalation', 'Bottleneck'].includes(t.flag) || !String(t.flagReason || '').trim())
      )
        return send(res, 422, {
          error: 'Actual MH exceeds estimate. Select Escalation or Bottleneck and enter a reason.',
        });
      if (t.flag)
        db.escalations.unshift({
          id: id('e'),
          taskId: t.id,
          projectId: t.projectId,
          type: t.flag,
          reason: t.flagReason,
          user: user.name,
          ts: now(),
        });
      db.tasks.push(t);
      if (t.workflowNodeId) db.projectWorkflows[p.id].revision++;
      audit(db, user, `Created task ${wbs} — ${t.title}`, {
        entityType: 'task',
        entityId: t.id,
        workflowNodeId: t.workflowNodeId,
        projectId: p.id,
      });
      if (t.assignee !== 'Unassigned')
        notify(db, `Task ${wbs} assigned to ${t.assignee}`, [{ userId: t.assigneeId }]);
      write(db);
      return send(res, 201, { ok: true, task: safeTask(t, ps, p) });
    }
    if (req.method === 'PATCH' && /^\/api\/tasks\/[^/]+$/.test(u.pathname)) {
      const tid = u.pathname.split('/').pop(),
        t = db.tasks.find((x) => x.id === tid);
      if (!t) return send(res, 404, { error: 'Task not found' });
      const p = project(db, t.projectId),
        b = await body(req),
        before = structuredClone(t);
      if (!canReadTask(t, ps, p, db, user) || (!ps.assignTasks && !Assignment.owns(db, t, user)))
        return send(res, 403, { error: 'Only the assignee or a task lead can update this task' });
      if (
        !ps.assignTasks &&
        ['assignee', 'assigneeId', 'mhEstimate', 'title', 'projectId', 'startDate', 'dueDate'].some(
          (k) => Object.hasOwn(b, k) && b[k] !== t[k],
        )
      )
        return send(res, 403, { error: 'Task assignment permission required' });
      const allowed = ['status', 'remarks', 'dependency'];
      if (ps.updateActualMH) allowed.push('mhActual');
      if (ps.raiseEscalations) allowed.push('flag', 'flagReason');
      if (ps.assignTasks)
        allowed.push(
          'workflowNodeId',
          'assignee',
          'assigneeId',
          'priority',
          'mhEstimate',
          'dueDate',
          'department',
          'startDate',
          'action',
          'title',
          'plannedAllocations',
        );
      if (
        Object.hasOwn(b, 'mhActual') &&
        !ps.updateActualMH &&
        Number(b.mhActual) !== Number(t.mhActual || 0)
      )
        return send(res, 403, { error: 'Update Actual MH permission required' });
      const candidate = { ...t };
      for (const k of allowed)
        if (Object.hasOwn(b, k))
          candidate[k] = ['mhActual', 'mhEstimate'].includes(k) ? Number(b[k] || 0) : b[k];
      if (
        ['startDate', 'dueDate', 'mhEstimate'].some((k) => Object.hasOwn(b, k) && b[k] !== t[k]) &&
        !Object.hasOwn(b, 'plannedAllocations')
      )
        delete candidate.plannedAllocations;
      if (Object.hasOwn(b, 'plannedAllocations')) {
        if (!ps.assignTasks)
          return send(res, 403, {
            error: 'Task assignment permission required to change daily allocations',
          });
        const entries = b.plannedAllocations;
        if (entries === null) delete candidate.plannedAllocations;
        else {
          if (
            !entries ||
            typeof entries !== 'object' ||
            Array.isArray(entries) ||
            Object.keys(entries).length > 366
          )
            return send(res, 422, { error: 'Use at most 366 daily allocations' });
          let sum = 0;
          for (const [date, hours] of Object.entries(entries)) {
            if (
              !validDate(date) ||
              !candidate.startDate ||
              !candidate.dueDate ||
              date < candidate.startDate ||
              date > candidate.dueDate ||
              typeof hours !== 'number' ||
              !Number.isFinite(hours) ||
              hours <= 0 ||
              hours > 24
            )
              return send(res, 422, {
                error:
                  'Daily allocations need positive hours up to 24, within the planned start and finish',
              });
            sum += hours;
          }
          if (Math.abs(sum - Number(candidate.mhEstimate)) > 0.0001)
            return send(res, 422, { error: 'Daily allocations must add up to the task estimate' });
          candidate.plannedAllocations = entries;
        }
      }
      const assignmentError = Assignment.assign(db, candidate, b.assigneeId, t);
      if (assignmentError) return send(res, 422, { error: assignmentError });
      const validation = taskError(candidate);
      if (validation) return send(res, 422, { error: validation });
      if (
        candidate.assignee !== 'Unassigned' &&
        candidate.assigneeId !== before.assigneeId &&
        !db.users.some((u) => u.active && isResource(u) && u.name === candidate.assignee)
      )
        return send(res, 422, { error: 'Assignee must be an active team member' });
      if (
        (before.assignee !== candidate.assignee || before.assigneeId !== candidate.assigneeId) &&
        candidate.assignee !== 'Unassigned' &&
        candidate.status === 'To Do'
      )
        candidate.status = 'Assigned';
      if (
        Number(candidate.mhActual) > Number(candidate.mhEstimate) &&
        (!['Escalation', 'Bottleneck'].includes(candidate.flag) ||
          !String(candidate.flagReason || '').trim())
      )
        return send(res, 422, {
          error: 'Actual MH exceeds estimate. Select Escalation or Bottleneck and enter a reason.',
        });
      if (t.defaultRoleId && (b.assigneeId || (b.assignee && b.assignee !== 'Unassigned'))) {
        const assignee = db.users.find(
          (u) => u.id === b.assigneeId || (!b.assigneeId && u.name === b.assignee),
        );
        if (!assignee || (assignee.id !== t.assigneeId && assignee.profileId !== t.defaultRoleId))
          return send(res, 422, {
            error: 'Choose an assignee with the task’s configured default role',
          });
      }
      const planningOnly = Object.keys(b).every((k) =>
        [
          'assignee',
          'assigneeId',
          'mhEstimate',
          'startDate',
          'dueDate',
          'priority',
          'title',
          'department',
          'plannedAllocations',
          'workflowNodeId',
        ].includes(k),
      );
      if (
        Object.hasOwn(b, 'mhActual') &&
        Number(b.mhActual) !== Number(t.mhActual || 0) &&
        !isResource(user)
      )
        return send(res, 403, { error: 'Administration-only accounts cannot record actual hours' });
      if (
        t.timeEntries?.length &&
        Object.hasOwn(b, 'mhActual') &&
        Number(b.mhActual) !== Number(t.mhActual)
      )
        return send(res, 409, {
          error: 'Actual hours are calculated from time entries. Log time instead.',
        });
      if (
        t.workflowNodeId &&
        !WF.canUpdateTask(db, p, user, ps, t) &&
        !(planningOnly && WF.canPlanTask(db, p, user, ps, t))
      )
        return send(res, 403, {
          error: 'Workflow object is locked for execution; only task planning is available',
        });
      if (Object.hasOwn(b, 'workflowNodeId')) {
        if (!ps.assignTasks)
          return send(res, 403, { error: 'Task assignment permission required' });
        if (b.workflowNodeId) {
          if (Number(t.level) === 2)
            return send(res, 422, {
              error: 'Link individual tasks, not work package totals, to workflow objects',
            });
          const error = WF.editError(db, p, user, ps, b.workflowNodeId);
          if (
            error &&
            !(
              ['Not Started', 'To Do', 'Assigned'].includes(candidate.status) &&
              !candidate.mhActual &&
              WF.canPlanTask(db, p, user, ps, { ...candidate, workflowNodeId: b.workflowNodeId })
            )
          )
            return send(res, 403, { error });
        }
        candidate.workflowNodeId = b.workflowNodeId || '';
      }
      if (
        TaskPolicy.required(db) &&
        Object.hasOwn(b, 'mhActual') &&
        Number(b.mhActual) !== Number(t.mhActual || 0)
      )
        return send(res, 409, {
          error: 'Actual hours must be recorded or corrected through dated time entries',
        });
      if (
        (before.status === 'Completed' && candidate.status !== 'Completed') ||
        (candidate.zeroHoursApproval && !TaskPolicy.validZero(candidate))
      )
        delete candidate.zeroHoursApproval;
      if (
        candidate.status === 'Completed' &&
        (before.status !== 'Completed' || TaskPolicy.scope(before) !== TaskPolicy.scope(candidate))
      ) {
        const completionError = TaskPolicy.completion(db, candidate, p, user, ps, b);
        if (completionError)
          return send(res, completionError.status, { error: completionError.error });
      }
      if (JSON.stringify(before.zeroHoursApproval) !== JSON.stringify(candidate.zeroHoursApproval))
        audit(
          db,
          user,
          candidate.zeroHoursApproval
            ? 'Approved zero hours during completion'
            : 'Withdrew zero-hours approval after task changes',
          {
            entityType: 'task',
            entityId: t.id,
            projectId: p.id,
            workflowNodeId: t.workflowNodeId,
            comment:
              candidate.zeroHoursApproval?.reason ||
              'Task scope, assignment or completion state changed',
            changes: [
              {
                field: 'zeroHoursApproval',
                from: before.zeroHoursApproval || null,
                to: candidate.zeroHoursApproval || null,
              },
            ],
          },
        );
      if (!candidate.zeroHoursApproval) delete t.zeroHoursApproval;
      Object.assign(t, candidate);
      if (t.workflowNodeId || before.workflowNodeId) db.projectWorkflows[p.id].revision++;
      const changes = diff(before, t, allowed);
      if (changes.length) {
        audit(db, user, `Updated task ${t.wbs}: ${changes.map((c) => c.field).join(', ')}`, {
          entityType: 'task',
          entityId: t.id,
          workflowNodeId: t.workflowNodeId,
          projectId: t.projectId,
          changes,
        });
        if ((before.assignee !== t.assignee || before.assigneeId !== t.assigneeId) && t.assignee)
          notify(db, `Task ${t.wbs} assigned to ${t.assignee}`, [{ userId: t.assigneeId }]);
        if (before.flag !== t.flag || before.flagReason !== t.flagReason) {
          db.escalations.unshift({
            id: id('e'),
            taskId: t.id,
            projectId: t.projectId,
            type: t.flag,
            reason: t.flagReason,
            user: user.name,
            ts: now(),
          });
          if (t.flag)
            notify(db, `${t.flag} flagged on ${t.wbs}`, [
              'Senior Management',
              'System Administrator',
            ]);
        }
      }
      write(db);
      return send(res, 200, { ok: true, task: safeTask(t, ps, p) });
    }
    if (
      await require('./time-corrections').handleTimeCorrections({
        req,
        res,
        url: u,
        db,
        user,
        ps,
        WF,
        body,
        send,
        project,
        canReadTask,
        safeTask,
        audit,
        write,
        id,
        now,
        notify,
      })
    )
      return;
    if (req.method === 'POST' && /^\/api\/tasks\/[^/]+\/time-entries$/.test(u.pathname)) {
      const t = db.tasks.find((t) => t.id === u.pathname.split('/')[3]),
        b = await body(req);
      if (!t) return send(res, 404, { error: 'Task not found' });
      const p = project(db, t.projectId);
      const worker = db.users.find((u) => u.id === t.assigneeId && u.active && isResource(u));
      const onBehalf = !Assignment.owns(db, t, user);
      if (
        onBehalf &&
        (!ps.manageTime ||
          !([p.managerId, p.supervisorId].includes(user.id) || ps.manageTeam || ps.manageUsers))
      )
        return send(res, 403, {
          error:
            'Recording time for another person requires Manage Time and project lead or staff management access',
        });
      if (
        !worker ||
        !ps.updateActualMH ||
        !canReadTask(t, ps, p, db, user) ||
        Number(t.level || 3) < 3
      )
        return send(res, 403, {
          error: 'Only the assigned team member can log time on an individual task',
        });
      if (
        [
          'Completed',
          'Lost/Cancelled',
          'Not Required',
          'No-Go (Client)',
          'No-Go (DOA)',
          'Lost (DOA)',
        ].includes(t.status) ||
        !WF.canUpdateTask(db, p, user, ps, t)
      )
        return send(res, 403, {
          error: 'Reopen completed work or wait for workflow prerequisites before logging time',
        });
      if (onBehalf && (typeof b.reason !== 'string' || !b.reason.trim() || b.reason.length > 2000))
        return send(res, 422, { error: 'Enter an approval reason of 1–2000 characters' });
      let today;
      try {
        today = workToday(b.timeZone || 'UTC');
      } catch (e) {
        return send(res, 422, { error: e.message });
      }
      const hours = Number(b.hours),
        description = String(b.description || '').trim();
      if (
        planningDateError(b.date, b.date) ||
        !b.date ||
        b.date > today ||
        !Number.isFinite(hours) ||
        hours <= 0 ||
        hours > 24 ||
        !description ||
        description.length > 2000
      )
        return send(res, 422, {
          error:
            'Enter a valid date up to today, hours above zero and at most 24, and a description (maximum 2000 characters)',
        });
      const entryId = String(b.entryId || '');
      if (!/^[a-zA-Z0-9-]{8,100}$/.test(entryId))
        return send(res, 422, { error: 'A unique time entry reference is required' });
      if ((t.timeEntries || []).some((e) => e.id === entryId))
        return send(res, 200, { ok: true, task: safeTask(t, ps, p) });
      const daily = db.tasks
        .flatMap((t) => t.timeEntries || [])
        .filter((e) => e.userId === worker.id && e.date === b.date)
        .reduce((sum, e) => sum + e.hours, 0);
      if (daily + hours > 24)
        return send(res, 422, { error: 'Daily logged time across tasks cannot exceed 24 hours' });
      const opening = t.actualOpeningBalance ?? Number(t.mhActual || 0),
        actual =
          Math.round(
            (opening + (t.timeEntries || []).reduce((sum, e) => sum + e.hours, 0) + hours) * 10000,
          ) / 10000;
      if (
        actual > Number(t.mhEstimate || 0) &&
        !String(b.overrunReason || t.flagReason || '').trim()
      )
        return send(res, 422, {
          error: 'Actual hours exceed the estimate. An overrun reason is required',
        });
      t.actualOpeningBalance = opening;
      (t.timeEntries ||= []).push({
        id: entryId,
        date: b.date,
        hours,
        description,
        userId: worker.id,
        user: worker.name,
        recordedById: user.id,
        recordedBy: user.name,
        approvedById: onBehalf ? user.id : undefined,
        approvalReason: onBehalf ? String(b.reason).trim() : undefined,
        createdAt: now(),
        revision: 1,
        timeZone: b.timeZone || 'UTC',
      });
      t.mhActual = actual;
      if (actual > Number(t.mhEstimate || 0)) {
        t.flag = 'Escalation';
        t.flagReason = String(b.overrunReason || t.flagReason).trim();
        db.escalations.unshift({
          id: id('e'),
          taskId: t.id,
          projectId: p.id,
          type: t.flag,
          reason: t.flagReason,
          user: user.name,
          ts: now(),
        });
        notify(db, `Hours exceeded estimate on ${t.wbs}`, [
          'Senior Management',
          'System Administrator',
        ]);
      }
      if (t.workflowNodeId) db.projectWorkflows[p.id].revision++;
      audit(db, user, `Logged ${hours} hours on ${t.wbs}`, {
        entityType: 'task',
        entityId: t.id,
        projectId: p.id,
        workflowNodeId: t.workflowNodeId,
        changes: [
          {
            field: 'timeEntry',
            from: null,
            to: {
              date: b.date,
              hours,
              description,
              workerId: worker.id,
              recordedById: user.id,
              approvedById: onBehalf ? user.id : null,
            },
          },
        ],
        comment: onBehalf ? String(b.reason).trim() : '',
      });
      write(db);
      return send(res, 201, { ok: true, task: safeTask(t, ps, p) });
    }
    if (req.method === 'DELETE' && /^\/api\/tasks\/[^/]+$/.test(u.pathname)) {
      if (!ps.createTasks) return send(res, 403, { error: 'Create Tasks permission required' });
      const tid = u.pathname.split('/').pop(),
        t = db.tasks.find((x) => x.id === tid);
      if (!t) return send(res, 404, { error: 'Task not found' });
      if (t.workflowNodeId) {
        const error = WF.editError(db, project(db, t.projectId), user, ps, t.workflowNodeId);
        if (error) return send(res, 403, { error });
      }
      if (!canReadTask(t, ps, project(db, t.projectId), db, user))
        return send(res, 403, { error: 'Task access required' });
      if (db.tasks.some((x) => x.projectId === t.projectId && x.parentWbs === t.wbs))
        return send(res, 409, { error: 'Delete child tasks before deleting a work package' });
      if (Number(t.mhActual) > 0 || TaskPolicy.hasHours(t))
        return send(res, 409, {
          error:
            'This task has recorded hours and cannot be deleted. Set its status to Not Required or Lost/Cancelled instead.',
        });
      db.tasks = db.tasks.filter((x) => x.id !== tid);
      db.comments = db.comments.filter((c) => c.taskId !== tid);
      audit(db, user, `Deleted task ${t.wbs}`, {
        entityType: 'task',
        entityId: tid,
        workflowNodeId: t.workflowNodeId,
        projectId: t.projectId,
      });
      write(db);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && /^\/api\/tasks\/[^/]+\/comments$/.test(u.pathname)) {
      const tid = u.pathname.split('/')[3],
        t = db.tasks.find((x) => x.id === tid),
        b = await body(req);
      if (!t) return send(res, 404, { error: 'Task not found' });
      if (!canReadTask(t, ps, project(db, t.projectId), db, user))
        return send(res, 403, { error: 'Task access required' });
      if (t.workflowNodeId && !WF.canUpdateTask(db, project(db, t.projectId), user, ps, t))
        return send(res, 403, { error: 'Workflow object is locked or read-only' });
      if (!String(b.text || '').trim()) return send(res, 400, { error: 'Comment is required' });
      const c = {
        id: id('c'),
        taskId: tid,
        projectId: t.projectId,
        text: String(b.text).trim(),
        user: user.name,
        ts: now(),
      };
      db.comments.unshift(c);
      audit(db, user, `Commented on task ${t.wbs}`, {
        entityType: 'comment',
        entityId: c.id,
        projectId: t.projectId,
      });
      write(db);
      return send(res, 201, { ok: true, comment: c });
    }

    if (req.method === 'GET' && u.pathname === '/api/capacity') {
      if (!ps.viewCapacity) return send(res, 403, { error: 'View Capacity permission required' });
      const start = u.searchParams.get('start') || workToday(DemoConfig.calendar(db).timeZone),
        days = Math.min(90, Math.max(1, Number(u.searchParams.get('days') || 14))),
        standard = Number(db.settings.standardHoursPerDay || 8);
      if (!validDate(start) || !Number.isFinite(days))
        return send(res, 400, { error: 'Invalid capacity date or day count' });
      const dates = [];
      let d = new Date(`${start}T00:00:00Z`);
      for (let i = 0; i < days; i++) {
        dates.push(d.toISOString().slice(0, 10));
        d.setUTCDate(d.getUTCDate() + 1);
      }
      const rows = db.users
        .filter((u) => u.active && isResource(u))
        .map((person) => {
          const booked = {},
            allocations = {};
          for (const t of db.tasks.filter(
            (t) =>
              Assignment.owns(db, t, person) &&
              Number(t.level || 3) >= 3 &&
              ![
                'Completed',
                'Lost/Cancelled',
                'Not Required',
                'No-Go (Client)',
                'No-Go (DOA)',
                'Lost (DOA)',
              ].includes(t.status) &&
              canReadTask(t, ps, project(db, t.projectId), db, user),
          )) {
            const spread =
              t.plannedAllocations ||
              spreadHours(
                t.startDate,
                Number(t.mhEstimate || 0),
                Math.max(0.25, standard - DemoConfig.calendar(db).reserveHours),
                t.dueDate,
                DemoConfig.calendar(db),
              );
            for (const [dt, h] of Object.entries(spread)) {
              booked[dt] = (booked[dt] || 0) + h;
              (allocations[dt] ||= []).push({ taskId: t.id, hours: h });
            }
          }
          const cells = dates.map((date) => {
            const leave = db.leave.find((l) => l.userId === person.id && l.date === date);
            const cal = DemoConfig.calendar(db),
              weekend =
                !cal.workingDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ||
                cal.holidays.includes(date);
            const cap =
              weekend || leave
                ? 0
                : Math.max(0, Number(person.capacity || standard) - cal.reserveHours);
            const used = Number(booked[date] || 0);
            return {
              date,
              booked: used,
              capacity: cap,
              free: Math.max(0, cap - used),
              nonWorking: weekend,
              leave: leave?.type || '',
              allocations: allocations[date] || [],
            };
          });
          return {
            userId: person.id,
            user: person.name,
            position: person.position,
            capacity: Number(person.capacity || standard),
            cells,
          };
        });
      return send(res, 200, { start, days, rows });
    }
    if (req.method === 'POST' && u.pathname === '/api/leave') {
      if (!ps.manageLeave) return send(res, 403, { error: 'Manage Leave permission required' });
      const b = await body(req);
      if (!b.user || !b.date) return send(res, 400, { error: 'User and date are required' });
      const leaveText = Records.textError(b, ['type', 'note']);
      if (leaveText) return send(res, 422, { error: leaveText });
      const target = b.userId
        ? db.users.find((u) => u.id === b.userId)
        : db.users.filter((u) => u.name === b.user).length === 1
          ? db.users.find((u) => u.name === b.user)
          : null;
      if (!b.date || planningDateError(b.date, '') || !target?.active || !isResource(target))
        return send(res, 422, {
          error: 'An active team member and a valid date between 1900 and 2100 are required',
        });
      if (db.leave.some((l) => l.userId === target.id && l.date === b.date))
        return send(res, 409, { error: 'Leave already recorded for this day' });
      const l = {
        id: id('l'),
        user: target.name,
        userId: target.id,
        date: b.date,
        type: b.type || 'Leave',
        note: b.note || '',
      };
      db.leave.push(l);
      audit(db, user, `Marked ${l.type} for ${l.user} on ${l.date}`, {
        entityType: 'leave',
        entityId: l.id,
      });
      write(db);
      return send(res, 201, { ok: true, id: l.id });
    }
    if (req.method === 'DELETE' && /^\/api\/leave\/[^/]+$/.test(u.pathname)) {
      if (!ps.manageLeave) return send(res, 403, { error: 'Manage Leave permission required' });
      const lid = u.pathname.split('/').pop(),
        l = db.leave.find((x) => x.id === lid);
      if (!l) return send(res, 404, { error: 'Leave record not found' });
      db.leave = db.leave.filter((x) => x.id !== lid);
      audit(db, user, `Removed ${l.type} for ${l.user} on ${l.date}`, {
        entityType: 'leave',
        entityId: lid,
      });
      write(db);
      return send(res, 200, { ok: true });
    }

    if (req.method === 'POST' && u.pathname === '/api/users') {
      if (!ps.manageTeam) return send(res, 403, { error: 'Manage Team permission required' });
      const b = await body(req);
      const identityError = accountInputError(db, b);
      if (identityError) return send(res, 422, { error: identityError });
      if (!String(b.name || '').trim()) return send(res, 400, { error: 'Name is required' });
      const nu = {
        id: id('u'),
        name: String(b.name).trim(),
        username: String(b.username || b.name).trim(),
        userId: String(b.userId || Math.floor(Math.random() * 900000 + 100000)),
        email: String(b.email || '').trim(),
        position: String(b.position || '').trim(),
        capacity: Number(b.capacity || 8),
        profileId: b.profileId && profileExists(db, b.profileId) ? b.profileId : 'prof-tse',
        active: b.active !== false,
      };
      if (protectedUser(db, user, null, nu.profileId))
        return send(res, 403, { error: 'You cannot assign a role with access above your own' });
      if (uniqueUserConflict(db, null, nu.username, nu.userId))
        return send(res, 409, { error: 'Username or User ID already exists' });
      db.users.push(nu);
      audit(db, user, `Added team member ${nu.name}`, { entityType: 'user', entityId: nu.id });
      write(db);
      return send(res, 201, { ok: true, id: nu.id });
    }
    if (req.method === 'PATCH' && /^\/api\/users\/[^/]+$/.test(u.pathname)) {
      if (!ps.manageTeam) return send(res, 403, { error: 'Manage Team permission required' });
      const uid = u.pathname.split('/').pop(),
        target = db.users.find((x) => x.id === uid);
      if (!target) return send(res, 404, { error: 'User not found' });
      const b = await body(req),
        before = structuredClone(target);
      const identityError = accountInputError(db, b, uid);
      if (identityError) return send(res, 422, { error: identityError });
      if (
        Object.hasOwn(b, 'capacity') &&
        (!Number.isFinite(Number(b.capacity)) ||
          Number(b.capacity) < (isResource(target) ? 0.01 : 0) ||
          Number(b.capacity) > 24 ||
          (!isResource(target) && Number(b.capacity) !== 0))
      )
        return send(res, 422, { error: 'Daily capacity must be greater than zero and at most 24' });
      if (protectedUser(db, user, target))
        return send(res, 403, { error: 'You cannot manage an account with access above your own' });
      if (target.id === user.id && b.active === false)
        return send(res, 400, { error: 'You cannot deactivate your own account' });
      if (
        isSystemAdmin(target) &&
        b.active === false &&
        db.users.filter((x) => x.active && isSystemAdmin(x)).length <= 1
      )
        return send(res, 400, { error: 'At least one active System Administrator must remain' });
      for (const k of ['name', 'email', 'position'])
        if (Object.hasOwn(b, k)) target[k] = String(b[k]).trim();
      if (Object.hasOwn(b, 'capacity')) target.capacity = Number(b.capacity);
      applyAccountStatus(target, b);
      const openTasks = before.active && !target.active ? notifyOpenWork(db, target, user) : 0;
      Assignment.renamed(db, target);
      const changes = diff(before, target, ['name', 'email', 'position', 'capacity', 'active']);
      if (changes.length)
        audit(db, user, `Updated team member ${target.name}`, {
          entityType: 'user',
          entityId: uid,
          changes,
        });
      write(db);
      return send(res, 200, { ok: true, openTasks });
    }
    if (req.method === 'DELETE' && /^\/api\/users\/[^/]+$/.test(u.pathname)) {
      if (!ps.manageTeam) return send(res, 403, { error: 'Manage Team permission required' });
      const uid = u.pathname.split('/').pop(),
        target = db.users.find((x) => x.id === uid);
      if (!target) return send(res, 404, { error: 'User not found' });
      if (target.id === user.id)
        return send(res, 400, { error: 'You cannot deactivate your own account' });
      if (protectedUser(db, user, target))
        return send(res, 403, { error: 'You cannot manage an account with access above your own' });
      if (isSystemAdmin(target) && db.users.filter((x) => x.active && isSystemAdmin(x)).length <= 1)
        return send(res, 400, { error: 'At least one active System Administrator must remain' });
      const openTasks = target.active ? notifyOpenWork(db, target, user) : 0;
      target.active = false;
      revokeUserSessions(uid);
      audit(db, user, `Deactivated team member ${target.name}`, {
        entityType: 'user',
        entityId: uid,
      });
      write(db);
      return send(res, 200, { ok: true, openTasks });
    }

    if (req.method === 'POST' && u.pathname === '/api/import') {
      if (!ps.importData) return send(res, 403, { error: 'Import permission required' });
      if (!(ps.createCommercial || ps.createEER) || !ps.createTasks)
        return send(res, 403, {
          error: 'Project creation and task permissions required for tracker import',
        });
      const b = await body(req);
      const rows = Array.isArray(b.rows) ? b.rows : [];
      if (!rows.length) return send(res, 400, { error: 'No rows supplied' });
      if (rows.length > 10000) return send(res, 422, { error: 'Import limit is 10000 rows' });
      const rowNumbers = new Map(rows.map((row, i) => [row, i + 2]));
      const knownRoots = new Set(db.projects.map((p) => String(p.wbs)));
      const incoming = new Set();
      for (const [i, row] of rows.entries()) {
        if (!row || typeof row !== 'object' || Array.isArray(row))
          return send(res, 422, { error: 'Unreadable data on row ' + (i + 2) });
        const wbs = String(row.WBS ?? row.wbs ?? '').trim(),
          level = Number(row.Level ?? row.level ?? 0);
        if (!wbs || ![1, 2, 3].includes(level) || incoming.has(wbs))
          return send(res, 422, { error: 'Invalid or duplicate WBS / Level on row ' + (i + 2) });
        incoming.add(wbs);
        if (level === 1) knownRoots.add(wbs);
        for (const k of ['MH Estimations', 'Actual MH', 'mhEstimate', 'mhActual'])
          if (Object.hasOwn(row, k) && (!Number.isFinite(Number(row[k])) || Number(row[k]) < 0))
            return send(res, 422, { error: 'Invalid man-hours on row ' + (i + 2) });
      }
      for (const [i, row] of rows.entries()) {
        const wbs = String(row.WBS ?? row.wbs).trim();
        if (Number(row.Level ?? row.level) > 1 && !knownRoots.has(wbs.split('.')[0]))
          return send(res, 422, { error: 'Unknown project WBS on row ' + (i + 2) });
      }
      const importError = TrackerImport.error(db, rows, ps);
      if (importError) return send(res, importError.status, { error: importError.error });
      for (const [i, row] of rows.entries()) {
        const level = Number(row.Level ?? row.level);
        const dateError = planningDateError(
          row['Start Date'] ?? new Date().toISOString().slice(0, 10),
          level === 1 ? row['Expected Delivery Date'] || '' : row['Due Date'] || '',
          level === 1 ? 'Expected delivery date' : 'Due date',
        );
        if (dateError) return send(res, 422, { error: dateError + ' on row ' + (i + 2) });
      }
      for (const [i, row] of rows.entries()) {
        const error = Records.statusError(
          TrackerImport.status(row),
          Number(row.Level ?? row.level) === 1 ? 'project' : 'task',
        );
        if (error) return send(res, 422, { error: error + ' on row ' + (i + 2) });
      }
      if (TaskPolicy.required(db))
        for (const [i, row] of rows.entries()) {
          if (Number(row.Level ?? row.level) !== 3) continue;
          const actual = Number(row['Actual MH'] ?? row.mhActual ?? 0),
            complete = TrackerImport.status(row) === 'Completed';
          if (
            actual > 0 &&
            (!validDate(row['Work Date']) ||
              row['Work Date'] > workToday(DemoConfig.calendar(db).timeZone) ||
              typeof row['Time approval reason'] !== 'string' ||
              !row['Time approval reason'].trim() ||
              row['Time approval reason'].length > 2000 ||
              row['Work Date'] < '1900-01-01' ||
              actual > 24)
          )
            return send(res, 422, {
              error:
                'Imported actual hours require Work Date, Time approval reason and at most 24 hours per day on row ' +
                (i + 2),
            });
          if (complete && !actual && !String(row['Zero-hours reason'] || '').trim())
            return send(res, 422, {
              error:
                'Completed imported tasks require approved hours or a Zero-hours reason on row ' +
                (i + 2),
            });
          if ((actual > 0 || complete) && (!ps.manageTime || !ps.updateActualMH))
            return send(res, 403, {
              error: 'Staff-time approval permission required for completed or actual-hour imports',
            });
        }
      const sourceRows = structuredClone(rows);
      rows.sort((a, b) => Number(a.Level ?? a.level) - Number(b.Level ?? b.level));
      const createdProjects = new Map();
      let projectsAdded = 0,
        tasksAdded = 0;
      for (const row of rows) {
        const wbs = String(row.WBS ?? row.wbs ?? '').trim(),
          level = Number(row.Level ?? row.level ?? 0);
        if (!wbs) continue;
        if (level === 1) {
          const existing = db.projects.find((p) => String(p.wbs) === wbs);
          if (existing) {
            createdProjects.set(wbs, existing);
            continue;
          }
          const type = TrackerImport.projectType(row);
          const p = {
            id: id('p'),
            wbs,
            type,
            client: TrackerImport.text(
              row,
              ['CLIENT', 'Client'],
              type === 'commercial' ? '' : 'Internal',
            ),
            title: TrackerImport.text(row, ['Project', 'project', 'Details'], 'Imported project'),
            aircraft: String(row.Aircraft ?? ''),
            registration: String(row['A/C Reg'] ?? ''),
            releaseType: String(row['MRO Release'] ?? ''),
            sector: String(row['ETS Sub-Dept'] ?? ''),
            owner: String(row.Owner ?? ''),
            priority: TrackerImport.text(row, ['Priority'], 'Normal'),
            stage: TrackerImport.text(row, ['Stage'], TrackerImport.status(row)),
            status: TrackerImport.status(row),
            scope: String(row['DOA Scope'] ?? ''),
            edd: String(row['Expected Delivery Date'] ?? ''),
            startDate: String(row['Start Date'] ?? new Date().toISOString().slice(0, 10)),
            remarks: String(row.Remarks ?? ''),
            pricing: type === 'commercial' ? {} : undefined,
          };
          db.projects.push(p);
          createdProjects.set(wbs, p);
          projectsAdded++;
        } else if (level >= 2) {
          const root = wbs.split('.')[0],
            p = createdProjects.get(root) || db.projects.find((x) => String(x.wbs) === root);
          if (!p) continue;
          if (db.tasks.some((t) => String(t.wbs) === wbs && t.projectId === p.id)) continue;
          const t = {
            id: id(level === 2 ? 'wp' : 't'),
            projectId: p.id,
            wbs,
            parentWbs: wbs.split('.').slice(0, -1).join('.'),
            level,
            title: TrackerImport.text(row, ['Details', 'Task', 'Project'], 'Imported task'),
            department: TrackerImport.text(row, ['ETS Sub-Dept', 'Department'], 'Engineering'),
            assignee: TrackerImport.text(row, ['Owner', 'Assignee'], 'Unassigned'),
            priority: TrackerImport.text(row, ['Priority'], 'Normal'),
            status: TrackerImport.status(row),
            mhEstimate: Number(row['MH Estimations'] ?? row.mhEstimate ?? 0),
            mhActual: Number(row['Actual MH'] ?? row.mhActual ?? 0),
            startDate: String(row['Start Date'] ?? new Date().toISOString().slice(0, 10)),
            dueDate: String(row['Due Date'] ?? ''),
            dependency: String(row.Dependency ?? ''),
            action: String(row.Action ?? ''),
            remarks: String(row.Remarks ?? ''),
            flag: String(row.Escalation ?? ''),
            flagReason: String(row['Escalation Reason'] ?? ''),
          };
          if (TaskPolicy.required(db)) {
            if (!canReadTask({}, ps, p, db, user))
              return send(res, 403, {
                error: 'Project visibility and engineering access required for imports',
              });
            const assignmentError = Assignment.assign(db, t);
            if (assignmentError)
              return send(res, 422, {
                error: assignmentError + ' on row ' + rowNumbers.get(row),
              });
            if (t.mhActual > 0) {
              if (!TaskPolicy.canApprove(p, user, ps))
                return send(res, 403, {
                  error:
                    'Project lead or staff management access required to approve imported hours',
                });
              if (!t.assigneeId)
                return send(res, 422, {
                  error: 'Choose an existing assigned worker for imported actual hours',
                });
              const daily = db.tasks
                .flatMap((t) => t.timeEntries || [])
                .filter((e) => e.userId === t.assigneeId && e.date === row['Work Date'])
                .reduce((n, e) => n + e.hours, 0);
              if (daily + t.mhActual > 24)
                return send(res, 422, {
                  error: 'Imported daily hours across tasks cannot exceed 24',
                });
              t.actualOpeningBalance = 0;
              t.timeEntries = [
                {
                  id: id('import-time'),
                  date: row['Work Date'],
                  hours: t.mhActual,
                  description: 'Imported actual hours',
                  userId: t.assigneeId,
                  user: t.assignee,
                  recordedById: user.id,
                  recordedBy: user.name,
                  approvedById: user.id,
                  approvalReason: String(row['Time approval reason']).trim(),
                  createdAt: now(),
                  revision: 1,
                },
              ];
              audit(db, user, 'Approved imported actual hours', {
                entityType: 'task',
                entityId: t.id,
                projectId: p.id,
                comment: String(row['Time approval reason']).trim(),
                changes: [{ field: 'timeEntry', from: null, to: t.timeEntries[0] }],
              });
            }
            const completionError = TaskPolicy.completion(db, t, p, user, ps, {
              zeroHoursReason: row['Zero-hours reason'],
            });
            if (completionError)
              return send(res, completionError.status, { error: completionError.error });
            if (t.zeroHoursApproval)
              audit(db, user, 'Approved zero hours during import', {
                entityType: 'task',
                entityId: t.id,
                projectId: p.id,
                comment: t.zeroHoursApproval.reason,
                changes: [{ field: 'zeroHoursApproval', from: null, to: t.zeroHoursApproval }],
              });
          }
          db.tasks.push(t);
          tasksAdded++;
        }
      }
      db.importHistory ||= [];
      const importId = id('import');
      db.importHistory.push({
        id: importId,
        createdAt: now(),
        createdById: user.id,
        sourceRows,
        records: sourceRows.map((row) => {
          const wbs = String(row.WBS ?? row.wbs).trim();
          const record =
            Number(row.Level ?? row.level) === 1
              ? db.projects.find((p) => String(p.wbs) === wbs)
              : db.tasks.find((t) => String(t.wbs) === wbs);
          return {
            wbs,
            entityId: record?.id || null,
            entityType: Number(row.Level ?? row.level) === 1 ? 'project' : 'task',
          };
        }),
      });
      audit(
        db,
        user,
        `Imported tracker data: ${projectsAdded} projects, ${tasksAdded} child records`,
        { entityType: 'import', entityId: importId },
      );
      write(db);
      return send(res, 200, { ok: true, projectsAdded, tasksAdded, importId });
    }

    if (req.method === 'PATCH' && u.pathname === '/api/settings') {
      if (!ps.manageSettings)
        return send(res, 403, { error: 'Manage Settings permission required' });
      const b = await body(req),
        before = structuredClone(db.settings);
      if (
        ['projectTypes', 'userFields', 'workCalendar', 'taskCompletionRequiresTime'].some((k) =>
          Object.hasOwn(b, k),
        )
      )
        return send(res, 422, {
          error:
            'Use the dedicated configuration screen for project types, profile fields and calendars',
        });
      if (b.registerConfig && Register.error(b.registerConfig))
        return send(res, 422, { error: Register.error(b.registerConfig) });
      if (
        Object.hasOwn(b, 'standardHoursPerDay') &&
        (!Number.isFinite(Number(b.standardHoursPerDay)) ||
          Number(b.standardHoursPerDay) <= 0 ||
          Number(b.standardHoursPerDay) > 24)
      )
        return send(res, 422, { error: 'Standard hours must be greater than zero and at most 24' });
      db.settings = { ...db.settings, ...b };
      audit(db, user, 'Updated system settings', {
        entityType: 'settings',
        changes: diff(before, db.settings, Object.keys(b)),
      });
      write(db);
      return send(res, 200, { ok: true, settings: db.settings });
    }
    if (req.method === 'POST' && u.pathname === '/api/notifications/read') {
      const b = await body(req),
        ids = b.ids || db.notifications.map((n) => n.id);
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string'))
        return send(res, 422, { error: 'Choose valid notification IDs' });
      db.notifications.forEach((n) => {
        if (ids.includes(n.id) && Assignment.canReadNotice(n, user)) {
          n.readByIds ||= [];
          n.readBy ||= [];
          if (!n.readByIds.includes(user.id)) n.readByIds.push(user.id);
          if (!n.readBy.includes(user.name)) n.readBy.push(user.name);
        }
      });
      write(db);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && u.pathname === '/api/export.json') {
      if (!ps.exportData) return send(res, 403, { error: 'Export permission required' });
      const projects = db.projects.filter((p) => p.type !== 'commercial' || ps.viewCommercial),
        ids = new Set(projects.map((p) => p.id));
      const tasks = db.tasks.filter(
          (t) => ids.has(t.projectId) && canReadTask(t, ps, project(db, t.projectId), db, user),
        ),
        tids = new Set(tasks.map((t) => t.id));
      return send(
        res,
        200,
        {
          clients: ps.viewClients ? db.clients : [],
          checklistTemplates: db.checklistTemplates.filter(
            (t) => ps.manageChecklists || (t.active && t.roleIds.includes(user.profileId)),
          ),
          checklistRuns: db.checklistRuns.filter(
            (r) => r.userId === user.id || ps.reviewChecklists,
          ),
          projects: projects.map((p) => safeProject(p, ps, db, user)),
          tasks: tasks.map((t) => safeTask(t, ps, project(db, t.projectId))),
          comments: db.comments.filter((c) => tids.has(c.taskId)),
          escalations: ps.viewReports ? db.escalations.filter((e) => tids.has(e.taskId)) : [],
          leave: ps.manageLeave ? db.leave : [],
          audit: ps.viewAudit
            ? db.audit
                .filter((a) => workflowAuditVisible(db, a, user, ps))
                .map((a) => safeAudit(a, ps, db, user))
            : [],
          workflows: projects
            .filter((p) => canReadTask({}, ps, p, db, user))
            .map((p) => ({ projectId: p.id, workflow: WF.view(db, p, user, ps) })),
          attachments: (db.objectAttachments || [])
            .filter((f) =>
              projects.some(
                (p) =>
                  p.id === f.projectId &&
                  canReadTask({}, ps, p, db, user) &&
                  WF.canRead(db, p, user, ps, f.nodeId) &&
                  (!require('./financial-access').financialFile(
                    f,
                    db.projectWorkflows[p.id]?.nodes.find((n) => n.id === f.nodeId),
                    db.projectWorkflows[p.id]?.nodes,
                  ) ||
                    ps.viewCommercialFields),
              ),
            )
            .map(Files.exportFile),
          users: db.users.map(({ id, name, position, capacity, active }) => ({
            id,
            name,
            position,
            capacity,
            active,
          })),
        },
        'application/json',
        { 'Content-Disposition': 'attachment; filename="ets-ipm-data.json"' },
      );
    }
    if (req.method === 'GET' && u.pathname === '/api/export.csv') {
      if (!ps.exportData) return send(res, 403, { error: 'Export permission required' });
      const pmap = Object.fromEntries(db.projects.map((p) => [p.id, p])),
        head = [
          'WBS',
          'Project',
          'Client',
          'Type',
          'Stage',
          'Task',
          'Assignee',
          'Status',
          'MH Estimate',
          'MH Actual',
          'Flag',
        ],
        lines = [head.map(csv).join(',')];
      for (const t of db.tasks) {
        const p = pmap[t.projectId];
        if (p?.type === 'commercial' && !ps.viewCommercial) continue;
        if (!canReadTask(t, ps, p, db, user)) continue;
        const st = safeTask(t, ps, p),
          sp = safeProject(p, ps, db, user);
        lines.push(
          [
            t.wbs,
            sp?.title,
            sp?.client,
            sp?.type,
            sp?.stage,
            t.title,
            t.assignee,
            t.status,
            st.mhEstimate ?? '',
            st.mhActual ?? '',
            t.flag,
          ]
            .map(csv)
            .join(','),
        );
      }
      return send(res, 200, lines.join('\n'), 'text/csv', {
        'Content-Disposition': 'attachment; filename="ETS_Work_Tracker_export.csv"',
      });
    }
    if (req.method === 'GET' && u.pathname.startsWith('/api/reports/')) {
      if (!ps.viewReports || !ps.exportData)
        return send(res, 403, { error: 'View Reports and Export Data permissions required' });
      let lines;
      if (u.pathname.endsWith('mh.csv'))
        lines = [
          ['WBS', 'Task', 'Estimate', 'Actual', 'Variance'].map(csv).join(','),
          ...db.tasks
            .filter(
              (t) =>
                Number(t.level || 3) >= 3 && canReadTask(t, ps, project(db, t.projectId), db, user),
            )
            .map((t) =>
              [
                t.wbs,
                t.title,
                t.mhEstimate,
                t.mhActual,
                Number(t.mhActual || 0) - Number(t.mhEstimate || 0),
              ]
                .map(csv)
                .join(','),
            ),
        ];
      else if (u.pathname.endsWith('escalations.csv'))
        lines = [
          ['Timestamp', 'Task', 'Type', 'User', 'Reason'].map(csv).join(','),
          ...db.escalations
            .filter((e) =>
              canReadTask(
                db.tasks.find((t) => t.id === e.taskId),
                ps,
                project(db, e.projectId),
                db,
                user,
              ),
            )
            .map((e) => {
              const t = db.tasks.find((x) => x.id === e.taskId);
              return [e.ts, t?.wbs || e.taskId, e.type, e.user, e.reason].map(csv).join(',');
            }),
        ];
      else {
        const counts = {};
        db.tasks
          .filter(
            (t) =>
              Number(t.level || 3) >= 3 && canReadTask(t, ps, project(db, t.projectId), db, user),
          )
          .forEach((t) => (counts[t.status] = (counts[t.status] || 0) + 1));
        lines = ['Status,Count', ...Object.entries(counts).map(([s, c]) => `${csv(s)},${c}`)];
      }
      return send(res, 200, lines.join('\n'), 'text/csv');
    }
    if (req.method === 'POST' && u.pathname === '/api/demo/clear-records') {
      if (process.env.NODE_ENV === 'production' || store)
        return send(res, 410, { error: 'Demo maintenance is disabled for database deployments' });
      if (!isSystemAdmin(user))
        return send(res, 403, { error: 'System Administrator access required' });
      fs.copyFileSync(DB, DB + '.backup-' + Date.now());
      require('./demo-maintenance').clearProjects(db);
      audit(db, user, 'Cleared project register and linked work records', {
        entityType: 'maintenance',
      });
      write(db);
      return send(res, 200, { ok: true, cleared: true });
    }
    if (req.method === 'POST' && u.pathname === '/api/reset') {
      return send(res, 410, {
        error:
          'Seed reset is disabled. Use the local demo setup command to clear project records without replacing accounts.',
      });
    }

    if (u.pathname.startsWith('/api/'))
      return send(res, 404, {
        error: 'API route not found. Contact your application administrator if this persists.',
      });
    const publicRoot = path.join(
      ROOT,
      process.env.NODE_ENV === 'production' ? 'react/dist' : 'public',
    );
    const requested = path.resolve(publicRoot, '.' + decodeURIComponent(u.pathname));
    if (!requested.startsWith(publicRoot + path.sep) && requested !== publicRoot)
      return send(res, 403, 'Forbidden', 'text/plain');
    const file =
      fs.existsSync(requested) && fs.statSync(requested).isFile()
        ? requested
        : path.join(publicRoot, 'index.html');
    if (fs.existsSync(file)) {
      res.writeHead(200, {
        'Content-Type': mime(file),
        'Cache-Control': file.endsWith('index.html') ? 'no-store' : 'public, max-age=3600',
      });
      return fs.createReadStream(file).pipe(res);
    }
    return send(res, 404, 'Not found', 'text/plain');
  } catch (e) {
    console.error(
      JSON.stringify({ event: 'request_error', requestId: req.requestId, code: e.code || e.name }),
    );
    return send(res, e.statusCode || (e instanceof SyntaxError ? 400 : 500), {
      error: e.statusCode
        ? e.message
        : e instanceof SyntaxError
          ? 'Invalid JSON request body'
          : process.env.NODE_ENV === 'production'
            ? 'Unable to complete request. Contact your administrator.'
            : e.message || 'Server error',
    });
  } finally {
    release?.();
  }
}

let ready = false;
const server = http.createServer(async (req, res) => {
  req.requestId = crypto.randomUUID();
  const started = Date.now();
  res.setHeader('X-Request-ID', req.requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
  }
  res.on('finish', () => {
    if (process.env.NODE_ENV === 'production')
      console.log(
        JSON.stringify({
          event: 'http',
          requestId: req.requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Date.now() - started,
        }),
      );
  });
  const pathname = new URL(req.url, 'http://localhost').pathname;
  securityEvents.initialise(req, SecurityEvents.describe(req.method, pathname));
  if (pathname === '/health/live') return send(res, 200, { status: 'ok' });
  if (pathname === '/health/ready') {
    try {
      if (!ready || !securityEvents.status()) throw Error();
      if (store) await store.check();
      if (process.env.ETS_FILE_DIR)
        fs.accessSync(process.env.ETS_FILE_DIR, fs.constants.R_OK | fs.constants.W_OK);
      return send(res, 200, { status: 'ready' });
    } catch {
      return send(res, 503, { status: 'unavailable' });
    }
  }
  if (pathname === '/api/auth/config')
    return send(res, 200, {
      mode: process.env.AUTH_MODE === 'proxy' ? 'proxy' : 'local',
      signIn: '/oauth2/start?rd=%2F',
      signOut: '/oauth2/sign_out?rd=%2F',
    });
  const flush = () => {
    const response = res._pendingResponse;
    if (!response) throw Error('Missing response');
    res._bufferResponse = false;
    res.writeHead(response.code, response.headers);
    res.end(response.out);
  };
  const run = async () => {
    await handle(req, res);
    await securityEvents.complete(req, res);
  };
  try {
    if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method))
      await body(req);
    if (store && pathname.startsWith('/api/')) {
      res._bufferResponse = true;
      await store.run(res, run);
      flush();
    } else if (req.securityEvent) {
      res._bufferResponse = true;
      await run();
      flush();
    } else await handle(req, res);
  } catch (e) {
    console.error(
      JSON.stringify({
        event: 'transaction_error',
        requestId: req.requestId,
        code: e.code || e.name,
      }),
    );
    if (!res.headersSent) {
      res._bufferResponse = !!req.securityEvent;
      send(res, e.statusCode || (e instanceof SyntaxError ? 400 : e.code === '23505' ? 409 : 503), {
        error: e.statusCode
          ? e.message
          : e instanceof SyntaxError
            ? 'Invalid JSON request body'
            : e.code === '23505'
              ? 'Record conflicts with an existing unique value'
              : 'Service unavailable. Retry later or contact your administrator.',
      });
      if (req.securityEvent) {
        // PostgreSQL may reject the commit after the handler selected a success.
        // Report the original identity, never changes from a rolled-back account.
        if (store) {
          if (req.securityEvent.previousAccount)
            req.securityEvent.account = req.securityEvent.previousAccount;
          else if (req.securityEvent.type === 'account_created') req.securityEvent.account = null;
          delete req.securityEvent.changedFields;
        }
        req.securityEvent.finished = false;
        req.securityEvent.reason =
          e.statusCode === 503 ? 'logging_unavailable' : 'operation_failed';
        await securityEvents.complete(req, res);
        flush();
      }
    }
  }
});
server.requestTimeout = 30000;
server.headersTimeout = 15000;
server.keepAliveTimeout = 5000;
async function start() {
  if (store) await store.check();
  await securityEvents.started();
  ready = true;
  server.listen(
    PORT,
    process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
    () => {
      const port = server.address().port;
      if (testInstance && process.send) {
        process.once('disconnect', () => process.emit('SIGTERM'));
        process.send({ port });
      } else console.log(`ETS IPM running on port ${port}`);
    },
  );
}
start().catch((e) => {
  console.error('Startup failed: ' + e.message);
  process.exit(1);
});
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    ready = false;
    server.close(async () => {
      if (store) await store.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15000).unref();
  });
