import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { request } from '../api';
import { type Project, type Session } from '../types/api';
import type { Instance, WorkNode } from '../types/project-workspace';
import { compatibleWorkflows, type Template } from '../workflow-catalog';
import { ObjectDetails } from './project-workspace/ObjectDetails';
import { ProjectSteps, StepLinks } from './ProjectSteps';

/**
 * Load one saved workflow instance and navigate its ordered objects without substituting the current template.
 */
export default function ProjectWorkspace({
  project,
  initialNodeId,
  embedded,
  data,
  onBack,
  onRefresh,
  onDirtyChange,
  onBusyChange,
  renderTools,
}: {
  project: Project;
  initialNodeId?: string;
  embedded?: boolean;
  data: Session;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  renderTools?: (node: WorkNode, refresh: () => Promise<void>) => ReactNode;
}) {
  const [instance, setInstance] = useState<Instance | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(initialNodeId || '');
  const layout = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const reportDirty = useCallback(
    (value: boolean) => {
      dirty.current = value;
      onDirtyChange?.(value);
    },
    [onDirtyChange],
  );
  function navigate(id: string) {
    if (busy || id === selected) return false;
    if (
      (dirty.current || layout.current?.querySelector('.project-object [data-unsaved=true]')) &&
      !window.confirm('Discard unsaved changes to this object?')
    )
      return false;
    reportDirty(false);
    setSelected(id);
    window.requestAnimationFrame(() => {
      const heading = layout.current?.querySelector<HTMLElement>('.project-object h2');
      heading?.focus({ preventScroll: true });
      const object = heading?.closest('.project-object');
      const body = object?.closest('.project-popup-body');
      if (body && object) {
        body.scrollTop += object.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
      }
    });
    return true;
  }
  const [error, setError] = useState('');
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [template, setTemplate] = useState('');
  const [canAttach, setCanAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  const load = useCallback(async () => {
    const result = await request<{ workflow: Instance | null; canAttach: boolean }>(
      '/projects/' + encodeURIComponent(project.id) + '/workflow',
    );
    setInstance((previous) =>
      (result.workflow?.revision || 0) < (previous?.revision || 0) ||
      JSON.stringify(previous) === JSON.stringify(result.workflow)
        ? previous
        : result.workflow,
    );
    setCanAttach(result.canAttach);
    setSelected((current) =>
      result.workflow?.nodes.some((n) => n.id === current)
        ? current
        : result.workflow?.nodes.find((n) => !n.parent)?.id || result.workflow?.nodes[0]?.id || '',
    );
    return result;
  }, [project.id]);
  useEffect(() => {
    let active = true;
    async function start() {
      try {
        const result = await load();
        if (!result.workflow && result.canAttach) {
          const catalog = await request<{ workflows: Template[] }>('/workflow-templates');
          if (active) setTemplates(compatibleWorkflows(catalog.workflows, project.type));
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void start();
    return () => {
      active = false;
    };
  }, [load, project.type]);
  const refresh = useCallback(async () => {
    await Promise.all([load(), onRefresh()]);
  }, [load, onRefresh]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const modal = document.querySelector('.project-popup[open]');
      if (
        modal?.contains(document.activeElement) &&
        document.activeElement?.matches('input,textarea,select')
      )
        return;
      void load().catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [load]);
  async function attach() {
    setBusy(true);
    setError('');
    try {
      await request('/projects/' + encodeURIComponent(project.id) + '/workflow', {
        method: 'POST',
        body: JSON.stringify({ workflowId: template }),
      });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const node = instance?.nodes.find((n) => n.id === selected);
  const person = (id?: string) => data.users.find((u) => u.id === id)?.name || 'Unassigned';
  return (
    <>
      {!embedded && (
        <>
          <div className="toolbar">
            <button onClick={onBack}>← Project register</button>
            <button
              disabled={busy}
              onClick={() => void refresh().catch((e) => setError((e as Error).message))}
            >
              Refresh project
            </button>
          </div>
          <section className={embedded ? 'embedded-project-summary' : 'panel project-summary'}>
            <div>
              <small>Project {project.wbs}</small>
              <h2>{project.title}</h2>
              <p>{project.client || 'Internal project'}</p>
            </div>
            <dl>
              <div>
                <dt>Project manager</dt>
                <dd>{person(project.managerId)}</dd>
              </div>
              <div>
                <dt>Supervisor</dt>
                <dd>{person(project.supervisorId)}</dd>
              </div>
              <div>
                <dt>Business status</dt>
                <dd>{project.stage}</dd>
              </div>
            </dl>
          </section>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading project workflow…</p>
      ) : !instance ? (
        error ? null : (
          <section className="panel">
            <h2>No workflow attached</h2>
            <p>
              This existing project has been preserved. Attach a workflow to begin tracking its
              objects; existing tasks remain available to link.
            </p>
            {canAttach && (
              <>
                <label>
                  Project workflow
                  <select
                    aria-label="Project workflow"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                  >
                    <option value="">Default for project type</option>
                    {templates.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={busy} onClick={() => void attach()}>
                  Attach workflow
                </button>
              </>
            )}
          </section>
        )
      ) : (
        <>
          <div className="project-workflow-layout" ref={layout}>
            <nav className="panel project-object-list" aria-label="Project workflow objects">
              <div className="workflow-nav-caption">
                <strong>{instance.name}</strong>
                <small>
                  {instance.isComplete
                    ? 'Workflow complete'
                    : instance.completed + ' / ' + instance.total + ' objects complete'}
                </small>
              </div>
              <ProjectSteps
                nodes={instance.nodes}
                selected={node}
                busy={busy}
                navigate={navigate}
              />
              <details className="workflow-version">
                <summary>Workflow version</summary>
                <p>{instance.version}</p>
                <p>
                  Object order, fields and access use this project’s saved configuration. Later
                  template edits apply to new projects.
                </p>
              </details>
            </nav>
            {node ? (
              <ObjectDetails
                key={node.id + ':' + node.status}
                node={node}
                instance={instance}
                project={project}
                data={data}
                onChange={refresh}
                onDirtyChange={reportDirty}
                onBusyChange={setBusy}
                links={
                  <StepLinks
                    nodes={instance.nodes}
                    selected={node}
                    busy={busy}
                    navigate={navigate}
                  />
                }
                tools={renderTools?.(node, refresh)}
              />
            ) : (
              <section className="panel">
                <p>No workflow objects are visible with your access profile.</p>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
