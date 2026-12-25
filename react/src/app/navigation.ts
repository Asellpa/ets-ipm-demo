import { type Session } from '../types/api';
import type { Page } from './navigation.types';

export const sections: {
  title: string;
  items: { id: Page; label: string; permission?: string }[];
}[] = [
  {
    title: 'WORKSPACE',
    items: [
      { id: 'overview', label: 'Overview' },
      { id: 'mywork', label: 'My Work' },
      { id: 'roadmap', label: 'My roadmap' },
      { id: 'checklists', label: 'Shift Checklists' },
      { id: 'clients', label: 'Clients', permission: 'viewClients' },
      { id: 'projects', label: 'Project Register' },
      { id: 'tasks', label: 'Tasks & Departments' },
    ],
  },
  {
    title: 'RESOURCES',
    items: [
      { id: 'resources', label: 'Resource Planning', permission: 'viewCapacity' },
      { id: 'team', label: 'Team' },
    ],
  },
  {
    title: 'REPORTING',
    items: [
      { id: 'feedback', label: 'Feedback' },
      { id: 'reports', label: 'Reports', permission: 'viewReports' },
      { id: 'audit', label: 'Audit & History', permission: 'viewAudit' },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [
      { id: 'users', label: 'Manage Users', permission: 'manageUsers' },
      { id: 'roles', label: 'Role Management', permission: 'manageBusinessRoles' },
      { id: 'settings', label: 'Project Settings', permission: 'manageSettings' },
    ],
  },
  { title: 'HELP', items: [{ id: 'about', label: 'Help & guides' }] },
];

export const labels = Object.fromEntries(
  sections.flatMap((s) => s.items.map((i) => [i.id, i.label])),
);

/**
 * Filter navigation affordances only. This does not grant API, object or field access.
 * The roadmap exists only where the server reports a TEST workspace.
 */
export const visible = (session: Session, item: { id: Page; permission?: string }) =>
  item.id === 'roadmap'
    ? session.testRoadmap === true
    : !item.permission || Boolean(session.permissions[item.permission]);
