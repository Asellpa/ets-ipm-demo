// Offline recovery for the original TEST business Admin on the hosting laptop.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const SecurityEvents = require('../security-events');
const {
  promptTestPassword,
  readTestDatabase,
  testCredentials,
  testEndpoint,
} = require('./staging-data.cjs');

async function resetTestPassword(root, newPassword) {
  const data = path.join(root, '.ipm-test');
  const existing = readTestDatabase(data);
  if (!existing) throw Error('No existing TEST database. Check the TEST checkout.');
  const { db, file, original } = existing;
  const matches = Array.isArray(db.users)
    ? db.users.filter(
        (u) =>
          u?.id === 'test-admin' ||
          String(u?.username).toLowerCase() === 'tester' ||
          String(u?.userId) === '9001',
      )
    : [];
  const [user] = matches;
  if (
    matches.length !== 1 ||
    user.id !== 'test-admin' ||
    user.username !== 'tester' ||
    user.userId !== '9001' ||
    user.profileId !== 'prof-app-admin' ||
    (user.active !== undefined && user.active !== true)
  )
    throw Error('Expected the original active TEST Admin (tester / 9001).');

  const credentials = testCredentials(await newPassword());
  if (readTestDatabase(data)?.original !== original)
    throw Error('TEST records changed during password entry. Stop TEST and try again.');

  const log = SecurityEvents.create({ dataDir: data, version: require('../package.json').version });
  const history = fs.lstatSync(log.file, { throwIfNoEntry: false });
  if (history && (!history.isFile() || history.nlink !== 1))
    throw Error('TEST security history must be a private file without links.');
  const event = {
    type: 'password_reset',
    requestId: 'offline-test-' + randomUUID(),
    account: SecurityEvents.account(user),
  };
  await log.record({ ...event, outcome: 'attempt' });
  const temp = file + '.reset-' + randomUUID();
  try {
    Object.assign(user, credentials, { passwordChangedAt: new Date().toISOString() });
    fs.writeFileSync(temp, JSON.stringify(db, null, 2), { mode: 0o600, flag: 'wx', flush: true });
    if (readTestDatabase(data)?.original !== original)
      throw Error('TEST records changed during recovery. Stop TEST and try again.');
    fs.renameSync(temp, file);
  } catch (error) {
    if (error.code !== 'EEXIST') fs.rmSync(temp, { force: true });
    await log.record({ ...event, outcome: 'failure', reason: 'operation_failed' });
    throw error;
  }
  // A log failure after the rename must not tell the operator to retry a committed change.
  try {
    await log.record({
      ...event,
      outcome: 'success',
      changedFields: ['password'],
      reason: 'accepted',
    });
  } catch {
    console.error('Password saved, but the final TEST security event could not be written.');
  }
}

async function main() {
  if (process.argv.length !== 2)
    throw Error('Use the hidden prompt only. No arguments are accepted.');
  // Hold the same loopback port throughout recovery so TEST cannot start mid-prompt.
  const { port, host } = testEndpoint([]);
  const guard = net.createServer((socket) => socket.destroy());
  guard.listen(port, host);
  await once(guard, 'listening');
  try {
    await resetTestPassword(path.resolve(__dirname, '..'), promptTestPassword);
    console.log('TEST password updated for tester / 9001. Restart TEST to sign in.');
  } finally {
    guard.close();
  }
}

if (require.main === module)
  main().catch((error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? 'Port 5275 is busy. Stop only the TEST launcher before resetting its password.'
        : 'TEST password reset stopped. ' + error.message,
    );
    process.exitCode = 1;
  });

module.exports = { resetTestPassword };
