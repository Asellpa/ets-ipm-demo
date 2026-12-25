// Local JSON snapshots only. Source records and existing backups are never changed.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  net = require('node:net'),
  { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const fail = (message) => {
  throw Object.assign(Error(message), { safe: true });
};
const inside = (parent, child) => {
  const r = path.relative(parent, child);
  return !r || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r));
};
function regular(p) {
  const s = fs.lstatSync(p);
  if (s.isSymbolicLink() || !s.isFile())
    fail('A source or backup entry is not a regular file. No source records changed.');
  return s;
}
function noLinks(p) {
  for (let cursor = path.resolve(p); ; cursor = path.dirname(cursor)) {
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink())
      fail('Symbolic links and junctions are not supported for backups.');
    if (path.dirname(cursor) === cursor) break;
  }
}
function inventory(root) {
  noLinks(root);
  const result = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) fail('Symbolic links and junctions are not supported for backups.');
      if (e.isDirectory()) walk(p);
      else {
        const s = regular(p);
        result.push({ name: path.relative(root, p).split(path.sep).join('/'), size: s.size });
      }
    }
  }
  walk(root);
  return result.sort((a, b) => a.name.localeCompare(b.name));
}
function digest(p) {
  regular(p);
  const fd = fs.openSync(p, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)),
    hash = crypto.createHash('sha256'),
    buf = Buffer.alloc(64 * 1024);
  try {
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null))) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}
function privateDirectory(p) {
  fs.mkdirSync(p, { mode: 0o700 });
  if (process.platform === 'win32') {
    const who = spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' }),
      sid = who.stdout?.match(/S-1-5-\d+(?:-\d+)+/)?.[0];
    if (who.status !== 0 || !sid)
      fail('Could not determine the backup owner. No private records were copied.');
    const acl = spawnSync(
      'icacls.exe',
      [p, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F', '*S-1-5-18:(OI)(CI)F'],
      { stdio: 'ignore' },
    );
    if (acl.status !== 0)
      fail('Could not protect the new backup folder. No private records were copied.');
  }
}
async function listening(port) {
  for (const host of ['127.0.0.1', '::1']) {
    const busy = await new Promise((resolve) => {
      const s = net.connect({ host, port });
      let settled = false;
      const finish = (v) => {
        if (settled) return;
        settled = true;
        s.destroy();
        resolve(v);
      };
      s.setTimeout(1000);
      s.once('connect', () => finish(true));
      s.once('timeout', () => finish(true));
      s.once('error', (e) =>
        finish(!['ECONNREFUSED', 'EAFNOSUPPORT', 'ENETUNREACH', 'EADDRNOTAVAIL'].includes(e.code)),
      );
    });
    if (busy) return true;
  }
  return false;
}
function snapshotState(dir) {
  let db;
  try {
    db = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'db.json'), 'utf8'));
  } catch {
    fail(
      'Copied database is not valid JSON. Preserve the snapshot for investigation; it is not verified.',
    );
  }
  if (!db || ['users', 'projects', 'tasks'].some((k) => !Array.isArray(db[k])))
    fail('Copied database does not contain the expected application collections.');
  let attachments = 0;
  for (const file of [
    ...(db.objectAttachments || []),
    ...(db.feedback || []).map((f) => f.screenshot).filter(Boolean),
  ]) {
    let bytes;
    if (file.storageKey) {
      if (!/^[a-f0-9]{64}$/.test(file.storageKey))
        fail('An attachment storage reference is invalid.');
      const p = path.join(dir, 'private-files', file.storageKey.slice(0, 2), file.storageKey);
      regular(p);
      bytes = fs.readFileSync(p);
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== file.storageKey)
        fail('A private attachment is missing or damaged.');
    } else if (typeof file.data === 'string') {
      bytes = Buffer.from(file.data, 'base64');
      if (bytes.toString('base64') !== file.data) fail('An inline attachment is not valid base64.');
    } else fail('An attachment has no recoverable content.');
    if (
      (file.size !== undefined && bytes.length !== file.size) ||
      (file.sha256 && crypto.createHash('sha256').update(bytes).digest('hex') !== file.sha256)
    )
      fail('An attachment checksum or size did not match.');
    attachments++;
  }
  const counts = Object.fromEntries(
    ['users', 'profiles', 'clients', 'projects', 'tasks', 'audit', 'feedback', 'checklistRuns'].map(
      (k) => [k, Array.isArray(db[k]) ? db[k].length : 0],
    ),
  );
  return {
    recordCounts: counts,
    verifiedAttachments: attachments,
    securityHistoryPresent: fs.existsSync(path.join(dir, 'data', 'security-events.jsonl')),
  };
}
function verify(dir) {
  dir = path.resolve(dir);
  noLinks(dir);
  regular(path.join(dir, 'manifest.json'));
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  } catch {
    fail('Backup manifest could not be read.');
  }
  if (manifest.format !== 1 || !Array.isArray(manifest.files) || !manifest.files.length)
    fail('Unsupported or empty backup manifest.');
  const seen = new Set();
  for (const f of manifest.files) {
    if (
      typeof f.name !== 'string' ||
      !/^(?:data|private-files)\//.test(f.name) ||
      f.name.includes('\\') ||
      f.name.split('/').some((s) => !s || s === '.' || s === '..') ||
      seen.has(f.name) ||
      !Number.isSafeInteger(f.size) ||
      f.size < 0 ||
      !/^[a-f0-9]{64}$/.test(f.sha256)
    )
      fail('Unsafe or invalid backup manifest entry.');
    seen.add(f.name);
    const p = path.join(dir, ...f.name.split('/'));
    noLinks(p);
    if (regular(p).size !== f.size || digest(p) !== f.sha256)
      fail(
        'Backup checksum verification failed. Preserve this copy and use another verified snapshot.',
      );
  }
  const actual = inventory(dir)
    .map((f) => f.name)
    .filter((n) => n !== 'manifest.json');
  if (actual.length !== seen.size || actual.some((n) => !seen.has(n)))
    fail('Backup file inventory does not match its manifest.');
  const state = snapshotState(dir);
  if (JSON.stringify(state) !== JSON.stringify(manifest.state))
    fail('Backup record summary changed.');
  return {
    verified: true,
    backupDirectory: dir,
    createdAt: manifest.createdAt,
    backendVersion: manifest.backendVersion,
    files: seen.size,
    totalBytes: manifest.files.reduce((n, f) => n + f.size, 0),
    ...state,
    note: 'Local snapshot integrity checked. Keep a protected off-device copy; this is not an EDR or full production restore test.',
  };
}
async function backup({
  dataDir = process.env.ETS_DATA_DIR || path.join(ROOT, 'data'),
  destination = path.resolve(ROOT, '../ets-ipm-backups'),
  fileDir = process.env.ETS_FILE_DIR,
  port = Number(process.env.PORT || 5174),
} = {}) {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_FILE
  )
    fail('Use the PostgreSQL recovery runbook for database/production deployments.');
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    fail('Set PORT to the actual backend port.');
  if (await listening(port))
    fail(
      'Stop the backend with Ctrl+C before taking the backup. Keep it stopped until verification finishes.',
    );
  dataDir = path.resolve(dataDir);
  regular(path.join(dataDir, 'db.json'));
  if (!fileDir && fs.existsSync(path.join(ROOT, 'private-files')))
    fileDir = path.join(ROOT, 'private-files');
  if (fileDir && !path.isAbsolute(fileDir)) fail('ETS_FILE_DIR must be an absolute path.');
  const sources = [
    { label: 'data', dir: dataDir },
    ...(fileDir ? [{ label: 'private-files', dir: fileDir }] : []),
  ];
  destination = path.resolve(destination);
  noLinks(destination);
  if (inside(ROOT, destination) || sources.some((s) => inside(s.dir, destination)))
    fail('Choose a backup directory outside the application and its source folders.');
  const plans = sources.map((s) => ({ ...s, items: inventory(s.dir) }));
  fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
  noLinks(destination);
  const required = plans.flatMap((s) => s.items).reduce((n, f) => n + f.size, 0),
    space = fs.statfsSync(destination);
  if (space.bavail * space.bsize < required + 25 * 1024 * 1024)
    fail(
      'Insufficient free space for a complete backup plus a 25 MiB margin. Choose another drive.',
    );
  const dir = path.join(
    destination,
    'ipm-' + new Date().toISOString().replace(/[-:.]/g, '') + '-' + crypto.randomUUID().slice(0, 8),
  );
  privateDirectory(dir);
  const files = [];
  try {
    for (const plan of plans) {
      fs.mkdirSync(path.join(dir, plan.label), { mode: 0o700 });
      for (const item of plan.items) {
        const source = path.join(plan.dir, ...item.name.split('/')),
          target = path.join(dir, plan.label, ...item.name.split('/'));
        noLinks(source);
        fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
        const before = digest(source);
        fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
        if (process.platform !== 'win32') fs.chmodSync(target, 0o600);
        const fd = fs.openSync(target, 'r+');
        try {
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        if (digest(target) !== before || digest(source) !== before)
          fail(
            'Source files changed during backup. This snapshot is incomplete. Keep the backend stopped and try again.',
          );
        files.push({
          name: plan.label + '/' + item.name,
          size: regular(target).size,
          sha256: before,
        });
      }
    }
    for (const plan of plans)
      if (JSON.stringify(inventory(plan.dir)) !== JSON.stringify(plan.items))
        fail('Source file inventory changed during backup.');
    for (const f of files) {
      const plan = plans.find((s) => f.name.startsWith(s.label + '/'));
      if (
        digest(path.join(plan.dir, ...f.name.slice(plan.label.length + 1).split('/'))) !== f.sha256
      )
        fail('Source files changed before verification finished.');
    }
    if (await listening(port))
      fail('The backend restarted during backup. This snapshot is incomplete.');
    const git = spawnSync('git', ['rev-parse', 'HEAD'], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
      version =
        git.status === 0 && /^[a-f0-9]{40}\s*$/.test(git.stdout)
          ? git.stdout.trim()
          : 'unversioned';
    const manifest = {
      format: 1,
      createdAt: new Date().toISOString(),
      backendVersion: version,
      files,
      state: snapshotState(dir),
    };
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    return verify(dir);
  } catch (e) {
    fs.writeFileSync(
      path.join(dir, 'INCOMPLETE.txt'),
      'Incomplete snapshot. No source records were changed. Do not restore without investigation.\n',
      { mode: 0o600, flag: 'wx' },
    );
    throw e;
  }
}
async function main(args = process.argv.slice(2)) {
  if (args.length === 2 && args[0] === '--verify') return verify(args[1]);
  if (args.length && !(args.length === 2 && args[0] === '--backup-dir'))
    fail('Usage: npm run demo:backup [-- --backup-dir PATH | --verify SNAPSHOT_DIRECTORY]');
  return backup(args.length ? { destination: args[1] } : {});
}
if (require.main === module)
  main()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((e) => {
      console.error(
        e.safe
          ? e.message
          : 'Backup/verification failed. No source records changed. Check paths, permissions and disk space locally.',
      );
      process.exitCode = 1;
    });
module.exports = { backup, verify, snapshotState };
