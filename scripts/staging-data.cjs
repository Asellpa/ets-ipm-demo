// The TEST instance never imports a demo database, seed, users or credentials.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, scryptSync } = require('node:crypto');
const hiddenPassword = require('./hidden-password.cjs');

function passwordError(value) {
  if (!value) return 'No characters received. Type directly and check that stars appear.';
  if (Buffer.byteLength(value) > 4096) return 'Password input is too long.';
  if (value.trim().length < 12)
    return 'Use at least 12 characters. Leading and trailing spaces do not count.';
  return '';
}

async function promptTestPassword(input = process.stdin, output = process.stdout) {
  const read = (label) => hiddenPassword(label, { input, output, mask: true });
  output.write('TEST only. Each character appears as *. Press Ctrl+C to cancel.\n');
  for (;;) {
    const value = await read('New password for tester (12+ characters): ');
    const error = passwordError(value);
    if (error) {
      output.write(error + '\n');
      continue;
    }
    const confirmation = await read('Confirm TEST password: ');
    if (value === confirmation) return value;
    output.write(
      (confirmation ? 'Passwords did not match.' : 'No confirmation received.') + ' Try again.\n',
    );
  }
}

function testCredentials(password) {
  const error = passwordError(password);
  if (error) throw Error(error);
  const passwordSalt = randomBytes(16).toString('hex');
  return { passwordSalt, passwordHash: scryptSync(password, passwordSalt, 64).toString('hex') };
}

function privateDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory())
    throw Error('TEST requires a dedicated directory without links.');
}

function readTestDatabase(data) {
  if (!fs.lstatSync(data, { throwIfNoEntry: false })?.isDirectory())
    throw Error('Missing or linked .ipm-test directory. Check the TEST checkout.');
  const file = path.join(data, 'db.json');
  const existing = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!existing) return null;
  if (existing.isFile() && existing.nlink === 1) {
    const original = fs.readFileSync(file, 'utf8');
    let db;
    try {
      db = JSON.parse(original);
    } catch {
      // Do not print a parser error containing a snippet of private records.
      throw Error('Invalid JSON in the TEST database.');
    }
    if (db?.testInstance === true) return { file, original, db };
  }
  throw Error('Unrecognised database in .ipm-test.');
}

async function prepareTestData(root, newPassword) {
  const data = path.join(root, '.ipm-test');
  const files = path.join(data, 'files');
  privateDirectory(data);
  if (!readTestDatabase(data)) {
    if (fs.readdirSync(data).length)
      throw Error('Incomplete TEST data directory. Refusing to reinitialise it.');
    const users = [
      {
        id: 'test-admin',
        name: 'Test Admin',
        username: 'tester',
        userId: '9001',
        profileId: 'prof-app-admin',
        ...testCredentials(await newPassword()),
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
    fs.writeFileSync(path.join(data, 'db.json'), JSON.stringify({ testInstance: true, users }), {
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
module.exports = {
  prepareTestData,
  testEndpoint,
  testEnvironment,
  promptTestPassword,
  testCredentials,
  readTestDatabase,
};
