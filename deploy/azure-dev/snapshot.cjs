// Private, on-host rollback copy for the first switch from a wwwroot deployment.
// This is not an off-site backup. Never export app secrets or console output.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { settings } = require('./launch.cjs');

function snapshot(home, id, env) {
  const config = settings(env, home);
  assert(/^ets-upload-[0-9a-f]{20}$/.test(id));
  const site = path.join(home, 'site');
  const root = path.join(site, 'wwwroot');
  const source = path.join(site, id + '.json');
  const dest = path.join(home, 'ets-backup-' + id.slice(11));
  const archive = path.join(dest, 'wwwroot.tar.gz');
  assert(!fs.existsSync(config.data) && !fs.existsSync(dest));
  assert(fs.realpathSync(root) === root && fs.lstatSync(root).isDirectory());
  assert(fs.lstatSync(path.join(root, 'server.js')).isFile());
  assert(fs.lstatSync(source).isFile());
  const saved = fs.readFileSync(source);
  const startup = JSON.parse(saved);
  assert(
    startup.linuxFxVersion?.toUpperCase() === 'NODE|24-LTS' && Object.hasOwn(startup, 'appCommandLine'),
  );
  const free = fs.statfsSync(home);
  const size = Number(execFileSync('du', ['-sb', root], { encoding: 'utf8' }).split(/\s/)[0]);
  assert(Number.isFinite(size) && free.bavail * free.bsize > size + 32 * 1024 * 1024);
  fs.mkdirSync(dest, { mode: 0o700 });
  fs.writeFileSync(path.join(dest, 'startup.json'), saved, { mode: 0o600, flag: 'wx', flush: true });
  const tar = (flags) =>
    execFileSync('tar', [flags, archive, '-C', site, 'wwwroot'], { stdio: 'ignore' });
  tar('-czf');
  tar('-dzf');
  assert(saved.equals(fs.readFileSync(path.join(dest, 'startup.json'))));
  const digest = createHash('sha256');
  const fd = fs.openSync(archive, 'r');
  try {
    const buffer = Buffer.alloc(65536);
    let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0)
      digest.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  fs.writeFileSync(
    path.join(dest, 'verified.json'),
    JSON.stringify({
      app: config.name,
      time: new Date().toISOString(),
      archiveSHA256: digest.digest('hex'),
      startupSHA256: createHash('sha256').update(saved).digest('hex'),
    }),
    { flag: 'wx', mode: 0o600, flush: true },
  );
  return dest;
}

if (require.main === module) {
  process.umask(0o077);
  try {
    console.log(
      'Verified wwwroot and startup snapshot:',
      snapshot('/home', process.argv[2], process.env),
    );
  } catch {
    console.error('Snapshot not verified. Leave the current startup command unchanged.');
    process.exitCode = 1;
  }
}
module.exports = snapshot;
