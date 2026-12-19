// Loaded solely by the local TEST backend. Keep the operator's plan separate
// from db.json, bootstrap, project exports and the browser build.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const starter = require('./roadmap-starter.cjs');

function permitted(db, user) {
  return (
    db.testInstance === true &&
    user.active === true &&
    user.id === 'test-admin' &&
    user.username === 'tester' &&
    user.userId === '9001' &&
    user.profileId === 'prof-app-admin'
  );
}

function validDate(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function valid(plan) {
  if (
    !plan ||
    Object.keys(plan).length !== 2 ||
    !Number.isSafeInteger(plan.revision) ||
    plan.revision < 0 ||
    !Array.isArray(plan.items) ||
    plan.items.length > 500
  )
    return false;
  const seen = new Set();
  for (const item of plan.items) {
    if (
      !item ||
      Object.keys(item).length !== 7 ||
      typeof item.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
      seen.has(item.id) ||
      typeof item.title !== 'string' ||
      !item.title.trim() ||
      item.title.length > 160 ||
      typeof item.notes !== 'string' ||
      item.notes.length > 3000 ||
      !['me', 'team', 'stephan'].includes(item.owner) ||
      !['todo', 'doing', 'blocked', 'done'].includes(item.status) ||
      !['P0', 'P1', 'P2'].includes(item.priority) ||
      !validDate(item.due)
    )
      return false;
    seen.add(item.id);
  }
  return true;
}

function fail(statusCode, message) {
  throw Object.assign(Error(message), { statusCode });
}

// The single TEST server serializes mutations. Check the version and replace
// the file synchronously, so two open tabs cannot silently overwrite edits.
function access(dir, update) {
  const file = path.join(dir, 'roadmap.json');
  let current;
  try {
    if (!fs.lstatSync(dir).isDirectory()) throw Error();
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error();
    current = stat ? JSON.parse(fs.readFileSync(file, 'utf8')) : { revision: 0, items: starter };
    if (!valid(current)) throw Error();
  } catch {
    fail(503, 'The saved roadmap could not be read. Check the TEST storage before trying again.');
  }
  if (update === undefined) return current;
  if (!valid(update)) fail(422, 'Check the roadmap fields and the limit of 500 items.');
  if (update.revision !== current.revision)
    fail(409, 'Your roadmap changed in another tab. Reload it before saving again.');
  const next = { revision: current.revision + 1, items: update.items };
  const temp = file + '.' + randomUUID();
  try {
    fs.writeFileSync(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(temp, file);
  } catch (error) {
    if (error.code !== 'EEXIST') fs.rmSync(temp, { force: true });
    fail(503, 'Your changes could not be saved. Check the TEST storage and try again.');
  }
  return next;
}

module.exports = { access, permitted };
