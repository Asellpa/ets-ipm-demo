import DepartmentTemplates, { type DepartmentTemplate } from '../components/DepartmentTemplates';
import { useState, useRef } from 'react';
import WorkflowFieldsEditor, { fieldsForNode, type ObjectField } from './WorkflowFieldsEditor';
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
export const standardStages = [
  'Overview',
  'Planning',
  'Implementation',
  'Review & Approval',
  'Delivery',
  'Closure',
];
const typeLabels: Record<string, string> = {
  stage: 'Stage',
  object: 'Object',
  taskgroup: 'Task Group',
  approval: 'Approval',
  signoff: 'Sign-off',
  decision: 'Decision',
  milestone: 'Milestone',
  notification: 'Notification',
};
const completionLabels: Record<string, string> = {
  manual: 'Manual completion',
  fields: 'Required fields completed',
  children: 'All child objects completed',
  tasks: 'All tasks completed',
  approval: 'Approval received',
  signoff: 'Sign-off received',
};
const kinds = Object.keys(typeLabels);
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
export default function WorkflowDesigner({
  workflow,
  onChange,
  profiles = [],
}: {
  workflow: Workflow;
  profiles?: WorkflowProfile[];
  onChange: (w: Workflow) => void;
}) {
  const [selected, setSelected] = useState(workflow.nodes?.[0]?.id || 'stage-0');
  const [error, setError] = useState('');
  const w = normalizeWorkflow(workflow),
    nodes = w.nodes!;
  const node = nodes.find((n) => n.id === selected);
  const inspector = useRef<HTMLElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const departmentEditor = useRef<HTMLDivElement>(null);
  function jump(target: HTMLElement | null) {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }
  const siblings = nodes.filter((n) => n.parent === node?.parent);
  const index = siblings.findIndex((n) => n.id === node?.id);
  const lastStage = node?.type === 'stage' && nodes.filter((n) => n.type === 'stage').length === 1;
  function showNode(id: string, focus = false) {
    setSelected(id);
    setError('');
    requestAnimationFrame(() => {
      const panel = inspector.current;
      if (!panel) return;
      panel.scrollTop = 0;
      if (focus) {
        const input = panel.querySelector('input');
        input?.focus({ preventScroll: true });
        input?.select();
      }
      if (focus || panel.getBoundingClientRect().top >= window.innerHeight)
        panel.scrollIntoView({ block: 'start' });
    });
  }
  function update(change: Partial<Node>) {
    if (!node) return;
    setError('');
    onChange({ ...w, nodes: nodes.map((n) => (n.id === node.id ? { ...n, ...change } : n)) });
  }
  function parentAllowed(id: string) {
    let cur = nodes.find((n) => n.id === id);
    const seen = new Set([node?.id]);
    while (cur) {
      if (seen.has(cur.id)) return false;
      seen.add(cur.id);
      cur = nodes.find((n) => n.id === cur?.parent);
    }
    return true;
  }
  function add(type: string, parent = selected) {
    const id = crypto.randomUUID();
    onChange({
      ...w,
      nodes: [
        ...nodes,
        {
          id,
          name: 'New ' + typeLabels[type],
          type,
          parent: type === 'stage' ? '' : parent,
          completion: 'manual',
          permissions: {},
        },
      ],
    });
    showNode(id, true);
  }
  function move(direction: number) {
    if (!node) return;
    const target = siblings[index + direction];
    if (!target) return;
    const next = [...nodes],
      a = next.findIndex((n) => n.id === node.id),
      b = next.findIndex((n) => n.id === target.id);
    [next[a], next[b]] = [next[b], next[a]];
    onChange({ ...w, nodes: next });
  }
  const positions = new Map<string, { x: number; y: number }>();
  // Derive every position from the hierarchy. Legacy saved coordinates can place
  // children above their parents or on top of newly inserted siblings.
  function place(n: Node, depth: number, y: number, seen: Set<string>): number {
    if (seen.has(n.id)) return y;
    seen.add(n.id);
    positions.set(n.id, { x: 28 + depth * 225, y });
    let nextRow = y;
    for (const child of nodes.filter((c) => c.parent === n.id))
      nextRow = place(child, depth + 1, nextRow, seen);
    return Math.max(y + 110, nextRow);
  }
  let nextRow = 18;
  const visited = new Set<string>();
  for (const n of nodes.filter((n) => !n.parent || !nodes.some((p) => p.id === n.parent)))
    nextRow = place(n, 0, nextRow, visited);
  for (const n of nodes) if (!visited.has(n.id)) nextRow = place(n, 0, nextRow, visited);
  const width = Math.max(280, ...Array.from(positions.values(), (p) => p.x + 230)),
    height = Math.max(300, ...Array.from(positions.values(), (p) => p.y + 130));
  return (
    <section className="visual-designer" aria-label={'Workflow designer: ' + w.name}>
      <aside className="designer-palette">
        <h3>Add to workflow</h3>
        {kinds.map((k, i) => (
          <button aria-label={'Add ' + k} type="button" key={k} onClick={() => add(k)}>
            <span>{['◆', '▣', '☷', '✓', '✎', '◇', '●', '◉'][i]}</span>
            {typeLabels[k]}
          </button>
        ))}
      </aside>
      <div className="designer-canvas" aria-label="Workflow nodes">
        <p className="workflow-note canvas-instructions">
          Stages start a new section. Other items go under{' '}
          <strong>{node?.name || 'the selected item'}</strong>.
        </p>
        <div style={{ width, height, position: 'relative' }}>
          <svg aria-hidden="true" width={width} height={height} className="node-connections">
            {nodes
              .filter((n) => n.parent && positions.has(n.parent))
              .map((n) => {
                const a = positions.get(n.parent)!,
                  b = positions.get(n.id)!;
                return (
                  <path
                    key={n.id}
                    d={`M ${a.x + 87.5} ${a.y + 72} C ${a.x + 87.5} ${a.y + 107}, ${b.x + 87.5} ${b.y - 35}, ${b.x + 87.5} ${b.y}`}
                  />
                );
              })}
          </svg>
          {nodes.map((n) => {
            const p = positions.get(n.id)!;
            return (
              <div
                key={n.id}
                className={'canvas-node ' + (selected === n.id ? 'active' : '')}
                style={{ left: p.x, top: p.y }}
              >
                <button
                  className="node-select"
                  aria-label={n.type + ': ' + n.name}
                  aria-pressed={selected === n.id}
                  onClick={() => showNode(n.id)}
                >
                  <small>
                    ◆ {typeLabels[n.type]}
                    {n.parallelWithPrevious ? ' · Parallel' : ''}
                  </small>
                  <strong title={n.name}>{n.name}</strong>
                  <small title={completionLabels[n.completion]}>
                    {completionLabels[n.completion] || n.completion}
                  </small>
                </button>
                <button
                  className="node-add"
                  aria-label={'Add child to ' + n.name}
                  onClick={() => add('object', n.id)}
                >
                  +
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <aside ref={inspector} className="designer-properties" tabIndex={-1}>
        <h3>Selected item</h3>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {node ? (
          <fieldset>
            <legend className="sr-only">Node properties</legend>
            <label>
              Name
              <input
                aria-label="Node name"
                required
                value={node.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label>
              Component type
              <select
                disabled={lastStage}
                value={node.type}
                onChange={(e) => update({ type: e.target.value })}
              >
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {typeLabels[k] || completionLabels[k] || k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Parent node
              <select value={node.parent} onChange={(e) => update({ parent: e.target.value })}>
                <option value="">Root level</option>
                {nodes
                  .filter((n) => parentAllowed(n.id))
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="move-actions">
              <button type="button" disabled={index <= 0} onClick={() => move(-1)}>
                Move earlier
              </button>
              <button
                type="button"
                disabled={index === siblings.length - 1}
                onClick={() => move(1)}
              >
                Move later
              </button>
            </div>
            <label>
              Object workspace
              <select
                aria-label="Object workspace"
                value={node.view || 'fields'}
                onChange={(e) => {
                  const view = e.target.value as Node['view'];
                  if (node.departments?.length && view !== 'departments') {
                    setError('Remove default departments before switching workspace.');
                    inspector.current?.scrollTo(0, 0);
                    return;
                  }
                  update({ view, ...(view !== 'departments' ? { departments: undefined } : {}) });
                }}
              >
                <option value="fields">Configured fields</option>
                <option
                  value="departments"
                  disabled={nodes.some((n) => n !== node && n.view === 'departments')}
                >
                  Departments &amp; tasks
                </option>
                <option
                  value="hours"
                  disabled={nodes.some((n) => n !== node && n.view === 'hours')}
                >
                  Dates &amp; hours
                </option>
              </select>
            </label>
            <div className="designer-jumps">
              {node.view === 'departments' && (
                <button type="button" onClick={() => jump(departmentEditor.current)}>
                  Edit default departments &amp; tasks ↓
                </button>
              )}
              <button type="button" onClick={() => jump(form.current)}>
                Edit fields ({fieldsForNode(node).length}) ↓
              </button>
            </div>
            <label>
              Completion rule
              <select
                value={node.completion}
                onChange={(e) => update({ completion: e.target.value })}
              >
                {['manual', 'fields', 'children', 'tasks', 'approval', 'signoff'].map((k) => (
                  <option key={k} value={k}>
                    {completionLabels[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Scheduling
              <select
                value={node.parallelWithPrevious ? 'parallel' : 'sequential'}
                onChange={(e) => update({ parallelWithPrevious: e.target.value === 'parallel' })}
              >
                <option value="sequential">After previous sibling group</option>
                <option value="parallel">Parallel with previous sibling</option>
              </select>
            </label>
            <p className="field-help">
              Parents wait for their children and tasks. Decisions are manual.
            </p>
            <details key={node.id} className="simple-tasks">
              <summary>Tasks without a department</summary>
              <label>
                Task templates (one title per line)
                <textarea
                  value={(node.taskTemplates || []).join('\n')}
                  onChange={(e) => update({ taskTemplates: e.target.value.split('\n') })}
                />
              </label>
              <p className="field-help">
                These tasks start unassigned, with no estimated hours. For estimates and roles, use
                Departments &amp; tasks.
              </p>
            </details>
            <p className="field-help">
              Manage role access in Project Settings → Field permissions.
            </p>
            <button
              className="danger"
              type="button"
              disabled={lastStage}
              onClick={() => {
                if (nodes.some((n) => n.parent === node.id)) {
                  setError('Move or remove child items first.');
                  inspector.current?.scrollTo(0, 0);
                  return;
                }
                if (
                  !window.confirm(
                    'Remove “' + node.name + '” and its settings from this workflow draft?',
                  )
                )
                  return;
                onChange({
                  ...w,
                  nodes: nodes.filter((n) => n.id !== node.id),
                  objects: w.objects.filter((o) => o.id !== node.id),
                });
                showNode(node.parent || nodes.find((n) => n.id !== node.id)!.id);
              }}
            >
              Remove item
            </button>
          </fieldset>
        ) : (
          <p>Select an item to edit.</p>
        )}
      </aside>
      {node?.view === 'departments' && (
        <div className="workflow-departments" ref={departmentEditor} tabIndex={-1}>
          <DepartmentTemplates
            profiles={profiles}
            value={node.departments || []}
            onChange={(departments) => update({ departments })}
          />
        </div>
      )}
      {node && (
        <div className="workflow-fields" ref={form} tabIndex={-1}>
          <WorkflowFieldsEditor
            key={node.id}
            name={node.name}
            fields={fieldsForNode(node)}
            parent={!node.parent || nodes.some((n) => n.parent === node.id)}
            onChange={(fields) => update({ fields, requiredFields: [] })}
          />
        </div>
      )}
    </section>
  );
}
