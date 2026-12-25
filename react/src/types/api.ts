/** Transport shapes shared by the frontend. These TypeScript declarations do not validate runtime API payloads. */
export type TimeEntry = {
  recordedBy?: string;
  approvalReason?: string;
  id: string;
  date: string;
  hours: number;
  description: string;
  user: string;
  userId?: string;
  revision?: number;
  corrections?: {
    id: string;
    from: { date: string; hours: number; description: string };
    to: { date: string; hours: number; description: string };
    reason: string;
    user: string;
    at: string;
  }[];
};

export type Session = {
  testRoadmap?: boolean;
  projectTypes?: import('./business-settings').ProjectType[];
  preferences?: { appearance: 'light' | 'dark' | 'system' };
  authMode?: 'local' | 'proxy';
  actorId?: string;
  clients?: { id: string; name: string }[];
  user: string;
  userId?: string;
  profile: string;
  permissions: Record<string, boolean>;
  projects: Project[];
  tasks: Task[];
  notifications: unknown[];
  audit: unknown[];
  comments: { id: string; taskId: string; text: string; user: string; ts: string }[];
  escalations: {
    id: string;
    taskId: string;
    type: string;
    reason: string;
    user: string;
    ts: string;
  }[];
  leave: { id: string; user: string; date: string; type: string; note?: string }[];
  settings: Record<string, unknown>;
  users: User[];
  projectLinks?: { id: string; projectId: string; linkedProjectId: string }[];
  workflowSummaries?: Record<
    string,
    { name: string; completed: number; total: number; isComplete: boolean; active: string[] }
  >;
};

export type Project = {
  projectTypeId?: string;
  clientId?: string;
  signedOffBy?: string;
  signedOffAt?: string;
  signoffComment?: string;
  fieldAccess?: Record<string, string>;
  id: string;
  wbs?: string;
  title: string;
  type: string;
  client?: string;
  owner?: string;
  status?: string;
  priority?: string;
  aircraft?: string;
  registration?: string;
  stage?: string;
  scope?: string;
  clientFocal?: string;
  doaFocal?: string;
  doaScope?: string;
  customerSupport?: string;
  programme?: string;
  site?: string;
  sage?: string;
  nreStatus?: string;
  remarks?: string;
  sector?: string;
  releaseType?: string;
  edd?: string;
  startDate?: string;
  pricing?: Record<string, string>;
  workflowId?: string;
  workflowVersion?: string;
  workflowSchemaVersion?: number;
  managerId?: string;
  supervisorId?: string;
};

export type Task = {
  zeroHoursVersion?: string;
  zeroHoursApproved?: boolean;
  zeroHoursApproval?: {
    approvedById: string;
    approvedBy: string;
    approvedAt: string;
    reason: string;
  };
  defaultRoleId?: string;
  defaultRoleName?: string;
  assigneeId?: string | null;
  id: string;
  wbs?: string;
  title: string;
  assignee?: string;
  status?: string;
  projectId: string;
  level?: number;
  mhEstimate?: number;
  mhActual?: number;
  startDate?: string;
  dueDate?: string;
  dependency?: string;
  flag?: string;
  flagReason?: string;
  remarks?: string;
  department?: string;
  parentWbs?: string;
  priority?: string;
  workflowNodeId?: string;
  plannedAllocations?: Record<string, number>;
  workflowPlanningAllowed?: boolean;
  actualOpeningBalance?: number;
  timeEntries?: TimeEntry[];
  workflowLocked?: boolean;
};

export type User = {
  profileDetails?: Record<string, string>;
  id: string;
  name: string;
  username?: string;
  userId?: string;
  profileId?: string;
  resourceEnabled?: boolean;
  active?: boolean;
  position?: string;
  email?: string;
  capacity?: number;
};
