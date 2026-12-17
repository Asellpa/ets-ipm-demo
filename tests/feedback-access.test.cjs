const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {backendPort, stopBackend} = require('./backend-lifecycle.cjs');
const {writeTestSeed} = require('./fixtures/write-seed.cjs');

test('feedback ownership, moderation fields and screenshots stay scoped to the submitter and reviewers', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipm-feedback-'));
  writeTestSeed(path.join(__dirname, 'fixtures/legacy-seed.json'), path.join(dir, 'seed.json'));
  const server = spawn(process.execPath, [path.resolve(__dirname, '../server.js')], {
    env: {...process.env, NODE_ENV:'test', PORT:'0', HOST:'127.0.0.1', AUTH_MODE:'local',
      ETS_DATA_DIR:dir, DATABASE_URL:'', ETS_FILE_DIR:''},
    stdio:'pipe'
  });
  t.after(async () => {
    await stopBackend(server);
    fs.rmSync(dir, {recursive:true, force:true});
  });
  const base = 'http://127.0.0.1:' + await backendPort(server) + '/api';
  const call = (cookie, route, method='GET', body) => fetch(base + route, {
    method, headers:{cookie, 'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  async function login(user, id, password) {
    const response = await call('', '/login', 'POST', {user, id, password});
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const reviewer = await login('Stephan', '123', 'Testing');
  async function worker(username) {
    const password = randomUUID();
    const result = await call(reviewer, '/admin/users', 'POST', {
      name:username, username, userId:username, password, profileId:'prof-tse'
    });
    assert.equal(result.status, 201);
    return {id:(await result.json()).id, cookie:await login(username, username, password)};
  }
  const owner = await worker('author');
  const peer = await worker('colleague');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const feedback = {type:'Question', description:'Synthetic feedback'};
  const invalid = await call(owner.cookie, '/feedback', 'POST', {
    ...feedback, screenshot:{mime:'image/png', data:Buffer.from('plain text').toString('base64')}
  });
  assert.equal(invalid.status, 422);
  const submitted = await call(owner.cookie, '/feedback', 'POST', {
    ...feedback, screenshot:{mime:'image/png', data:png},
    createdById:peer.id, createdBy:'colleague', status:'Closed', adminNote:'untrusted'
  });
  assert.equal(submitted.status, 201);
  const {id} = await submitted.json();
  const route = '/feedback/' + id;
  const list = async cookie => {
    const response = await call(cookie, '/feedback');
    assert.equal(response.status, 200);
    return (await response.json()).feedback;
  };
  const mine = await list(owner.cookie);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].createdById, owner.id);
  assert.equal(mine[0].createdBy, 'author');
  assert.equal(mine[0].status, 'New');
  assert.equal(mine[0].adminNote, '');
  assert.equal(mine[0].hasScreenshot, true);
  assert.ok(!Object.hasOwn(mine[0], 'screenshot'));
  assert.equal((await list(peer.cookie)).length, 0);
  assert.equal((await call(owner.cookie, route, 'PATCH', {status:'Closed'})).status, 403);
  const image = route + '/screenshot';
  assert.equal((await call('', image)).status, 401);
  assert.equal((await call(peer.cookie, image)).status, 404);
  for (const cookie of [owner.cookie, reviewer]) {
    const response = await call(cookie, image);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(png, 'base64'));
  }
});
