/** Editable catalogue schema, kept independent of React rendering and separate from saved runtime instance state. */
import { type DepartmentTemplate } from './department-templates';
import { type ObjectField } from './workflow-fields';

export type WorkflowProfile = { id: string; name: string };

export type Node = {
  departments?: DepartmentTemplate[];
  view?: 'fields' | 'departments' | 'hours';
  id: string;
  name: string;
  type: string;
  parent: string;
  completion: string;
  permissions: Record<string, string>;
  parallelWithPrevious?: boolean;
  requiredFields?: string[];
  fields?: ObjectField[];
  taskTemplates?: string[];
  x?: number;
  y?: number;
};

export type Workflow = {
  sourceWorkflowId?: string;
  archived?: boolean;
  id: string;
  name: string;
  projectType?: string;
  description?: string;
  stages: string[];
  objects: {
    id: string;
    name: string;
    stage: string;
    parent?: string;
    permissions?: Record<string, string>;
  }[];
  nodes?: Node[];
};

export type Config = {
  workflows: Workflow[];
  projectTypes: { id: string; name: string; workflowId: string }[];
  register: Record<string, unknown>;
  resource: Record<string, unknown>;
};
