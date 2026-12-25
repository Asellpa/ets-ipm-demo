const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { prepareTestData, testEnvironment } = require('../../scripts/staging-data.cjs');
const { backendPort, stopBackend } = require('../backend-lifecycle.cjs');

// Exercise the same TEST identity and storage as the launcher, on an ephemeral
// port and a new database for each test. Nothing uses the operator's checkout.
async function withTestServer(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ets-roadmap-'));
  let child;
  try {
    const credentials = { user: 'tester', id: '9001', password: randomUUID() };
    const paths = await prepareTestData(root, () => credentials.password);
    async function restart(test = true) {
      await stopBackend(child);
      const env = testEnvironment(paths, 'http://127.0.0.1:5175');
      if (!test) delete env.ETS_TEST_INSTANCE;
      child = spawn(process.execPath, [path.resolve(__dirname, '../../server.js')], { env });
      return 'http://127.0.0.1:' + (await backendPort(child)) + '/api';
    }
    await run({ url: await restart(), restart, credentials, data: paths.data });
  } finally {
    await stopBackend(child);
    fs.rmSync(root, { recursive: true, force: true });
  }
}
module.exports = { withTestServer };
