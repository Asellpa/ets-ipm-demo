// The TEST instance never imports a demo database, seed, users or credentials.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, scryptSync } = require('node:crypto');

function privateDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory())
    throw Error('TEST requires a dedicated directory without links.');
}

async function prepareTestData(root, newPassword) {
  const data = path.join(root, '.ipm-test');
  const files = path.join(data, 'files');
  const db = path.join(data, 'db.json');
  privateDirectory(data);
  const existing = fs.lstatSync(db, { throwIfNoEntry: false });
  if (existing) {
    if (
      !existing.isFile() ||
      existing.nlink !== 1 ||
      JSON.parse(fs.readFileSync(db, 'utf8')).testInstance !== true
    )
      throw Error('Unrecognised database in .ipm-test. Refusing to start.');
  } else {
    if (fs.readdirSync(data).length)
      throw Error('Incomplete TEST data directory. Refusing to reinitialise it.');
    const password = await newPassword();
    if (password.trim().length < 12 || Buffer.byteLength(password) > 4096)
      throw Error('Choose a TEST-only password of at least 12 characters.');
    const passwordSalt = randomBytes(16).toString('hex');
    const passwordHash = scryptSync(password, passwordSalt, 64).toString('hex');
    const users = [
      {
        id: 'test-admin',
        name: 'Test Admin',
        username: 'tester',
        userId: '9001',
        profileId: 'prof-app-admin',
        passwordSalt,
        passwordHash,
      },
      {
        id: 'test-lead',
        name: 'Test Lead',
        username: 'test-lead',
        userId: '9002',
        profileId: 'prof-ltse',
      },
      {
        id: 'test-engineer',
        name: 'Test Engineer',
        username: 'test-engineer',
        userId: '9003',
        profileId: 'prof-tse',
      },
    ];
    fs.writeFileSync(db, JSON.stringify({ testInstance: true, users }), {
      flag: 'wx',
      mode: 0o600,
    });
  }
  privateDirectory(files);
  return { data, files };
}

// Cloudflare terminates HTTPS and connects to the Windows listener over loopback.
// A Codex preview has its own hostname and requires a non-loopback listener.
function testEndpoint(args, previewHost) {
  const port = 5275;
  const cloud = args.includes('--cloud');
  const tunnel = args.includes('--tunnel');
  const testHost = 'test.etsdwc.com';
  if (cloud && tunnel) throw Error('Choose either the Cloud preview or the Windows tunnel.');
  if (
    cloud &&
    (!previewHost ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(previewHost) ||
      previewHost === 'demo.etsdwc.com' ||
      previewHost === testHost)
  )
    throw Error('Use the exact hostname of a private Cloud preview.');
  const hostname = tunnel ? testHost : cloud ? previewHost : undefined;
  return {
    port,
    host: cloud ? '0.0.0.0' : '127.0.0.1',
    allowedHosts: hostname ? [hostname] : [],
    origin: hostname ? 'https://' + hostname : 'http://127.0.0.1:' + port,
  };
}

function testEnvironment({ data, files }, origin) {
  // Use an allowlist. In particular DATABASE_URL_FILE, proxy identity settings,
  // the demo's origin and its data paths must never reach this child process.
  return {
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: '0',
    ETS_TEST_INSTANCE: '1',
    ETS_DATA_DIR: data,
    ETS_FILE_DIR: files,
    AUTH_MODE: 'local',
    APP_ORIGINS: origin,
    SESSION_COOKIE_SECURE: String(origin.startsWith('https://')),
  };
}
module.exports = { prepareTestData, testEndpoint, testEnvironment };
