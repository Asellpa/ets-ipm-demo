// Shown only when the TEST account has never saved a plan. An empty saved plan stays empty.
module.exports = [
  {
    id: 'demo-update',
    title: 'Verify the DEMO snapshot and update',
    notes:
      'Check the backup receipt before updating. Confirm projects, workflows and account access after restart.',
    owner: 'me',
    status: 'todo',
    priority: 'P0',
    due: '',
  },
  {
    id: 'hosting-checks',
    title: 'Check Windows and Cloudflare protection',
    notes:
      'Verify Defender, firewall, disk encryption and local listeners. Check approved access to both the app and API.',
    owner: 'me',
    status: 'todo',
    priority: 'P0',
    due: '',
  },
  {
    id: 'access-review',
    title: 'Finish role and field access checks',
    notes:
      'Check restricted fields, exports and account changes across Admin, lead, Tech Pub and engineer roles.',
    owner: 'team',
    status: 'doing',
    priority: 'P0',
    due: '',
  },
  {
    id: 'test-navigation',
    title: 'Try Back and the new sidebar in TEST',
    notes:
      'Check navigation, unsaved edits and scrolling on desktop and mobile before approving a DEMO release.',
    owner: 'me',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'test-roadmap',
    title: 'Check that my roadmap saves',
    notes:
      'Add a sample action with a due date. Change its status and reopen TEST to confirm it stayed saved.',
    owner: 'me',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'restore',
    title: 'Rehearse a restore from an encrypted backup',
    notes:
      'Use an independent off-device copy. Restore to a separate location and verify records, history and files.',
    owner: 'me',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'workflow-acceptance',
    title: 'Confirm one recurring workflow with Stephan',
    notes:
      'Agree on tasks, hours, eligible roles and dependencies. Check the project preview and named sign-off with sample data.',
    owner: 'stephan',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'reports',
    title: 'Agree on the essential reports',
    notes:
      'Select the metrics and date ranges Stephan needs. Compare filtered totals with exports.',
    owner: 'stephan',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'security',
    title: 'Complete browser and file security checks',
    notes:
      'Review imported content, rendering, attachment limits and scanning. Verify the headers delivered over HTTPS.',
    owner: 'team',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'task-journey',
    title: 'Simplify Tasks & Departments',
    notes:
      'Start from a project, remove repeated steps and protect unsaved task and profile edits.',
    owner: 'team',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'history',
    title: 'Make Audit & History easier to review',
    notes:
      'Show who changed each record, before and after values, filters and paging. Keep security events restricted.',
    owner: 'team',
    status: 'todo',
    priority: 'P1',
    due: '',
  },
  {
    id: 'delegation',
    title: 'Delegated Tech Pub user administration',
    notes:
      'Keep on hold pending Stephan’s agreement. No delegated permissions or approval process has been approved.',
    owner: 'stephan',
    status: 'blocked',
    priority: 'P2',
    due: '',
  },
  {
    id: 'workflow-test',
    title: 'Review workflow setup and project creation in TEST',
    notes:
      'Reviewed the TEST release with workflow duplication, archiving and a preview before project creation.',
    owner: 'me',
    status: 'done',
    priority: 'P1',
    due: '',
  },
  {
    id: 'auth-fixes',
    title: 'Retest account and session fixes',
    notes:
      'Isolated checks passed for account status validation, session revocation and removal of automatic credentials.',
    owner: 'team',
    status: 'done',
    priority: 'P0',
    due: '',
  },
];
