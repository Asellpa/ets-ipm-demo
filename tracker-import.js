/** Interpret tracker rows consistently for validation and saving. Blank cells mean "not provided". */
function text(row, keys, fallback = '') {
  for (const key of keys) {
    const value = String(row[key] ?? '').trim();
    if (value) return value;
  }
  return fallback;
}
const level = (row) => Number(row.Level ?? row.level);
const wbsOf = (row) => String(row.WBS ?? row.wbs ?? '').trim();
/**
 * Internal records are recognised by their generated EER code or an explicit Type column.
 */
function projectType(row) {
  return /^EER-\d+$/i.test(wbsOf(row)) || /^internal([ _]eer)?$/i.test(text(row, ['Type', 'type']))
    ? 'internal_eer'
    : 'commercial';
}
function status(row) {
  return text(
    row,
    ['Status'],
    level(row) !== 1 ? 'To Do' : projectType(row) === 'commercial' ? 'RFQ' : 'In Progress',
  );
}
/**
 * Check rules that depend on other rows or existing records. Rows for existing records are skipped on import, so they pass.
 */
function error(db, rows, ps) {
  const projects = new Map(db.projects.map((p) => [String(p.wbs), p])),
    packages = new Set(
      rows
        .filter((r) => level(r) === 2)
        .map(wbsOf)
        .concat(db.tasks.filter((t) => Number(t.level) === 2).map((t) => String(t.wbs))),
    ),
    tasks = new Set(db.tasks.map((t) => String(t.wbs)));
  for (const [i, row] of rows.entries()) {
    const wbs = wbsOf(row),
      at = ' on row ' + (i + 2);
    if (level(row) === 1) {
      if (projects.has(wbs)) continue;
      if (status(row) === 'Completed' || text(row, ['Stage']) === 'Completed')
        return {
          status: 422,
          error:
            'A project cannot be imported as Completed. Import it as Ongoing, then complete and sign it off' +
            at,
        };
      const commercial = projectType(row) === 'commercial';
      if (commercial ? !ps.createCommercial : !ps.createEER)
        return {
          status: 403,
          error: (commercial ? 'Create Commercial' : 'Create EER') + ' permission required' + at,
        };
      continue;
    }
    if (tasks.has(wbs)) continue;
    const parent = wbs.split('.').slice(0, -1).join('.'),
      root = wbs.split('.')[0];
    if (parent !== root && (level(row) === 2 || !packages.has(parent)))
      return { status: 422, error: 'Unknown department ' + (parent || wbs) + at };
  }
  return null;
}
module.exports = { error, projectType, status, text };
