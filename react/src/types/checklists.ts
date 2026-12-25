/** Checklist templates, immutable run snapshots and scope-filtered catalogue response shapes. */
export type Item = { id: string; text: string; required: boolean };

export type Template = {
  assigned?: boolean;
  id: string;
  name: string;
  shift: 'morning' | 'end';
  roleIds: string[];
  active: boolean;
  revision: number;
  items: Item[];
};

export type Run = {
  id: string;
  templateId: string;
  templateRevision: number;
  name: string;
  shift: string;
  userId: string;
  user: string;
  date: string;
  timeZone: string;
  items: Item[];
  answers: Record<string, boolean>;
  notes: string;
  status: string;
  revision: number;
  submittedAt?: string;
  canEdit: boolean;
  canReopen: boolean;
  history: { action: string; at: string; user: string; reason?: string }[];
};

export type Catalog = {
  scope: string;
  people: { id: string; name: string }[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    hasPrevious: boolean;
    hasNext: boolean;
  };
  today: string;
  templates: Template[];
  runs: Run[];
  history: Run[];
  profiles: { id: string; name: string }[];
  canManage: boolean;
  canReview: boolean;
  userId: string;
};
