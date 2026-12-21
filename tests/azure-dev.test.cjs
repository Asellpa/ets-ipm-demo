const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dev = require('../deploy/azure-dev/launch.cjs');

const site = {
  WEBSITE_SITE_NAME: 'ets-ipm-dev-example',
  WEBSITE_HOSTNAME: 'ets-ipm-dev-example-abc123.westus3-01.azurewebsites.net',
};
function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ipm-azure-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return dev.settings(site, home);
}

test('Azure DEV only accepts the intended app and uses isolated process settings', (t) => {
  const config = fixture(t);
  for (const entry of [
    { WEBSITE_SITE_NAME: 'demo' },
    { WEBSITE_HOSTNAME: 'test.etsdwc.com' },
    { WEBSITE_HOSTNAME: site.WEBSITE_HOSTNAME + '.example.org' },
    { WEBSITES_ENABLE_APP_SERVICE_STORAGE: 'false' },
    { DATABASE_URL_FILE: '/other' },
    { ETS_TEST_INSTANCE: '1' },
    { ETS_DATA_DIR: 'data' },
    { AUTH_MODE: 'proxy' },
  ])
    assert.throws(() => dev.settings({ ...site, ...entry }));
  const sha = 'a'.repeat(40);
  for (const port of [undefined, '0', 'abc', '65536'])
    assert.throws(() => dev.childSettings(config, port, sha));
  const env = dev.childSettings(config, '9089', sha);
  assert.equal(env.APP_ORIGINS, 'https://' + site.WEBSITE_HOSTNAME);
  assert.equal(env.SESSION_COOKIE_SECURE, 'true');
  assert.equal(env.PORT, '9089');
  assert.equal(env.DATABASE_URL, undefined);
  assert.equal(env.ETS_TEST_INSTANCE, undefined);
  assert.equal(env.ETS_DATA_DIR, config.data);
});

test('Azure DEV starts only after explicit setup and never repairs or replaces existing records', (t) => {
  const config = fixture(t);
  const pass = crypto.randomBytes(24).toString('hex');
  assert.throws(() => dev.check(config));
  assert.throws(() => dev.initialise(config, 'too short'));
  assert(!fs.existsSync(config.data));
  dev.initialise(config, pass);
  dev.check(config);
  const file = path.join(config.data, 'db.json');
  const original = fs.readFileSync(file, 'utf8');
  assert(!original.includes(pass));
  assert.throws(() => dev.initialise(config, pass));
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  const db = JSON.parse(original);
  assert.equal(db.users.filter((u) => u.passwordHash).length, 1);
  for (const value of ['{', '{"testInstance":true}', JSON.stringify({ ...db, azureDev: 'another' })]) {
    fs.writeFileSync(file, value);
    assert.throws(() => dev.check(config));
    assert.throws(() => dev.initialise(config, pass));
    assert.equal(fs.readFileSync(file, 'utf8'), value);
  }
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(config.data, 'seed.json'), '{}');
  assert.throws(() => dev.check(config));
});

test(
  'Azure rollback snapshot verifies the legacy web root and startup settings without changing them',
  { skip: process.platform !== 'linux' },
  (t) => {
    const snapshot = require('../deploy/azure-dev/snapshot.cjs');
    const config = fixture(t);
    const home = path.dirname(config.data);
    const id = 'ets-upload-' + 'a'.repeat(20);
    const root = path.join(home, 'site', 'wwwroot');
    const file = path.join(root, 'data', 'db.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(path.join(root, 'server.js'), '// old app');
    fs.writeFileSync(file, '{"synthetic":true}');
    const startup = JSON.stringify({ appCommandLine: 'node server.js', linuxFxVersion: 'NODE|24-lts' });
    fs.writeFileSync(path.join(home, 'site', id + '.json'), startup);
    const out = snapshot(home, id, site);
    assert.equal(fs.readFileSync(file, 'utf8'), '{"synthetic":true}');
    assert.equal(fs.readFileSync(path.join(out, 'startup.json'), 'utf8'), startup);
    const receipt = JSON.parse(fs.readFileSync(path.join(out, 'verified.json')));
    const archive = fs.readFileSync(path.join(out, 'wwwroot.tar.gz'));
    assert.equal(receipt.archiveSHA256, crypto.createHash('sha256').update(archive).digest('hex'));
    assert.throws(() => snapshot(home, id, site));
    assert(!fs.existsSync(config.data));
  },
);
