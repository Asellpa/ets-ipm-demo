// Run from the stopped checkout with node safe-update.cjs <demo|test> <approved SHA>.
// This file can also be exported from a pinned Git revision and piped to node -.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { execFileSync } = require('node:child_process');

function check(ok, message) {
  if (!ok) throw Object.assign(Error(message), { safe: true });
}
function git(...args) {
  try {
    return execFileSync('git', ['--no-replace-objects', ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).replace(/[\r\n]+$/, '');
  } catch {
    check(
      false,
      'Git ' + args[0] + ' failed. Check repository access and the approved fast-forward revision.',
    );
  }
}
function clean(branch, expected) {
  check(
    git('branch', '--show-current') === branch && git('rev-parse', 'HEAD') === expected,
    'Wrong branch or changed checkout. Use the existing ' + branch + ' checkout.',
  );
  check(
    !git('status', '--porcelain', '--untracked-files=no'),
    'Tracked changes detected. Preserve local work before updating.',
  );
}
async function stopped(ports) {
  for (const port of ports) {
    check(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid app port.');
    for (const host of ['127.0.0.1', '::1']) {
      const free = await new Promise((resolve) => {
        const socket = net.connect({ port, host });
        function finish(ok) {
          socket.destroy();
          resolve(ok);
        }
        socket.setTimeout(1000);
        socket.once('connect', () => finish(false));
        socket.once('timeout', () => finish(false));
        socket.once('error', (e) =>
          finish(['ECONNREFUSED', 'EAFNOSUPPORT', 'EADDRNOTAVAIL', 'ENETUNREACH'].includes(e.code)),
        );
      });
      check(free, 'Stop the app on port ' + port + ' before updating.');
    }
  }
}

function protectDirectory(dir) {
  fs.mkdirSync(dir, { mode: 0o700 });
  if (process.platform !== 'win32') return;
  const system = path.join(process.env.SystemRoot, 'System32');
  const who = execFileSync(path.join(system, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const sid = who.match(/S-1-5-\d+(?:-\d+)+/)?.[0];
  check(sid, 'Cannot determine Windows backup owner.');
  execFileSync(
    path.join(system, 'icacls.exe'),
    [dir, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F', '*S-1-5-18:(OI)(CI)F'],
    { stdio: 'ignore' },
  );
}
function envFiles() {
  const files = [];
  for (const folder of ['.', 'react']) {
    check(fs.lstatSync(folder).isDirectory(), 'Expected a regular application directory.');
    for (const name of fs.readdirSync(folder)) {
      if (!/^\.env/i.test(name)) continue;
      const file = path.join(folder, name);
      check(fs.lstatSync(file).isFile(), 'Linked or invalid environment file.');
      files.push(file);
    }
  }
  return files.sort();
}
function snapshotEnvironment(dir, details) {
  protectDirectory(dir);
  fs.mkdirSync(path.join(dir, 'react'), { mode: 0o700 });
  const files = envFiles();
  const write = (name, content) =>
    fs.writeFileSync(path.join(dir, name), content, { mode: 0o600, flag: 'wx', flush: true });
  for (const name of files) write(name, fs.readFileSync(name));
  const settings = {};
  if (details.mode === 'demo') {
    for (const key of [
      'HOST',
      'PORT',
      'APP_ORIGINS',
      'SESSION_COOKIE_SECURE',
      'AUTH_MODE',
      'ETS_DATA_DIR',
      'ETS_FILE_DIR',
    ])
      settings[key] = process.env[key] ?? null;
  }
  const summary = JSON.stringify({ ...details, node: process.version, settings, files }, null, 2);
  write('environment.json', summary);
  return () => {
    check(
      isDeepStrictEqual(files, envFiles()) &&
        summary === fs.readFileSync(path.join(dir, 'environment.json'), 'utf8') &&
        files.every((name) => fs.readFileSync(name).equals(fs.readFileSync(path.join(dir, name)))),
      'Environment snapshot or settings changed. Keep the app stopped.',
    );
  };
}

function verifyDatabase(file, test, checkCatalog = true) {
  check(
    fs.lstatSync(path.dirname(file)).isDirectory() && fs.lstatSync(file).isFile(),
    'Expected a regular database in a dedicated directory.',
  );
  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(
    (test ? db.testInstance === true : db.testInstance === undefined) &&
      db.users?.some(
        (u) =>
          u.active !== false &&
          (test ? u.id === 'test-admin' : u.profileId === 'prof-admin') &&
          u.passwordSalt &&
          /^[0-9a-f]{128}$/i.test(u.passwordHash),
      ),
    'Unexpected environment or missing configured administrator. Check the local database selection.',
  );
  if (!checkCatalog) return;
  // A legacy catalogue could be replaced by the existing first-sign-in upgrade.
  // A fast-forward may also have replaced one of the runtime's local dependencies.
  const runtime = require.resolve(path.resolve('workflow-runtime.js'));
  const workflows = require(runtime);
  check(
    db.workflowConfig &&
      isDeepStrictEqual(db.workflowConfig, workflows.upgradeConfig(db.workflowConfig)),
    'The existing workflow catalogue needs a separate review before starting this release.',
  );
  for (const name of Object.keys(require.cache)) {
    if (path.dirname(name) === process.cwd()) delete require.cache[name];
  }
}
async function verifySources(roots, files) {
  const expected = new Map(files.map((f) => [f.name, f]));
  async function walk(dir, label) {
    check(fs.lstatSync(dir).isDirectory(), 'Unexpected storage link.');
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name),
        key = label + '/' + name,
        stat = fs.lstatSync(file);
      if (stat.isDirectory()) {
        await walk(file, key);
        continue;
      }
      check(stat.isFile() && expected.get(key)?.size === stat.size, 'Storage inventory changed.');
      const hash = crypto.createHash('sha256');
      for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
      check(
        hash.digest('hex') === expected.get(key).sha256,
        'Source data changed. Keep the app stopped.',
      );
      expected.delete(key);
    }
  }
  for (const [key, dir] of Object.entries(roots)) if (fs.existsSync(dir)) await walk(dir, key);
  check(!expected.size, 'Missing source data. Keep the app stopped.');
}

async function safeUpdate(mode, pin, ports) {
  const test = mode === 'test',
    branch = test ? 'staging' : 'react-migration';
  check(
    (test || mode === 'demo') && /^[a-f0-9]{40}$/.test(pin),
    'Specify demo or test and a full approved Git commit.',
  );
  const env = process.env;
  check(
    !env.GIT_DIR && !env.GIT_WORK_TREE && !env.GIT_INDEX_FILE,
    'Use a terminal without Git directory, worktree or index overrides.',
  );
  // Git and Node can resolve Windows drive aliases differently. Ask Git for
  // the location within the checkout instead of comparing absolute paths.
  check(
    git('rev-parse', '--is-inside-work-tree') === 'true' &&
      git('rev-parse', '--show-prefix') === '',
    'Run from the target Git checkout root.',
  );
  check(
    !env.DATABASE_URL &&
      !env.DATABASE_URL_FILE &&
      env.NODE_ENV !== 'production' &&
      (!env.AUTH_MODE || env.AUTH_MODE === 'local'),
    'Only local JSON application checkouts are supported.',
  );
  const head = git('rev-parse', 'HEAD');
  clean(branch, head);
  ports ||= test ? [5275] : [...new Set([Number(env.PORT || 5174), 5174, 5175])];
  await stopped(ports);
  git('fetch', '--no-tags', 'origin', branch);
  check(git('cat-file', '-t', pin) === 'commit', 'Expected a commit.');
  git('merge-base', '--is-ancestor', head, pin);
  git('merge-base', '--is-ancestor', pin, 'FETCH_HEAD');

  const data = path.resolve(test ? '.ipm-test' : env.ETS_DATA_DIR || 'data');
  const files = path.resolve(test ? '.ipm-test/files' : env.ETS_FILE_DIR || 'private-files');
  const roots = { data, 'private-files': files };
  const protectedDirs = [data, files, 'data', 'private-files', '.ipm-test', 'deploy/secrets'].map(
    (dir) => path.resolve(dir).toLowerCase(),
  );
  const touchesStorage = (file) => {
    const full = path.resolve(file).toLowerCase();
    return (
      file.split('/').some((part) => /^\.env/i.test(part)) ||
      protectedDirs.some(
        (dir) => full === dir || full.startsWith(dir + path.sep) || dir.startsWith(full + path.sep),
      )
    );
  };
  const changes = git('diff', '--name-only', '--no-renames', '-z', head, pin)
    .split('\0')
    .filter(Boolean);
  check(
    !changes.some(touchesStorage),
    'The release touches protected storage or environment files.',
  );
  check(
    test || !env.ETS_FILE_DIR || path.isAbsolute(env.ETS_FILE_DIR),
    'Use an absolute ETS_FILE_DIR.',
  );
  verifyDatabase(path.join(data, 'db.json'), test, false);
  const { backup, verify } = require(path.resolve('scripts/backup-demo.cjs'));
  const receipt = await backup({
    dataDir: data,
    fileDir: test || env.ETS_FILE_DIR || fs.existsSync(files) ? files : undefined,
    port: ports[0],
    destination: path.resolve(test ? '../ets-ipm-test-backups' : '../ets-ipm-backups'),
  });
  const dir = receipt.backupDirectory;
  check(
    receipt.verified && receipt.backendVersion === head && receipt.securityHistoryPresent,
    'Snapshot lacks verified security history or the correct revision.',
  );
  const verifyEnv = snapshotEnvironment(dir + '-environment', {
    mode,
    branch,
    from: head,
    to: pin,
    createdAt: receipt.createdAt,
  });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  async function guard(commit) {
    verifyEnv();
    await verifySources(roots, manifest.files);
    verifyDatabase(path.join(data, 'db.json'), test);
    await stopped(ports);
    clean(branch, commit);
  }
  await guard(head);
  console.log('Verified private snapshot: ' + dir);
  console.log('Verified environment snapshot: ' + dir + '-environment');
  git('merge', '--ff-only', '--no-overwrite-ignore', pin);
  verify(dir);
  await guard(pin);
  console.log(
    'Verified ' + branch + ' at ' + pin + '. Data, files and local settings match the snapshots.',
  );
}
if (require.main === module || __filename === '[stdin]') {
  const args = process.argv.slice(2);
  safeUpdate(args.length === 2 ? args[0] : '', args[1]).catch((error) => {
    console.error(
      'Update stopped. Keep the app stopped. ' +
        (error.safe ? error.message : 'Check local access, snapshot and storage settings.'),
    );
    process.exitCode = 1;
  });
}
module.exports = { safeUpdate };
