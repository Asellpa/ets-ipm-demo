const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { defaultConfig } = require('../workflow-runtime');
const script = path.resolve(__dirname, '../scripts/safe-update.cjs');

async function fixture(t, mode = 'demo') {
  const test = mode === 'test',
    branch = test ? 'staging' : 'react-migration';
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ipm-safe-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, 'remote'),
    app = path.join(root, 'app');
  const git = (cwd, ...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  fs.mkdirSync(remote);
  git(remote, 'init', '-b', branch);
  git(remote, 'config', 'user.email', 'synthetic@example.invalid');
  git(remote, 'config', 'user.name', 'Synthetic');
  git(remote, 'config', 'core.autocrlf', 'false');
  fs.mkdirSync(path.join(remote, 'scripts'));
  fs.mkdirSync(path.join(remote, 'react'));
  for (const src of [
    'scripts/backup-demo.cjs',
    'workflow-runtime.js',
    'workflow-fields.js',
    'commercial-tracker-template.js',
    'financial-access.js',
    'resource-policy.js',
    'field-access.js',
  ])
    fs.copyFileSync(path.resolve(__dirname, '..', src), path.join(remote, src));
  function commit(file) {
    fs.writeFileSync(path.join(remote, file), crypto.randomUUID());
    git(remote, 'add', '.');
    git(remote, 'commit', '-m', 'synthetic');
    return git(remote, 'rev-parse', 'HEAD');
  }
  const old = commit('react/code');
  git(root, 'clone', '--local', remote, app);
  const pin = commit('react/code');
  const data = path.join(app, test ? '.ipm-test' : 'custom-data');
  const files = test ? path.join(data, 'files') : path.join(app, 'custom-files');
  fs.mkdirSync(data);
  fs.mkdirSync(files);
  const secret = crypto.randomUUID();
  const config = defaultConfig();
  config.workflows[0].name = 'Preserved custom template';
  const db = JSON.stringify({
    ...(test ? { testInstance: true } : {}),
    users: [
      {
        id: test ? 'test-admin' : 'synthetic',
        profileId: test ? 'prof-app-admin' : 'prof-admin',
        active: true,
        passwordSalt: crypto.randomUUID(),
        passwordHash: crypto.randomBytes(64).toString('hex'),
      },
    ],
    projects: [{ id: 'p1' }],
    tasks: [],
    workflowConfig: config,
  });
  const database = path.join(data, 'db.json'),
    history = path.join(data, 'security-events.jsonl');
  fs.writeFileSync(database, db);
  fs.writeFileSync(history, secret);
  fs.writeFileSync(path.join(files, 'blob'), secret);
  fs.writeFileSync(path.join(app, '.env'), secret);
  fs.writeFileSync(path.join(app, 'react', '.env.local'), secret);
  const s = net.createServer();
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  const update = (target = pin, selected = mode, p = port) => {
    const code =
      'require(process.argv[1]).safeUpdate(process.argv[2],process.argv[3],[Number(process.argv[4])]).catch(e=>{console.error(e.safe?e.message:"Unexpected failure");process.exitCode=1})';
    const result = spawnSync(process.execPath, ['-e', code, script, selected, target, String(p)], {
      cwd: app,
      encoding: 'utf8',
      env: {
        ...process.env,
        ETS_DATA_DIR: test ? path.join(app, 'unrelated') : data,
        ETS_FILE_DIR: test ? path.join(app, 'unrelated') : files,
        NODE_ENV: 'test',
        DATABASE_URL: '',
        DATABASE_URL_FILE: '',
        AUTH_MODE: 'local',
      },
    });
    assert.ok(!(result.stdout + result.stderr).includes(secret));
    return result;
  };
  return {
    old,
    pin,
    app,
    files,
    remote,
    database,
    db,
    secret,
    history,
    commit,
    update,
    head: () => git(app, 'rev-parse', 'HEAD'),
  };
}

