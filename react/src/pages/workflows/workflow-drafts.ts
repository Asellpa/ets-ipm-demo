import { type Workflow } from '../../types/workflow';

export function draftName(workflows: Workflow[], source?: Workflow) {
  if (!source) return '';
  const base = source.name + ' copy';
  let name = base;
  for (let n = 2; workflows.some((w) => w.name === name); n++) name = base + ' ' + n;
  return name;
}
