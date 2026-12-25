/** Administrative project-type and private staff-field definitions; neither is an authentication credential. */
export type ProjectType = {
  id: string;
  name: string;
  kind: 'commercial' | 'internal_eer';
  workflowId: string;
  active: boolean;
};

export type ProfileField = { id: string; label: string; type: 'text' | 'date'; active: boolean };
