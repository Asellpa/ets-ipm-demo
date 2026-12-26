import { useEffect, useRef, useState, type ReactNode } from 'react';
import { request } from '../api';
import Progress from '../components/Progress';
import ProjectBusinessDetails from '../components/ProjectBusinessDetails';
import { ToneBadge } from '../components/ToneBadge';
import ToneSelect from '../components/ToneSelect';
import { projectStages, projectStatuses } from '../project-utils';
import { type Project, type Session } from '../types/api';
import { type WorkNode } from '../types/project-workspace';
import ProjectDepartments from './ProjectDepartments';
import ProjectWorkspace from './ProjectWorkspace';
/**
 * Host the project workspace in a native modal with expansion and explicit unsaved-change checks.
 * Only cancellation on this dialog closes it, so a cancelled nested file chooser cannot dismiss the project.
 */
export default function ProjectPopup({
  project,
  data,
  onClose,
  onRefresh,
}: {
  project: Project;
  data: Session;
  onClose: () => void;
  onRefresh: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [full, setFull] = useState(false);
  const [objectBusy, setObjectBusy] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false);
  const [actions, setActions] = useState(false);
  const [signComment, setSignComment] = useState('');
  const leaves = data.tasks.filter((t) => t.projectId === project.id && Number(t.level || 3) >= 3);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el?.close();
      document.body.style.overflow = old;
    };
  }, []);
  function close() {
    const unsaved =
      dirty.current || !!signComment.trim() || !!ref.current?.querySelector('[data-unsaved=true]');
    if (!busy && !objectBusy && (!unsaved || window.confirm('Discard unsaved project changes?')))
      onClose();
  }
  async function signoff() {
    setBusy(true);
    setError('');
    try {
      const { workflow } = await request<{ workflow: { revision: number } }>(
        '/projects/' + project.id + '/workflow',
      );
      await request('/projects/' + project.id + '/signoff', {
        method: 'POST',
        body: JSON.stringify({ comment: signComment, expectedRevision: workflow.revision }),
      });
      await onRefresh();
      setSignComment('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const canSetStage =
    project.type === 'commercial' &&
    !!data.permissions.editProjects &&
    !!data.permissions.viewCommercial &&
    !!data.permissions.viewCommercialFields &&
    (project.stage !== 'RFQ' || !!data.permissions.viewRFQEngineering);
  function handOver() {
    if (
      window.confirm(
        'Hand over ' +
          project.title +
          ' as Awarded? Its tasks and hours become visible to the engineers. Pricing stays restricted.',
      )
    )
      void mutate('/projects/' + project.id, { stage: 'Awarded' });
  }
  async function mutate(path: string, body: unknown, method = 'PATCH') {
    setBusy(true);
    setError('');
    try {
      await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      await onRefresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function renderTools(node: WorkNode, refresh: () => Promise<void>): ReactNode {
    if (node.view === 'departments')
      return <ProjectDepartments project={project} data={data} node={node} onRefresh={refresh} />;
    if (node.view === 'hours')
      return (
        <section className="project-hours" aria-label="Project hours">
          <h3>Project man-hours</h3>
          <p>
            {leaves.reduce((v, t) => v + Number(t.mhEstimate || 0), 0)} estimated ·{' '}
            {leaves.reduce((v, t) => v + Number(t.mhActual || 0), 0)} actual ·{' '}
            {leaves.reduce((v, t) => v + Number(t.mhActual || 0) - Number(t.mhEstimate || 0), 0)} h
            variance
          </p>
          <p className="muted">
            Plan allocations in Resource Planning. Record dated time in My Work or a linked task’s
            time log.
          </p>
        </section>
      );
    return null;
  }
  return (
    <dialog
      ref={ref}
      className={'project-popup ' + (full ? 'expanded' : '')}
      aria-label={'Project: ' + project.title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (actions) setActions(false);
        else close();
      }}
    >
      <header className="project-popup-header">
        <div>
          <small>PROJECT · WBS {project.wbs}</small>
          <h2>{project.title}</h2>
        </div>
        <div className="project-row-actions">
          <button onClick={() => setFull((v) => !v)}>{full ? 'Restore' : 'Expand'}</button>
          <button disabled={busy || objectBusy} aria-label="Close project" onClick={close}>
            ✕
          </button>
        </div>
        <div className="project-popup-meta">
          <label>
            Project status
            <ToneSelect
              kind={'status'}
              aria-label="Project status"
              disabled={
                busy ||
                objectBusy ||
                !data.permissions.editProjects ||
                (project.type === 'commercial' &&
                  (!data.permissions.viewCommercial ||
                    (project.stage === 'RFQ' && !data.permissions.viewRFQEngineering)))
              }
              value={project.status || 'Not Started'}
              onChange={(e) => {
                if (e.target.value === 'Completed') {
                  setActions(true);
                  setError('Complete final sign-off in Project Action.');
                } else void mutate('/projects/' + project.id, { status: e.target.value });
              }}
            >
              {[...new Set([...projectStatuses, project.status || 'Not Started'])].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </ToneSelect>
          </label>
          {project.type === 'commercial' &&
            (canSetStage ? (
              <label>
                Project stage
                <ToneSelect
                  kind={'status'}
                  aria-label="Project stage"
                  disabled={busy || objectBusy}
                  value={project.stage || ''}
                  onChange={(e) => {
                    if (e.target.value === 'Awarded' && project.stage === 'RFQ') handOver();
                    else void mutate('/projects/' + project.id, { stage: e.target.value });
                  }}
                >
                  {/* Completion needs final sign-off, so it is offered only when already set. */}
                  {[
                    ...new Set([
                      project.stage || '',
                      ...projectStages.filter((s) => s !== 'Completed'),
                    ]),
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s || 'Not set'}
                    </option>
                  ))}
                </ToneSelect>
              </label>
            ) : (
              <span>
                Stage: <ToneBadge value={project.stage || 'Not set'} kind="status" />
              </span>
            ))}
          {canSetStage && project.stage === 'RFQ' && (
            <button className="primary" disabled={busy || objectBusy} onClick={handOver}>
              Hand over as Awarded
            </button>
          )}
          <span>
            Priority: <ToneBadge value={project.priority || 'Normal'} kind="priority" />
          </span>
          <span>
            {project.client} {project.aircraft && '· ' + project.aircraft}
          </span>
        </div>
        <Progress tasks={leaves} />
      </header>
      <div className="project-popup-body">
        <ProjectBusinessDetails key={project.id} project={project} data={data} />
        {error && !actions && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <ProjectWorkspace
          embedded
          project={project}
          data={data}
          onBack={close}
          onRefresh={onRefresh}
          onDirtyChange={(v) => {
            dirty.current = v;
          }}
          onBusyChange={setObjectBusy}
          renderTools={renderTools}
        />
      </div>
      <footer>
        <div className="project-actions">
          <button
            type="button"
            className="project-action-trigger"
            disabled={busy || objectBusy}
            aria-expanded={actions}
            aria-controls="project-action-panel"
            onClick={() => setActions((v) => !v)}
          >
            Project Action
          </button>
          {actions && (
            <section
              id="project-action-panel"
              className="project-action-panel"
              aria-label="Project actions"
            >
              <div className="toolbar">
                <strong>Project Action</strong>
                <button
                  type="button"
                  aria-label="Close project actions"
                  onClick={() => setActions(false)}
                >
                  ✕
                </button>
              </div>
              <dl>
                <dt>Project manager</dt>
                <dd>{data.users.find((u) => u.id === project.managerId)?.name || 'Unassigned'}</dd>
                <dt>Supervisor</dt>
                <dd>
                  {data.users.find((u) => u.id === project.supervisorId)?.name || 'Unassigned'}
                </dd>
              </dl>
              <h3>Final project sign-off</h3>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <p className="muted">
                Complete and sign off every workflow object and finish all applicable tasks first.
                Only the assigned project manager or supervisor can sign off this project.
              </p>
              {project.signedOffBy ? (
                <p role="status">
                  Signed off by {project.signedOffBy} on{' '}
                  {new Date(project.signedOffAt!).toLocaleString()}.
                </p>
              ) : (
                <>
                  <label className="project-comment">
                    Project sign-off comment
                    <textarea
                      aria-label="Project sign-off comment"
                      value={signComment}
                      maxLength={3000}
                      disabled={
                        busy ||
                        ![project.managerId, project.supervisorId].includes(
                          data.users.find((u) => u.name === data.user)?.id || '',
                        )
                      }
                      onChange={(e) => setSignComment(e.target.value)}
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      objectBusy ||
                      !signComment.trim() ||
                      ![project.managerId, project.supervisorId].includes(
                        data.users.find((u) => u.name === data.user)?.id || '',
                      ) ||
                      !data.permissions.editProjects ||
                      !data.permissions.assignTasks ||
                      dirty.current ||
                      !data.workflowSummaries?.[project.id]?.isComplete ||
                      leaves.some(
                        (t) =>
                          ![
                            'Completed',
                            'Not Required',
                            'Lost/Cancelled',
                            'No-Go (Client)',
                            'No-Go (DOA)',
                            'Lost (DOA)',
                          ].includes(t.status || ''),
                      )
                    }
                    onClick={() => void signoff()}
                  >
                    Sign off project
                  </button>
                  {!data.workflowSummaries?.[project.id]?.isComplete && (
                    <p className="muted">Waiting for all workflow objects to be completed.</p>
                  )}
                </>
              )}
              {data.permissions.deleteProjects && (
                <button
                  className="danger"
                  disabled={busy || objectBusy}
                  onClick={async () => {
                    if (
                      window.confirm(
                        'Delete ' + project.title + ' and all its tasks? This cannot be undone.',
                      ) &&
                      (await mutate('/projects/' + project.id, undefined, 'DELETE'))
                    )
                      onClose();
                  }}
                >
                  Delete project
                </button>
              )}
            </section>
          )}
        </div>
        <button className="primary" disabled={busy || objectBusy} onClick={close}>
          Done
        </button>
      </footer>
    </dialog>
  );
}
