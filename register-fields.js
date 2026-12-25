/** Register column/action configuration and validation; display settings do not grant protected API access. */
const fields = [
  ['wbs', 'WBS'],
  ['title', 'Project'],
  ['client', 'Client'],
  ['aircraft', 'Aircraft'],
  ['registration', 'A/C Reg'],
  ['owner', 'Owner'],
  ['priority', 'Priority'],
  ['status', 'Status'],
  ['stage', 'Project stage'],
  ['workflow', 'Workflow phase'],
  ['progress', 'Task progress'],
  ['startDate', 'Start date'],
  ['edd', 'Expected delivery'],
  ['hours', 'Estimated / actual hours'],
  ['scope', 'Details'],
  ['releaseType', 'MRO Release'],
  ['doaScope', 'DOA Scope'],
  ['clientFocal', 'Client focal'],
  ['doaFocal', 'DOA focal'],
  ['customerSupport', 'Customer support'],
  ['programme', 'Programme'],
  ['site', 'Site'],
  ['sage', 'Sage'],
  ['nreStatus', 'NRE status'],
  ['remarks', 'Remarks'],
  ['rom', 'ROM'],
  ['poStatus', 'PO status'],
].map(([key, label]) => ({
  key,
  label,
  computed: ['wbs', 'workflow', 'progress', 'hours'].includes(key),
  restricted: ['rom', 'poStatus'].includes(key),
}));
const defaults = {
  actions: ['tasks', 'edit'],
  projectTypeOrder: ['all', 'commercial', 'eer'],
  columns: [
    'wbs',
    'title',
    'client',
    'aircraft',
    'owner',
    'priority',
    'status',
    'progress',
    'hours',
    'startDate',
    'edd',
  ],
  editable: ['client', 'owner', 'priority', 'status', 'startDate', 'edd'],
};
function error(c, typeIds) {
  if (
    c?.actions !== undefined &&
    (!Array.isArray(c.actions) ||
      new Set(c.actions).size !== c.actions.length ||
      c.actions.some((a) => !['tasks', 'edit'].includes(a)))
  )
    return 'Choose valid register actions';
  if (
    c?.projectTypeOrder !== undefined &&
    (!Array.isArray(c.projectTypeOrder) ||
      !c.projectTypeOrder.includes('all') ||
      !c.projectTypeOrder.includes('commercial') ||
      !c.projectTypeOrder.some((k) => ['eer', 'internal_eer'].includes(k)) ||
      new Set(c.projectTypeOrder.map((k) => (k === 'eer' ? 'internal_eer' : k))).size !==
        c.projectTypeOrder.length ||
      c.projectTypeOrder.some(
        (k) => !['all', 'eer', ...(typeIds || ['commercial', 'internal_eer'])].includes(k),
      ))
  )
    return 'Project tabs must include All projects and each default type once, with valid custom types';
  if (
    !c ||
    !Array.isArray(c.columns) ||
    !Array.isArray(c.editable) ||
    !c.columns.includes('title') ||
    new Set(c.columns).size !== c.columns.length ||
    c.columns.some((k) => !fields.some((f) => f.key === k)) ||
    c.editable.some(
      (k) => k === 'title' || !c.columns.includes(k) || fields.find((f) => f.key === k)?.computed,
    )
  )
    return 'Choose valid unique columns, keep Project visible, and make only visible data fields editable';
  return '';
}
module.exports = { fields, defaults, error };
