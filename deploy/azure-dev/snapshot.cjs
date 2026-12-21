// Private on-host rollback copy. Never log raw settings, records or file names.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { settings } = require('./launch.cjs');

function digest(file) {
  assert(fs.lstatSync(file).isFile());
  const hash = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(65536);
    let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function validateData(dir) {
  assert(fs.realpathSync(dir) === dir && fs.lstatSync(dir).isDirectory());
  assert(fs.lstatSync(path.join(dir, 'db.json')).isFile());
  // Reject links, sockets and other special files. Do not archive external targets.
  const paths = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((item) => {
    assert(item.isDirectory() || item.isFile());
    return path.relative(dir, path.join(item.parentPath, item.name));
  });
  // tar --compare covers archived entries. Also detect new files.
  return createHash('sha256').update(JSON.stringify(paths.sort())).digest('hex');
}

function tar(operation, archive, source) {
  execFileSync('tar', [operation, archive, '-C', path.dirname(source), '--', path.basename(source)], {
    stdio: 'ignore',
    env: { PATH: process.env.PATH },
  });
}

function snapshot(home, id, env) {
  const config = settings(env, home);
  assert(/^ets-upload-[0-9a-f]{20}$/.test(id));
  const site = path.join(home, 'site');
  const root = path.join(site, 'wwwroot');
  const source = path.join(site, id + '.json');
  const dest = path.join(home, 'ets-backup-' + id.slice(11));
  assert(!fs.existsSync(config.data) && !fs.existsSync(dest));
  assert(fs.realpathSync(root) === root && fs.lstatSync(root).isDirectory());
  assert(fs.lstatSync(path.join(root, 'server.js')).isFile());
  assert(fs.lstatSync(source).isFile());
  const saved = fs.readFileSync(source);
  const startup = JSON.parse(saved);
  assert(
    startup.linuxFxVersion?.toUpperCase() === 'NODE|24-LTS' && Object.hasOwn(startup, 'appCommandLine'),
  );
  const sets = [{ dir: root, file: 'wwwroot.tar.gz', key: 'archiveSHA256' }];
  const legacyIndex = config.legacy && validateData(config.legacy);
  if (config.legacy) {
    sets.push({ dir: config.legacy, file: 'legacy-data.tar.gz', key: 'legacySHA256' });
  }
  const free = fs.statfsSync(home);
  const size = sets.reduce(
    (sum, { dir }) =>
      sum +
      Number(
        execFileSync('du', ['-sb', '--', dir], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).split(/\s/)[0],
      ),
    0,
  );
  assert(Number.isFinite(size) && free.bavail * free.bsize > size + 32 * 1024 * 1024);

  // Publish the receipt and directory only after every source has passed comparison.
  // Keep incomplete backups separate so a retry cannot overwrite a prior copy.
  const staging = fs.mkdtempSync(dest + '.partial-');
  const options = { mode: 0o600, flag: 'wx', flush: true };
  const copy = path.join(staging, 'startup.json');
  fs.writeFileSync(copy, saved, options);
  const receipt = {
    app: config.name,
    time: new Date().toISOString(),
    startupSHA256: digest(copy),
    legacyDataDir: config.legacy,
    legacyIndex,
  };
  for (const { dir, file } of sets) tar('-czf', path.join(staging, file), dir);
  for (const { dir, file, key } of sets) {
    const archive = path.join(staging, file);
    tar('-dzf', archive, dir);
    receipt[key] = digest(archive);
  }
  if (config.legacy) assert(legacyIndex === validateData(config.legacy));
  assert(saved.equals(fs.readFileSync(copy)) && saved.equals(fs.readFileSync(source)));
  fs.writeFileSync(path.join(staging, 'verified.json'), JSON.stringify(receipt), options);
  assert(!fs.existsSync(dest));
  fs.renameSync(staging, dest);
  return dest;
}

// An existing Azure setting is permitted at first setup only with a matching,
// untampered snapshot. Recheck before writing, then run DEV independently.
function verifyLegacy(config, release) {
  const match = /^ets-dev-([a-f0-9]{20})(?:-v2)?$/.exec(path.basename(release));
  assert(match, 'Expected the staged release directory.');
  const dir = path.join(path.dirname(config.data), 'ets-backup-' + match[1]);
  assert(fs.realpathSync(dir) === dir);
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'verified.json'), 'utf8'));
  assert(receipt.app === config.name && receipt.legacyDataDir === config.legacy);
  assert(digest(path.join(dir, 'wwwroot.tar.gz')) === receipt.archiveSHA256);
  assert(digest(path.join(dir, 'startup.json')) === receipt.startupSHA256);
  const archive = path.join(dir, 'legacy-data.tar.gz');
  assert(digest(archive) === receipt.legacySHA256);
  assert(receipt.legacyIndex === validateData(config.legacy));
  tar('-dzf', archive, config.legacy);
}

if (require.main === module) {
  process.umask(0o077);
  try {
    const dest = snapshot('/home', process.argv[2], process.env);
    console.log(
      process.env.ETS_DATA_DIR
        ? 'Verified wwwroot, startup and legacy data snapshot:'
        : 'Verified wwwroot and startup snapshot:',
      dest,
    );
  } catch (e) {
    console.error(
      'Snapshot not verified. Leave the current startup command unchanged.',
      'Check code:',
      e.code || 'archive-comparison',
    );
    process.exitCode = 1;
  }
}
module.exports = snapshot;
module.exports.verifyLegacy = verifyLegacy;
