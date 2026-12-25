const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { withTestServer } = require('./fixtures/roadmap-server.cjs');

test('only the original TEST identity can open the roadmap, even with the same permissions', () =>
  withTestServer(async ({ url, credentials, data, restart }) => {
    const route = '/test/roadmap';
    const file = path.join(data, 'roadmap.json');
    const call = (endpoint, cookie = '', body, method = body ? 'POST' : 'GET', origin) =>
      fetch(url + endpoint, {
        method,
        headers: { cookie, 'content-type': 'application/json', ...(origin ? { origin } : {}) },
        body: JSON.stringify(body),
      });
    const login = async (who) => {
      const res = await call('/login', '', who);
      assert.equal(res.status, 200);
      return res.headers.get('set-cookie').split(';')[0];
    };
    assert.equal((await call(route)).status, 401);
    const me = await login(credentials);
    assert.equal((await (await call('/bootstrap', me)).json()).testRoadmap, true);
    const defaults = await (await call(route, me)).json();
    assert.equal(defaults.revision, 0);
    assert.ok(defaults.items.some((i) => i.id === 'delegation' && i.status === 'blocked'));
    assert.equal(fs.existsSync(file), false);
    const other = { user: 'other', id: '9100', password: randomUUID() };
    const created = await call('/admin/users', me, {
      name: 'Other',
      username: other.user,
      userId: other.id,
      password: other.password,
      profileId: 'prof-app-admin',
    });
    assert.equal(created.status, 201);
    const second = await login(other);
    assert.equal((await (await call('/bootstrap', second)).json()).testRoadmap, undefined);
    assert.equal((await call(route, second)).status, 404);
    assert.equal((await call(route, second, defaults, 'PUT')).status, 404);
    assert.equal((await call(route, me, defaults, 'PUT', 'https://elsewhere.invalid')).status, 403);
    assert.equal((await call(route, me, {}, 'POST')).status, 405);
    assert.equal(fs.existsSync(file), false);

    const db = path.join(data, 'db.json');
    const before = fs.readFileSync(db);
    const notes = randomUUID();
    defaults.items[0].notes = notes;
    const responses = await Promise.all([
      call(route, me, defaults, 'PUT'),
      call(route, me, defaults, 'PUT'),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const saved = await (await call(route, me)).json();
    assert.deepEqual(saved, { ...defaults, revision: 1 });
    assert.ok(before.equals(fs.readFileSync(db)));
    assert.equal((await call(route, second)).status, 404);
    for (const endpoint of ['/bootstrap', '/export.json']) {
      const res = await call(endpoint, me);
      assert.equal(res.status, 200);
      assert.ok(!(await res.text()).includes(notes));
    }
    const logout = await call('/logout', me, {});
    assert.match(logout.headers.get('set-cookie'), /^ets_test_session=;/);
    assert.equal((await call(route, me)).status, 401);
    url = await restart(false);
    const ordinary = await login(credentials);
    assert.equal((await (await call('/bootstrap', ordinary)).json()).testRoadmap, undefined);
    assert.equal((await call(route, ordinary)).status, 404);
    assert.equal((await call(route, ordinary, saved, 'PUT')).status, 404);
    url = await restart();
    const fresh = await login(credentials);
    assert.deepEqual(await (await call(route, fresh)).json(), saved);
    const cleared = await call(route, fresh, { revision: 1, items: [] }, 'PUT');
    assert.equal(cleared.status, 200);
    assert.deepEqual(await (await call(route, fresh)).json(), { revision: 2, items: [] });
  }));

test('malformed roadmap edits and damaged or linked storage never replace the plan', async (t) => {
  const { access } = require('../scripts/test-roadmap.cjs');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ets-plan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const plan = access(dir);
  const first = plan.items[0];
  for (const invalid of [
    { ...plan, userId: 'other' },
    { ...plan, revision: '0' },
    { revision: 0, items: [first, first] },
    { revision: 0, items: Array.from({ length: 501 }, (_, i) => ({ ...first, id: String(i) })) },
    ...[
      { title: ' ' },
      { id: '../escape' },
      { title: 'x'.repeat(161) },
      { notes: 'x'.repeat(3001) },
      { owner: 'stranger' },
      { due: '2025-02-29' },
      { due: 'yesterday' },
      { status: 'other' },
      { priority: 'urgent' },
      { extra: 'value' },
    ].map((patch) => ({ revision: 0, items: [{ ...first, ...patch }] })),
  ])
    assert.throws(() => access(dir, invalid), { statusCode: 422 });
  const file = path.join(dir, 'roadmap.json');
  assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, 'damaged');
  assert.throws(() => access(dir, plan), { statusCode: 503 });
  assert.equal(fs.readFileSync(file, 'utf8'), 'damaged');
  fs.writeFileSync(file, JSON.stringify(plan));
  fs.linkSync(file, path.join(dir, 'linked'));
  assert.throws(() => access(dir, plan), { statusCode: 503 });
  assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(plan));
});
