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

test(
  'Separate Azure JSON and history survive snapshot, restoration and DEV startup',
  { skip: process.platform !== 'linux' },
  (t) => {
    const snapshot = require('../deploy/azure-dev/snapshot.cjs');
    const home = path.dirname(fixture(t).data);
    const suffix = 'b'.repeat(20);
    const id = 'ets-upload-' + suffix;
    const siteDir = path.join(home, 'site');
    const release = path.join(home, 'ets-dev-' + suffix + '-v2');
    const legacy = path.join(home, 'original-data');
    const env = { ...site, ETS_DATA_DIR: legacy };
    const cfg = dev.settings(env, home);
    const db = path.join(legacy, 'db.json');
    const original = JSON.stringify({ projects: [{ id: 'legacy-project' }] });
    const pass = crypto.randomBytes(24).toString('hex');
    fs.mkdirSync(path.join(siteDir, 'wwwroot'), { recursive: true });
    fs.writeFileSync(path.join(siteDir, 'wwwroot', 'server.js'), '// original application');
    fs.writeFileSync(
      path.join(siteDir, id + '.json'),
      JSON.stringify({ appCommandLine: null, linuxFxVersion: 'NODE|24-lts' }),
    );
    fs.mkdirSync(legacy);
    for (const value of [
      home,
      siteDir,
      cfg.data,
      release,
      path.join(cfg.data, 'nested'),
      path.dirname(home),
    ])
      assert.throws(() => dev.settings({ ...env, ETS_DATA_DIR: value }, home));
    assert.throws(() => snapshot(home, id, env));
    fs.writeFileSync(db, original);
    fs.writeFileSync(path.join(legacy, 'security-events.jsonl'), 'synthetic history');
    const link = path.join(legacy, 'unexpected-link');
    fs.symlinkSync(db, link);
    assert.throws(() => snapshot(home, id, env));
    fs.unlinkSync(link);
    assert.throws(() => dev.initialise(cfg, pass, release));
    const backup = snapshot(home, id, env);
    assert(!fs.existsSync(cfg.data));
    const tar = path.join(backup, 'legacy-data.tar.gz');
    const restore = path.join(home, 'restored');
    fs.mkdirSync(restore);
    require('node:child_process').execFileSync('tar', ['-xzf', tar, '-C', restore]);
    const restored = path.join(restore, path.basename(legacy));
    assert.equal(fs.readFileSync(path.join(restored, 'db.json'), 'utf8'), original);
    assert.equal(
      fs.readFileSync(path.join(restored, 'security-events.jsonl'), 'utf8'),
      'synthetic history',
    );
    const added = path.join(legacy, 'new-attachment');
    fs.writeFileSync(added, 'added');
    assert.throws(() => dev.initialise(cfg, pass, release));
    fs.unlinkSync(added);
    const mtime = fs.statSync(db).mtime;
    fs.writeFileSync(db, '{"changed":true}');
    assert.throws(() => dev.initialise(cfg, pass, release));
    fs.writeFileSync(db, original);
    fs.utimesSync(db, mtime, mtime);
    const copy = fs.readFileSync(tar);
    fs.appendFileSync(tar, 'changed');
    assert.throws(() => dev.initialise(cfg, pass, release));
    fs.writeFileSync(tar, copy);
    assert(!fs.existsSync(cfg.data));
    dev.initialise(cfg, pass, release);
    dev.check(cfg);
    const child = dev.childSettings(cfg, '9010', 'a'.repeat(40));
    assert.equal(child.ETS_DATA_DIR, cfg.data);
    assert.equal(env.ETS_DATA_DIR, legacy);
    assert(!fs.readFileSync(path.join(cfg.data, 'db.json'), 'utf8').includes('legacy-project'));
    assert.equal(fs.readFileSync(db, 'utf8'), original);
  },
);
