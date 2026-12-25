export type PreviewStep = {
  name: string;
  parallel: boolean;
  children?: PreviewStep[];
};

export type Template = {
  id: string;
  name: string;
  description?: string;
  projectType?: string;
  preview?: {
    steps: PreviewStep[];
    departments: number;
    tasks: number;
    hours: number;
  };
};

export function compatibleWorkflows(workflows: Template[], kind: string) {
  return workflows.filter((w) => !w.projectType || w.projectType === kind);
}

export function eligibleTypes<T extends { id: string; kind: string; active: boolean }>(
  types: T[],
  commercial: boolean,
  internal: boolean,
) {
  return types.filter(
    (t) => t.active !== false && ((t.kind || t.id) === 'commercial' ? commercial : internal),
  );
}
