const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { prepareTestData, testEndpoint, testEnvironment } = require('../scripts/staging-data.cjs');
const { stopBackend } = require('./backend-lifecycle.cjs');

function temporaryRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ipm-staging-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('TEST refuses existing unrelated or incomplete storage, and never reads demo data', async (t) => {
  const root = temporaryRoot(t);
  const data = path.join(root, '.ipm-test');
  fs.mkdirSync(data);
  const filename = path.join(data, 'db.json');
  const existing = '{"projects":[{"id":"untouched"}]}';
  fs.writeFileSync(filename, existing);
  const noPassword = () => assert.fail('Should not ask for a password');
  await assert.rejects(prepareTestData(root, noPassword), /Unrecognised/);
  assert.equal(fs.readFileSync(filename, 'utf8'), existing);
  fs.renameSync(filename, filename + '.old');
  await assert.rejects(prepareTestData(root, noPassword), /Incomplete/);
});

test('TEST uses synthetic identities, a private API and a different session cookie, and preserves projects across restarts', async (t) => {
  const root = temporaryRoot(t);
  const demo = path.join(root, 'data');
  fs.mkdirSync(demo);
  fs.writeFileSync(path.join(demo, 'db.json'), 'demo sentinel');
  const password = randomUUID();
  const paths = await prepareTestData(root, async () => password);
  const env = testEnvironment(paths, 'http://127.0.0.1:5275');
  for (const key of ['DATABASE_URL', 'DATABASE_URL_FILE', 'IDENTITY_PROXY_SECRET', 'TRUST_PROXY'])
    assert.equal(env[key], undefined);
  assert.equal(env.ETS_DATA_DIR, path.join(root, '.ipm-test'));
  assert.equal(env.ETS_FILE_DIR, path.join(root, '.ipm-test', 'files'));
  assert.equal(env.HOST, '127.0.0.1');
  assert.equal(env.PORT, '0');
  assert.equal(env.AUTH_MODE, 'local');
  assert.equal(testEnvironment(paths, 'https://private.invalid').SESSION_COOKIE_SECURE, 'true');

  let child, base;
  const start = async () => {
    child = fork(path.resolve(__dirname, '../server.js'), [], { env, execArgv: [] });
    const [{ port }] = await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(() => {
        throw Error('TEST API stopped before ready');
      }),
    ]);
    base = 'http://127.0.0.1:' + port + '/api';
  };
  const request = (route, cookie = '', body) =>
    fetch(base + route, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json', origin: env.APP_ORIGINS },
      body: JSON.stringify(body),
    });
  const login = async () => {
    const result = await request('/login', '', { user: 'tester', id: '9001', password });
    assert.equal(result.status, 200);
    const cookie = result.headers.get('set-cookie').split(';')[0];
    assert.ok(cookie.startsWith('ets_test_session='));
    return cookie;
  };
  try {
    await start();
    const cookie = await login();
    assert.equal(
      (await request('/bootstrap', cookie.replace('ets_test_session', 'ets_session'))).status,
      401,
    );
    const session = await (await request('/bootstrap', cookie)).json();
    assert.equal(session.profile, 'Admin');
    assert.equal(session.projects.length, 0);
    assert.equal(session.permissions.manageRoles, false);
    const created = await request('/projects', cookie, {
      type: 'commercial',
      workflowId: 'commercial',
      title: 'Synthetic review',
    });
    assert.equal(created.status, 201);
    const { project } = await created.json();
    await stopBackend(child);
    await prepareTestData(root, () => assert.fail('Existing records must be preserved'));
    await start();
    assert.equal((await request('/bootstrap', cookie)).status, 401);
    const next = await (await request('/bootstrap', await login())).json();
    assert.equal(next.projects[0].id, project.id);
    assert.equal(fs.readFileSync(path.join(demo, 'db.json'), 'utf8'), 'demo sentinel');
    assert.equal(fs.readdirSync(demo).length, 1);
  } finally {
    await stopBackend(child);
  }
});

test('Cloudflare TEST uses the exact secure origin and a loopback-only listener', () => {
  const previewHost = 'private.example.com';
  const endpoint = testEndpoint(['--tunnel'], previewHost);
  assert.deepEqual(endpoint, {
    host: '127.0.0.1',
    port: 5275,
    allowedHosts: ['test.etsdwc.com'],
    origin: 'https://test.etsdwc.com',
  });
  const env = testEnvironment({ data: 'test', files: 'test-files' }, endpoint.origin);
  assert.equal(env.APP_ORIGINS, 'https://test.etsdwc.com');
  assert.equal(env.SESSION_COOKIE_SECURE, 'true');
  assert.equal(env.HOST, '127.0.0.1');
  assert.deepEqual(testEndpoint([], previewHost), {
    host: '127.0.0.1',
    port: 5275,
    allowedHosts: [],
    origin: 'http://127.0.0.1:5275',
  });
  assert.deepEqual(testEndpoint(['--cloud'], previewHost), {
    host: '0.0.0.0',
    port: 5275,
    allowedHosts: [previewHost],
    origin: 'https://' + previewHost,
  });
  assert.throws(() => testEndpoint(['--cloud', '--tunnel'], previewHost));
  for (const bad of ['demo.etsdwc.com', 'test.etsdwc.com', '*', undefined])
    assert.throws(() => testEndpoint(['--cloud'], bad));
});
