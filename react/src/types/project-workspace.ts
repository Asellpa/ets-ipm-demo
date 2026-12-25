/** Server-returned workflow-instance state and access flags used by the project workspace. */
import type { ObjectField } from './workflow-fields';

export type History = { action: string; comment: string; user: string; at: string };

export type WorkNode = {
  view?: 'fields' | 'departments' | 'hours';
  hours?: { estimate: number; actual: number };
  id: string;
  name: string;
  type: string;
  parent: string;
  completion: string;
  parallelWithPrevious: boolean;
  requiredFields: string[];
  fields: ObjectField[];
  requiresSignoff: boolean;
  signedOffBy?: string;
  signedOffAt?: string;
  status: string;
  values: Record<string, string>;
  completedBy?: string;
  completedAt?: string;
  decision?: string;
  notificationSentAt?: string;
  history: History[];
  blockers: string[];
  canEdit: boolean;
  canPlan?: boolean;
  canComplete: boolean;
  canReopen: boolean;
  tasks: string[];
};

export type Instance = {
  name: string;
  workflowId: string;
  version: string;
  revision: number;
  nodes: WorkNode[];
  completed: number;
  total: number;
  isComplete: boolean;
};
