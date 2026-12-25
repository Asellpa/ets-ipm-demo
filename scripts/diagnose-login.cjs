// Read-only local JSON diagnostics. Never sends a login or changes account data.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const HELP = `Usage: node scripts/diagnose-login.cjs --user Stephan [--data-dir PATH]

Enter the existing password at the hidden prompt. Only match/no-match results
and non-secret account metadata are printed. Keep the running servers open.
The current JSON database and up to 100 recent local maintenance backups are
checked. No files, passwords, account state or login counters are changed.

--password-stdin accepts one password from stdin for controlled local automation.
Never put a password in command arguments, environment variables or chat.
This tool does not inspect PostgreSQL or recover the pre-reset credential.
`;
function options(argv) {
  const result = {
    user: 'Stephan',
    dataDir: process.env.ETS_DATA_DIR || path.join(__dirname, '../data'),
    stdin: false,
  };
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (seen.has(flag)) throw Error('Use each option only once.');
    seen.add(flag);
    if (flag === '--help') {
      result.help = true;
      continue;
    }
    if (flag === '--password-stdin') {
      result.stdin = true;
      continue;
    }
    if (!['--user', '--data-dir'].includes(flag) || !argv[i + 1] || argv[i + 1].startsWith('--'))
      throw Error('Invalid options. Use --help; never pass a password as an argument.');
    result[flag === '--user' ? 'user' : 'dataDir'] = argv[++i];
  }
  if (!result.user.trim()) throw Error('Choose the account username.');
  result.dataDir = path.resolve(result.dataDir);
  return result;
}
function passwordMatch(user, password) {
  if (
    typeof user.passwordSalt !== 'string' ||
    !user.passwordSalt ||
    typeof user.passwordHash !== 'string'
  )
    return 'missing credential';
  if (!/^[a-f0-9]{128}$/i.test(user.passwordHash) || user.passwordSalt.length > 256)
    return 'invalid credential format';
  const stored = Buffer.from(user.passwordHash, 'hex');
  const calculated = crypto.scryptSync(password, user.passwordSalt, 64);
  try {
    return crypto.timingSafeEqual(calculated, stored) ? 'matches' : 'does not match';
  } finally {
    calculated.fill(0);
    stored.fill(0);
  }
}
function discover(dataDir) {
  return fs
    .readdirSync(dataDir)
    .filter(
      (name) => name === 'db.json' || /^db\.json\.(?:backup-|before-project-clear-)/.test(name),
    )
    .map((name) => ({ name, stat: fs.lstatSync(path.join(dataDir, name)) }))
    .filter((item) => item.stat.isFile())
    .sort(
      (a, b) => (b.name === 'db.json') - (a.name === 'db.json') || b.stat.mtimeMs - a.stat.mtimeMs,
    );
}
function inspectFile(dataDir, item, username, password) {
  const base = { file: item.name, fileModifiedAt: item.stat.mtime.toISOString() };
  let db;
  try {
    db = JSON.parse(fs.readFileSync(path.join(dataDir, item.name), 'utf8'));
  } catch {
    return { ...base, status: 'unreadable JSON', accounts: [] };
  }
  if (!db || !Array.isArray(db.users))
    return { ...base, status: 'missing user collection', accounts: [] };
  const login = username.trim().toLowerCase();
  const matches = db.users.filter(
    (u) =>
      u &&
      typeof u === 'object' &&
      (String(u.username || '').toLowerCase() === login ||
        String(u.name || '').toLowerCase() === login),
  );
  const accounts = matches.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    userId: u.userId,
    active: u.active !== false,
    passwordCheck: passwordMatch(u, password),
    passwordChangedAt: u.passwordChangedAt || null,
    lastLoginAt: u.lastLoginAt || null,
  }));
  return {
    ...base,
    status:
      matches.length > 1
        ? 'multiple matching accounts'
        : matches.length
          ? 'account found'
          : 'account not found',
    accounts,
  };
}
function diagnose(dataDir, username, password) {
  const files = discover(dataDir),
    selected = [
      ...files.filter((item) => item.name === 'db.json'),
      ...files.filter((item) => item.name !== 'db.json').slice(0, 100),
    ];
  return {
    checkedAt: new Date().toISOString(),
    dataDirectory: path.resolve(dataDir),
    username,
    skippedOlderBackups: Math.max(0, files.length - selected.length),
    note: 'Read-only password verification. Hashes cannot be compared directly after a reset because each reset creates a new salt. Backups describe saved snapshots, not necessarily the state immediately before a failed login.',
    files: selected.map((item) => inspectFile(dataDir, item, username, password)),
  };
}
function hiddenPassword() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function')
    throw Error(
      'Run in an interactive terminal for hidden password entry, or use --password-stdin with a secure local input source.',
    );
  return new Promise((resolve, reject) => {
    let value = '',
      finished = false;
    const wasRaw = Boolean(process.stdin.isRaw);
    process.stdout.write('Existing password to check locally (hidden): ');
    const finish = (error) => {
      if (finished) return;
      finished = true;
      process.stdin.off('data', read);
      process.stdin.off('end', ended);
      process.stdin.setRawMode(wasRaw);
      process.stdin.pause();
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const ended = () => finish(Error('Password input ended; no records changed.'));
    function read(chunk) {
      for (const c of chunk.toString('utf8')) {
        if (c === '\u0003') {
          finish(Error('Cancelled; no records changed.'));
          return;
        }
        if (c === '\r' || c === '\n') {
          finish();
          return;
        }
        if (c === '\u007f' || c === '\b') value = Array.from(value).slice(0, -1).join('');
        else if (c >= ' ') value += c;
        if (Buffer.byteLength(value) > 4096) {
          finish(Error('Password input is too long.'));
          return;
        }
      }
    }
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', read);
    process.stdin.once('end', ended);
  });
}
async function main(argv = process.argv.slice(2)) {
  const opts = options(argv);
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_FILE
  )
    throw Error(
      'This diagnostic is for local JSON demos. It does not inspect a production/PostgreSQL account.',
    );
  const files = discover(opts.dataDir);
  if (!files.length)
    throw Error('No current JSON database or recognised local maintenance backups found.');
  let password = opts.stdin
    ? fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '')
    : await hiddenPassword();
  if (!password || Buffer.byteLength(password) > 4096)
    throw Error('Enter a non-empty password of at most 4096 bytes.');
  const result = diagnose(opts.dataDir, opts.user, password);
  password = '';
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
if (require.main === module)
  main().catch(() => {
    console.error(
      'Login diagnostic could not complete. Check the data directory, supported options and interactive input. Use --help. No records changed.',
    );
    process.exitCode = 1;
  });
module.exports = { options, passwordMatch, discover, diagnose, main };
