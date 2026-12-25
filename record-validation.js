const taskStatuses = new Set([
  'Not Started',
  'To Do',
  'Assigned',
  'Ongoing',
  'In Progress',
  'On Hold (Client)',
  'On Hold (DOA)',
  'On Hold (UAD)',
  'TL - Review',
  'DOA - Review',
  'Anticipating',
  'No-Go (Client)',
  'No-Go (DOA)',
  'Lost (DOA)',
  'Lost/Cancelled',
  'Completed',
  'Not Required',
]);
const excludedTaskStatuses = [
  'Not Required',
  'Lost/Cancelled',
  'No-Go (Client)',
  'No-Go (DOA)',
  'Lost (DOA)',
];
const projectStatuses = new Set([
  ...taskStatuses,
  'RFQ',
  'Awarded',
  'Escalated',
  'Raised',
  'Review',
  'Planning',
  'Sign-off',
]);
/**
 * Advance a persisted high-water mark so deleting a project cannot make its code available for accidental reuse.
 */
function nextProjectWbs(db, type) {
  db.projectSequences ||= {};
  const internal = type === 'internal_eer';
  const nums = db.projects
    .map((p) => String(p.wbs || ''))
    .filter((w) => (internal ? /^EER-\d+$/.test(w) : /^\d+$/.test(w)))
    .map((w) => Number(internal ? w.slice(4) : w));
  const n = Math.max(db.projectSequences[type] || 0, 0, ...nums) + 1;
  db.projectSequences[type] = n;
  return internal ? 'EER-' + String(n).padStart(3, '0') : String(n);
}
/**
 * Validate statuses at the API/import boundary rather than trusting the options rendered by the frontend.
 */
function statusError(value, type = 'task') {
  return typeof value === 'string' && (type === 'task' ? taskStatuses : projectStatuses).has(value)
    ? ''
    : 'Choose a valid ' + type + ' status';
}
const priorities = new Set(['High', 'Normal', 'Low', 'TBD']);
/**
 * Refuse structured values in text fields: the interface renders them directly, so one bad record could break every view.
 */
function textError(record, keys) {
  const bad = keys.find(
    (k) => record[k] != null && !['string', 'number', 'boolean'].includes(typeof record[k]),
  );
  return bad ? 'Enter plain text for ' + bad : '';
}
/**
 * Validate only values that change, so older records with retired values can still be edited.
 */
function projectError(patch, current = {}) {
  if (Object.hasOwn(patch, 'title') && patch.title !== current.title) {
    if (typeof patch.title !== 'string' || !patch.title.trim()) return 'Project name is required';
    if (patch.title.length > 200) return 'Project name must be at most 200 characters';
  }
  if (patch.priority && patch.priority !== current.priority && !priorities.has(patch.priority))
    return 'Choose a valid project priority';
  if (patch.stage && patch.stage !== current.stage && !projectStatuses.has(patch.stage))
    return 'Choose a valid project stage';
  return '';
}
module.exports = { excludedTaskStatuses, nextProjectWbs, projectError, statusError, textError };
