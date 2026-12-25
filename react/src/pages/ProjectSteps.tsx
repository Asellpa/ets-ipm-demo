import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { WorkNode } from '../types/project-workspace';

type Selection = {
  nodes: WorkNode[];
  selected: WorkNode | undefined;
  busy: boolean;
  navigate: (id: string) => boolean;
};

// Only use the project's visible snapshot. Template edits and restricted nodes
// must not influence navigation, labels or progress.
export function ProjectSteps({ nodes, selected, busy, navigate }: Selection) {
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const current = useRef<HTMLButtonElement>(null);
  const prefix = useId();
  const children = new Map<string, WorkNode[]>();
  const index = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    const parent = n.parent || '';
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(n);
  }
  const ancestors = new Set<string>();
  let parent = selected?.parent;
  while (parent && !ancestors.has(parent)) {
    ancestors.add(parent);
    parent = index.get(parent)?.parent;
  }

  useLayoutEffect(() => {
    const row = current.current;
    const list = row?.closest('nav');
    if (!row || !list) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom + 6;
    else if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top + 6;
  }, [selected?.id]);

  function toggle(id: string, open: boolean) {
    // Never hide the current editor. Collapsing its parent uses the same
    // discard check as selecting the parent directly.
    if (open && ancestors.has(id) && !navigate(id)) return;
    const next = new Set(collapsed);
    if (open) next.add(id);
    else next.delete(id);
    setCollapsed(next);
  }

  function branch(items: WorkNode[]) {
    return (
      <ul className="object-tree">
        {items.map((item) => {
          const group = children.get(item.id);
          const active = selected?.id === item.id;
          const expanded = !collapsed.has(item.id) || ancestors.has(item.id);
          const summary = prefix + '-' + encodeURIComponent(item.id);
          return (
            <li key={item.id}>
              <div className="object-tree-row">
                <button
                  type="button"
                  ref={active ? current : undefined}
                  disabled={busy}
                  className={'step-open' + (active ? ' selected' : '')}
                  aria-label={item.name}
                  aria-describedby={summary}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => navigate(item.id)}
                >
                  <span>{item.name}</span>
                  <small id={summary}>
                    <i aria-hidden="true" data-state={item.status} />
                    {item.status}
                    {item.parallelWithPrevious && ' · Parallel'}
                    {group && (
                      <span className="child-progress">
                        {group.filter((n) => n.status === 'Completed').length}/{group.length}{' '}
                        {group.length === 1 ? 'child' : 'children'} complete
                      </span>
                    )}
                  </small>
                </button>
                {group && (
                  <button
                    type="button"
                    className="step-toggle"
                    disabled={busy}
                    aria-label={(expanded ? 'Collapse ' : 'Expand ') + item.name}
                    aria-expanded={expanded}
                    onClick={() => toggle(item.id, expanded)}
                  >
                    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                      <path
                        d="m6 8 4 4 4-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
              </div>
              {group && expanded && branch(group)}
            </li>
          );
        })}
      </ul>
    );
  }
  return branch(children.get('') || []);
}

export function StepLinks({ nodes, selected, busy, navigate }: Selection) {
  if (!selected) return null;
  const parent = nodes.find((n) => n.id === selected.parent);
  const child = nodes.find((n) => n.parent === selected.id && n.status === 'In progress');
  if (!parent && !child) return null;
  return (
    <div className="step-links">
      {parent && (
        <button type="button" disabled={busy} onClick={() => navigate(parent.id)}>
          <span aria-hidden="true">↑ </span>Parent · {parent.name}
        </button>
      )}
      {child && (
        <button type="button" disabled={busy} onClick={() => navigate(child.id)}>
          Open child · {child.name}
          <span aria-hidden="true"> →</span>
        </button>
      )}
    </div>
  );
}