for (const mode of ['demo', 'test']) {
  test(
    mode +
      ' verifies private snapshots and advances to exactly the pin, preserving all stored values',
    async (t) => {
      const f = await fixture(t, mode);
      f.commit('react/code');
      const result = f.update();
      assert.equal(result.status, 0, result.stderr);
      assert.equal(f.head(), f.pin);
      const dir = result.stdout.match(/Verified private snapshot: (.+)/)[1];
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'))).backendVersion,
        f.old,
      );
      for (const file of [f.database, path.join(dir, 'data/db.json')])
        assert.ok(fs.readFileSync(file, 'utf8') === f.db);
      for (const file of [
        f.history,
        path.join(f.files, 'blob'),
        path.join(dir, 'private-files/blob'),
        path.join(dir, 'data/security-events.jsonl'),
        path.join(dir + '-environment', '.env'),
        path.join(dir + '-environment', 'react', '.env.local'),
      ])
        assert.ok(fs.readFileSync(file, 'utf8') === f.secret);
      if (process.platform !== 'win32')
        assert.equal(fs.statSync(dir + '-environment').mode & 0o077, 0);
    },
  );
}

test('refuses unexpected branch, running app, missing history, wrong environment, legacy workflow or tracked edits', async (t) => {
  const f = await fixture(t);
  const server = net.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    assert.match(f.update(f.pin, 'demo', server.address().port).stderr, /Stop the app/);
  } finally {
    server.close();
  }
  assert.match(f.update(f.pin, 'test').stderr, /branch/);
  fs.renameSync(f.history, f.history + '.old');
  assert.match(f.update().stderr, /security history/);
  fs.renameSync(f.history + '.old', f.history);
  const db = JSON.parse(f.db);
  fs.writeFileSync(f.database, JSON.stringify({ ...db, testInstance: true }));
  assert.match(f.update().stderr, /environment/);
  delete db.workflowConfig.templateCatalog;
  fs.writeFileSync(f.database, JSON.stringify(db));
  assert.match(f.update().stderr, /workflow catalogue/);
  fs.writeFileSync(path.join(f.app, 'react/code'), 'uncommitted');
  assert.match(f.update().stderr, /Tracked changes/);
  assert.equal(f.head(), f.old);
});

test('rejects changes under custom storage, default storage or environment paths', async (t) => {
  const f = await fixture(t);
  for (const file of [
    'data/db.json',
    'private-files/file',
    '.ipm-test/files',
    'custom-files/file',
    'custom-data/db.json',
    'react/.env.local',
  ]) {
    fs.mkdirSync(path.dirname(path.join(f.remote, file)), { recursive: true });
    assert.match(f.update(f.commit(file)).stderr, /protected storage/);
    fs.unlinkSync(path.join(f.remote, file));
    execFileSync('git', ['add', '-u'], { cwd: f.remote });
  }
  assert.equal(f.head(), f.old);
  assert.ok(fs.readFileSync(f.database, 'utf8') === f.db);
});

test('stdin invocation checks the branch and refuses to update from a local-only commit', async (t) => {
  const f = await fixture(t);
  const input = fs.readFileSync(script, 'ascii');
  const nested = spawnSync(process.execPath, ['-', 'demo', f.pin], {
    input,
    encoding: 'utf8',
    cwd: path.join(f.app, 'react'),
  });
  assert.equal(nested.status, 1);
  assert.match(nested.stderr, /checkout root/);
  assert.equal(f.head(), f.old);
  const result = spawnSync(process.execPath, ['-', 'test', f.pin], {
    input,
    encoding: 'utf8',
    cwd: f.app,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: '',
      DATABASE_URL_FILE: '',
      AUTH_MODE: 'local',
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /branch/);
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Synthetic',
      '-c',
      'user.email=synthetic@example.invalid',
      'commit',
      '--allow-empty',
      '-m',
      'local only',
    ],
    { cwd: f.app, stdio: 'ignore' },
  );
  assert.match(f.update(f.head()).stderr, /merge-base/);
  assert.match(f.update(f.pin).stderr, /merge-base/);
});

test('post-update verification detects unexpected writes and leaves the verified snapshot intact', async (t) => {
  const f = await fixture(t);
  const hook = path.join(f.app, '.git', 'hooks', 'post-merge');
  fs.writeFileSync(hook, '#!/bin/sh\nprintf changed >> custom-files/blob\n', { mode: 0o700 });
  const result = f.update();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /inventory changed/);
  const dir = result.stdout.match(/Verified private snapshot: (.+)/)[1];
  assert.ok(fs.readFileSync(path.join(dir, 'private-files', 'blob'), 'utf8') === f.secret);
  assert.equal(f.head(), f.pin);
});
