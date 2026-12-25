const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { backendPort, stopBackend } = require('./backend-lifecycle.cjs');
const { writeTestSeed } = require('./fixtures/write-seed.cjs');

test('workflow defaults, archiving and restoration protect project snapshots and sign-off', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipm-workflows-'));
  writeTestSeed(path.join(__dirname, 'fixtures/legacy-seed.json'), path.join(dir, 'seed.json'));
  const seedPath = path.join(dir, 'seed.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  seed.projects.push({
    id: 'prior',
    title: 'Before workflows',
    type: 'internal_eer',
    wbs: 'I-0001',
  });
  fs.writeFileSync(seedPath, JSON.stringify(seed));
  const server = spawn(process.execPath, [path.resolve(__dirname, '../server.js')], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '0',
      HOST: '127.0.0.1',
      AUTH_MODE: 'local',
      ETS_DATA_DIR: dir,
      DATABASE_URL: '',
      ETS_FILE_DIR: '',
    },
    stdio: 'pipe',
  });
  t.after(async () => {
    await stopBackend(server);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + (await backendPort(server)) + '/api';
  const call = (cookie, route, method = 'GET', body) =>
    fetch(base + route, {
      method,
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  async function login(user, id, password) {
    const response = await call('', '/login', 'POST', { user, id, password });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const admin = await login('Stephan', '123', 'Testing');
  async function request(route, method = 'GET', body, status = 200, cookie = admin) {
    const response = await call(cookie, route, method, body);
    const data = await response.json();
    assert.equal(response.status, status, method + ' ' + route + ' ' + (data.error || ''));
    return data;
  }
  const password = randomUUID();
  const addUser = async (username, profileId) =>
    request(
      '/admin/users',
      'POST',
      { name: username, username, userId: username, password, profileId },
      201,
    );
  const { id: supervisorId } = await addUser('Supervisor', 'prof-ltse');
  const supervisor = await login('Supervisor', 'Supervisor', password);
  await addUser('Worker', 'prof-tse');
  const worker = await login('Worker', 'Worker', password);
  const settings = await request('/workflow-config');
  const put = (config, status = 200, expectedVersion = settings.version) =>
    request('/workflow-config', 'PUT', { config, expectedVersion }, status);
  const invalid = structuredClone(settings.config);
  invalid.workflows[0].archived = 'false';
  await put(invalid, 422);
  invalid.workflows[0].archived = true;
  assert.match((await put(invalid, 422)).error, /default workflow/);
  await request('/workflow-config', 'PUT', { config: invalid }, 403, worker);
  const workflowId = 'drawing';
  const node = (id, name, options = {}) => ({
    id,
    name,
    type: 'stage',
    completion: 'manual',
    parent: '',
    permissions: {},
    fields: [],
    ...options,
  });
  const config = structuredClone(settings.config);
  config.workflows.push({
    id: workflowId,
    name: 'Drawing package',
    objects: [],
    projectType: 'internal_eer',
    stages: ['Start', 'Work', 'Review'],
    nodes: [
      node('start', 'Start'),
      node('work', 'Work', {
        view: 'departments',
        departments: [
          { name: 'Design', tasks: [{ title: 'Check drawings', hours: 3.5, roleId: 'prof-tse' }] },
        ],
      }),
      node('review', 'Review', { parallelWithPrevious: true, taskTemplates: ['Prepare review'] }),
    ],
  });
  const added = await put(config);
  const catalog = async () =>
    (await request('/workflow-templates')).workflows.find((w) => w.id === workflowId);
  const visible = await catalog();
  assert.deepEqual(visible.preview, {
    steps: [
      { name: 'Start', parallel: false },
      { name: 'Work', parallel: false },
      { name: 'Review', parallel: true },
    ],
    departments: 1,
    tasks: 2,
    hours: 3.5,
  });
  assert.doesNotMatch(
    JSON.stringify(visible),
    /Check drawings|Prepare review|prof-tse|permissions/,
  );
  const types = await request('/project-types');
  const custom = { id: 'support', kind: 'internal_eer', workflowId, name: 'Support', active: true };
  const saveTypes = (values, expectedVersion, status = 200) =>
    request('/project-types', 'PUT', { types: values, expectedVersion }, status);
  await saveTypes([...types.types, custom], types.version);
  const body = {
    type: 'internal_eer',
    projectTypeId: custom.id,
    workflowId,
    supervisorId,
    title: 'Test package',
  };
  const { project } = await request('/projects', 'POST', body, 201);
  assert.equal(project.managerId, '');
  assert.equal(project.supervisorId, supervisorId);
  const tasks = (await request('/bootstrap')).tasks.filter(
    (t) => t.projectId === project.id && Number(t.level) === 3,
  );
  assert.equal(tasks.length, 2);
  assert.ok(tasks.every((t) => !t.assigneeId));
  const drawing = tasks.find((t) => t.title === 'Check drawings');
  assert.equal(drawing.defaultRoleId, 'prof-tse');
  assert.equal(drawing.mhEstimate, 3.5);
  const route = '/projects/' + project.id + '/workflow';
  const snapshot = async (cookie = admin) =>
    (await request(route, 'GET', undefined, 200, cookie)).workflow;
  const before = await snapshot();
  assert.equal(before.nodes[0].canComplete, false);
  assert.equal((await snapshot(supervisor)).nodes[0].canComplete, true);

  const retire = structuredClone(added.config);
  retire.workflows.find((w) => w.id === workflowId).archived = true;
  await put(retire, 409);
  assert.match((await put(retire, 422, added.version)).error, /Support/);
  const currentTypes = await request('/project-types');
  await saveTypes([...types.types, { ...custom, workflowId: 'eer' }], currentTypes.version);
  const archived = await put(retire, 200, added.version);
  assert.equal(await catalog(), undefined);
  const accessCatalog = await request('/field-config');
  assert.equal(
    accessCatalog.workflows.find((w) => w.id === workflowId).name,
    'Drawing package (archived)',
    'An administrator can still identify the rules for previously created projects',
  );
  await request('/projects', 'POST', body, 422);
  await request('/projects/prior/workflow', 'POST', { workflowId }, 422);
  await saveTypes([...types.types, custom], (await request('/project-types')).version, 422);
  assert.deepEqual(await snapshot(), before);
  await request(
    route + '/nodes/start',
    'PATCH',
    { action: 'signoff', comment: 'Ready', expectedRevision: before.revision },
    403,
  );
  await request(
    route + '/nodes/start',
    'PATCH',
    { action: 'signoff', comment: 'Ready', expectedRevision: before.revision },
    200,
    supervisor,
  );
  assert.equal((await snapshot()).nodes[0].status, 'Completed');
  const restore = structuredClone(archived.config);
  restore.workflows.find((w) => w.id === workflowId).archived = false;
  await put(restore, 200, archived.version);
  assert.deepEqual(await catalog(), visible);
  await request('/projects', 'POST', body, 201);
  assert.equal((await snapshot()).nodes[0].status, 'Completed');
});

test('creation preview excludes restricted stages, child tasks and financial metadata', () => {
  const { preview } = require('../workflow-runtime');
  const workflow = {
    projectType: 'internal_eer',
    nodes: [
      { id: 'start', name: 'Overview', parent: '', taskTemplates: ['Check'] },
      { id: 'hidden', name: 'Private work', parent: '', permissions: { reviewer: 'hidden' } },
      { id: 'child', name: 'Child', parent: 'hidden', taskTemplates: ['Secret'] },
      { id: 'pricing', name: 'Pricing', parent: '', departments: [{ tasks: [{ hours: 8 }] }] },
    ],
  };
  const viewer = { profileId: 'reviewer', id: 'team' };
  assert.equal(preview(workflow, viewer, {}), undefined);
  assert.deepEqual(preview(workflow, viewer, { createEER: true }), {
    steps: [{ name: 'Overview', parallel: false }],
    departments: 0,
    tasks: 1,
    hours: 0,
  });
});

test('creation preview nests only permitted children, preserving sibling order without field or task data', () => {
  const { preview } = require('../workflow-runtime');
  const workflow = {
    projectType: 'internal_eer',
    nodes: [
      {id: 'one', name: 'Brief', parent: 'stage', taskTemplates: ['Confidential title']},
      {id: 'stage', name: 'Delivery', parent: ''},
      {id: 'two', name: 'Checks', parent: 'stage', parallelWithPrevious: true},
      {id: 'three', name: 'Proof', parent: 'two', fields: [{label: 'Private'}]},
      {id: 'private', name: 'Hidden step', parent: 'stage', permissions: {staff: 'hidden'}},
      {id: 'hidden-sub', name: 'Notes', parent: 'private', permissions: {staff: 'view'}},
      {id: 'money', name: 'Pricing', parent: 'stage', taskTemplates: ['Secret estimate']},
      {id: 'nested', name: 'Review', parent: 'money'},
    ],
  };
  const before = structuredClone(workflow);
  assert.deepEqual(preview(workflow, {id: 'u', profileId: 'staff'}, {createEER: true}), {
    steps: [{name: 'Delivery', parallel: false, children: [
      {name: 'Brief', parallel: false},
      {name: 'Checks', parallel: true, children: [{name: 'Proof', parallel: false}]},
    ]}],
    tasks: 1, departments: 0, hours: 0,
  });
  assert.deepEqual(workflow, before);
});
