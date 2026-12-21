// Entry point for the standalone Azure DEV archive. Never run the repository root
// as this application. State lives outside both the release and site/wwwroot.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fork } = require('node:child_process');
const assert = require('node:assert/strict');

function settings(env, home = '/home') {
  const name = env.WEBSITE_SITE_NAME;
  const hostname = env.WEBSITE_HOSTNAME;
  assert(/^ets-ipm-dev-[a-z0-9-]+$/.test(name), 'Expected the dedicated ETS Azure development app.');
  assert(
    hostname?.startsWith(name) &&
      /^(?:-[a-z0-9]+)?(?:\.[a-z0-9-]+)?\.azurewebsites\.net$/.test(hostname.slice(name.length)),
    'Unrecognised Azure DEV hostname.',
  );
  assert(
    !/^(false|0)$/i.test(env.WEBSITES_ENABLE_APP_SERVICE_STORAGE || ''),
    'Enable persistent App Service storage before using DEV.',
  );
  assert(
    !env.DATABASE_URL &&
      !env.DATABASE_URL_FILE &&
      !env.ETS_FILE_DIR &&
      !env.IDENTITY_PROXY_SECRET &&
      !env.IDENTITY_PROXY_SECRET_FILE &&
      !env.ETS_TEST_INSTANCE &&
      (!env.AUTH_MODE || env.AUTH_MODE === 'local'),
    'Conflicting storage or authentication settings.',
  );
  const data = path.join(home, 'ets-ipm-dev-data');
  const config = { name, origin: 'https://' + hostname, data, files: path.join(data, 'files') };
  // A previous app may own another JSON directory. It is a backup source only.
  // Never pass the parent environment, including that setting, to the API.
  if (env.ETS_DATA_DIR) {
    const legacy = path.resolve(env.ETS_DATA_DIR);
    const relative = path.relative(home, legacy).toLowerCase();
    assert(
      path.isAbsolute(env.ETS_DATA_DIR) &&
        relative &&
        !relative.startsWith('..') &&
        !path.isAbsolute(relative) &&
        !['site', 'site/wwwroot'].includes(relative) &&
        !/^ets-(ipm-dev-data(?:\/|$)|(?:backup|dev)-[0-9a-f]{20})/.test(relative),
      'Expected a dedicated legacy data folder under /home, separate from DEV.',
    );
    config.legacy = legacy;
  }
  return config;
}

function directory(dir) {
  assert(
    fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir,
    'Expected a dedicated Azure DEV folder without links.',
  );
}

function initialise(config, password, release = __dirname) {
  if (config.legacy) require('./snapshot.cjs').verifyLegacy(config, release);
  const { data, files, name } = config;
  assert(
    typeof password === 'string' && password.trim().length >= 20 && Buffer.byteLength(password) <= 256,
    'Use a new Azure-only password of 20 to 256 bytes.',
  );
  const passwordSalt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
  const users = [
    {
      id: 'az-owner',
      name: 'DEV Lead',
      username: 'azuredev',
      userId: '9101',
      profileId: 'prof-senior',
      passwordSalt,
      passwordHash,
    },
    {
      id: 'az-engineer',
      name: 'Sample Engineer',
      username: 'sample-engineer',
      userId: '9102',
      profileId: 'prof-tse',
    },
  ];
  // No seed, default passwords, implicit reinitialisation or access to DEMO files.
  directory(path.dirname(data));
  assert(!fs.existsSync(data), 'DEV storage already exists. No changes made.');
  fs.mkdirSync(data, { mode: 0o700 });
  fs.mkdirSync(files, { mode: 0o700 });
  fs.writeFileSync(path.join(data, 'db.json'), JSON.stringify({ azureDev: name, users }), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
}

function check(config) {
  const { data, files, name } = config;
  directory(data);
  directory(files);
  const file = path.join(data, 'db.json');
  for (const entry of fs.readdirSync(data)) {
    if (entry === 'files') continue;
    const stat = fs.lstatSync(path.join(data, entry));
    assert(
      ['db.json', 'security-events.jsonl'].includes(entry) && stat.isFile() && stat.nlink === 1,
      'Unexpected DEV storage contents. Inspect the directory before starting.',
    );
  }
  let db;
  try {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw Error('Missing or unreadable DEV database. No records replaced.');
  }
  const owner = db?.users?.find?.((u) => u.id === 'az-owner');
  assert(
    db?.azureDev === name &&
      !db.testInstance &&
      owner?.active !== false &&
      owner?.profileId === 'prof-senior' &&
      owner.username === 'azuredev' &&
      owner.userId === '9101' &&
      /^[a-f0-9]{32}$/.test(owner.passwordSalt) &&
      /^[a-f0-9]{128}$/.test(owner.passwordHash) &&
      db.users.filter((u) => u.passwordHash).length === 1,
    'Unrecognised DEV database or sign-in. No records replaced.',
  );
  fs.accessSync(data, fs.constants.R_OK | fs.constants.W_OK);
}

function childSettings(config, port, revision) {
  assert(/^\d{1,5}$/.test(port) && +port > 0 && +port <= 65535, 'Missing or invalid App Service PORT.');
  assert(/^[0-9a-f]{40}$/.test(revision), 'Missing release revision.');
  return {
    NODE_ENV: 'azure-dev',
    PORT: String(port),
    HOST: '0.0.0.0',
    APP_VERSION: revision,
    ETS_DATA_DIR: config.data,
    ETS_FILE_DIR: config.files,
    AUTH_MODE: 'local',
    SESSION_COOKIE_SECURE: 'true',
    APP_ORIGINS: config.origin,
  };
}

async function main() {
  const config = settings(process.env);
  const { revision } = require('./azure-dev-release.json');
  const command = process.argv[2] || 'start';
  assert(
    ['init', 'check', 'start'].includes(command) && process.argv.length <= 3,
    'Use node launch.cjs [init|check|start] with no secrets on the command line.',
  );
  const html = fs.readFileSync(path.join(__dirname, 'react/dist/index.html'), 'utf8');
  assert(html.includes('ETS IPM · Azure DEV'), 'Azure DEV frontend missing.');
  if (command === 'init') {
    assert(!fs.existsSync(config.data), 'DEV storage already exists. No changes made.');
    if (config.legacy) require('./snapshot.cjs').verifyLegacy(config, __dirname);
    const hidden = require('./hidden-password.cjs');
    const password = await hidden('New Azure DEV password (20+ characters): ', { mask: true });
    const second = await hidden('Confirm Azure DEV password: ', { mask: true });
    assert(password === second, 'Passwords did not match. Nothing created.');
    initialise(config, password);
  }
  check(config);
  console.log('Azure DEV storage verified. Build ' + revision.slice(0, 12));
  if (command !== 'start') return;
  const api = fork(path.join(__dirname, 'server.js'), [], {
    cwd: __dirname,
    env: childSettings(config, process.env.PORT, revision),
    execArgv: [],
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => api.kill(signal));
  api.once('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}

module.exports = { settings, initialise, check, childSettings };

if (require.main === module)
  main().catch((e) => {
    console.error(
      'Azure DEV stopped. ' +
        (e.code === 'ERR_ASSERTION'
          ? e.message
          : 'Check the release, storage and interactive terminal. No automatic reset.'),
    );
    process.exitCode = 1;
  });
