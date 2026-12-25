export const builtIn = new Set([
  'prof-admin',
  'prof-app-admin',
  'prof-senior',
  'prof-ltse',
  'prof-tse',
]);

export const groups = [
  {
    name: 'Clients & daily checklists',
    keys: [
      'viewClients',
      'manageClients',
      'manageClientContacts',
      'manageChecklists',
      'reviewChecklists',
    ],
  },
  {
    name: 'Projects & commercial access',
    keys: [
      'viewCommercial',
      'createCommercial',
      'viewCommercialFields',
      'viewRFQEngineering',
      'createEER',
      'editProjects',
      'deleteProjects',
    ],
  },
  {
    name: 'Tasks & engineering',
    keys: ['createTasks', 'assignTasks', 'updateActualMH', 'manageTime', 'raiseEscalations'],
  },
  {
    name: 'Resources',
    keys: ['viewCapacity', 'manageCalendar', 'manageLeave', 'manageTeam', 'manageCapacityWarnings'],
  },
  { name: 'Reporting & data', keys: ['viewReports', 'exportData', 'importData', 'viewAudit'] },
  {
    name: 'Administration',
    keys: ['manageSettings', 'manageUsers', 'manageRoles', 'manageBusinessRoles', 'manageFeedback'],
  },
];
