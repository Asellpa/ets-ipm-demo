import type { Config, Node, Workflow } from '../../types/workflow';

export const standardStages = [
  'Overview',
  'Planning',
  'Implementation',
  'Review & Approval',
  'Delivery',
  'Closure',
];

export const typeLabels: Record<string, string> = {
  stage: 'Stage',
  object: 'Object',
  taskgroup: 'Task Group',
  approval: 'Approval',
  signoff: 'Sign-off',
  decision: 'Decision',
  milestone: 'Milestone',
  notification: 'Notification',
};

export const completionLabels: Record<string, string> = {
  manual: 'Manual completion',
  fields: 'Required fields completed',
  children: 'All child objects completed',
  tasks: 'All tasks completed',
  approval: 'Approval received',
  signoff: 'Sign-off received',
};

export const kinds = Object.keys(typeLabels);

/**
 * Adapt supported catalogue shapes into editable nodes without writing to project instances.
 */
export function normalizeWorkflow(w: Workflow): Workflow {
  const nodes: Node[] = w.nodes?.length
    ? w.nodes.map((n) => ({
        ...n,
        view:
          n.view ||
          (['execution', 'phase-2'].includes(n.id)
            ? 'departments'
            : ['dates-hours', 'phase-1'].includes(n.id)
              ? 'hours'
              : 'fields'),
      }))
    : w.stages.map((name, i) => ({
        id: `stage-${i}`,
        name,
        type: 'stage',
        parent: '',
        completion: 'manual',
        permissions: {},
      }));
  for (const o of w.objects)
    if (!nodes.some((n) => n.id === o.id))
      nodes.push({
        id: o.id,
        name: o.name,
        type: 'object',
        parent: o.parent || nodes.find((n) => n.type === 'stage' && n.name === o.stage)?.id || '',
        completion: 'manual',
        permissions: o.permissions || {},
      });
  return { ...w, nodes };
}

/**
 * Derive the persisted catalogue representation from the draft nodes at the save boundary.
 */
export function serializeConfig(config: Config, saved: Config): Config {
  return {
    ...config,
    workflows: config.workflows.map((w) => {
      const before = saved.workflows.find((previous) => previous.id === w.id);
      // A rename or archive must not rebuild an untouched hierarchy.
      if (!w.nodes?.length || before?.nodes === w.nodes) return w;
      const nodes = w.nodes.map((n) => ({
        ...n,
        taskTemplates: n.taskTemplates?.map((t) => t.trim()).filter(Boolean),
      }));
      const stageOf = (n: Node): string => {
        const seen = new Set<string>();
        let current: Node | undefined = n;
        while (current && !seen.has(current.id)) {
          seen.add(current.id);
          if (current.type === 'stage') return current.name;
          current = nodes.find((x) => x.id === current?.parent);
        }
        return nodes.find((x) => x.type === 'stage')?.name || w.stages[0];
      };
      return {
        ...w,
        nodes,
        stages: nodes.filter((n) => n.type === 'stage').map((n) => n.name),
        objects: nodes
          .filter((n) => n.type !== 'stage')
          .map((n) => ({
            id: n.id,
            name: n.name,
            stage: stageOf(n),
            parent: nodes.some((x) => x.id === n.parent && x.type !== 'stage') ? n.parent : '',
            permissions: n.permissions,
          })),
      };
    }),
  };
}
