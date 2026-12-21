// Build from committed source only. No checkout data, .env files, legacy UI,
// stale builds, test fixtures or node_modules enter the upload.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', 'HEAD').toString().trim();
if (git('status', '--porcelain', '--untracked-files=no').length)
  throw Error('Commit tracked changes before packaging.');
const out = path.resolve(process.argv[2] || path.join(root, 'azure-artifacts'));
const archive = path.join(out, 'ets-dev-' + revision.slice(0, 12) + '.tar.gz');
const scratch = fs.mkdtempSync(path.join(root, '.azure-build-'));
const runtime = [
  'assignment-policy',
  'auth-profiles',
  'capacity-planning',
  'capacity-warnings',
  'clients',
  'commercial-tracker-template',
  'demo-configuration',
  'department-actions',
  'field-access',
  'field-configuration',
  'financial-access',
  'object-attachments',
  'project-signoff',
  'record-validation',
  'register-fields',
  'request-security',
  'resource-policy',
  'security-events',
  'server',
  'shift-checklists',
  'task-completion-policy',
  'time-corrections',
  'work-date',
  'workflow-fields',
  'workflow-runtime',
]
  .map((name) => name + '.js')
  .concat(['production/config.cjs', 'production/files.cjs', 'production/postgres-store.cjs']);
try {
  const pkg = path.join(scratch, 'package');
  const frontend = path.join(scratch, 'react');
  fs.mkdirSync(pkg);
  fs.symlinkSync(path.join(root, 'react/node_modules'), path.join(scratch, 'node_modules'), 'dir');
  const src = git(
    'archive',
    revision,
    'react/src',
    'react/public/licenses/inter-OFL.txt',
    'react/index.html',
    'react/package.json',
    'react/tsconfig.json',
  );
  execFileSync('tar', ['-xf', '-', '-C', scratch], { input: src });
  const run = (bin, args) =>
    execFileSync(process.execPath, [path.join(root, 'react/node_modules', bin), ...args], {
      cwd: frontend,
      env: { PATH: process.env.PATH, NODE_ENV: 'production' },
      stdio: 'inherit',
    });
  run('typescript/bin/tsc', ['--noEmit']);
  // All configuration is local to this fresh tree. No development proxy or env files.
  run('vite/bin/vite.js', ['build', '--mode', 'azure-dev', '--logLevel', 'warn']);
  const dist = path.join(pkg, 'react', 'dist');
  fs.mkdirSync(path.dirname(dist));
  fs.renameSync(path.join(frontend, 'dist'), dist);
  const index = path.join(dist, 'index.html');
  const html = fs.readFileSync(index, 'utf8').replace('ETS IPM · Demo', 'ETS IPM · Azure DEV');
  if (!html.includes('ETS IPM · Azure DEV')) throw Error('Missing DEV title.');
  fs.writeFileSync(index, html);
  execFileSync('tar', ['-xf', '-', '-C', pkg], { input: git('archive', revision, ...runtime) });
  for (const file of [
    'deploy/azure-dev/launch.cjs',
    'deploy/azure-dev/snapshot.cjs',
    'scripts/hidden-password.cjs',
  ])
    fs.writeFileSync(path.join(pkg, path.basename(file)), git('show', revision + ':' + file));
  fs.writeFileSync(path.join(pkg, 'azure-dev-release.json'), JSON.stringify({ revision }));
  fs.mkdirSync(out, { recursive: true });
  const contents = execFileSync(
    'tar',
    [
      '--sort=name',
      '--mtime=@0',
      '--owner=0',
      '--group=0',
      '--numeric-owner',
      '--mode=u+rwX,go+rX,go-w',
      '-czf',
      '-',
      '-C',
      pkg,
      '.',
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  fs.writeFileSync(archive, contents);
  console.log(crypto.createHash('sha256').update(contents).digest('hex'), archive);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
