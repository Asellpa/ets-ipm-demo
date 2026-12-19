import { useLocalBack } from '../components/page-back';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../api';
import WorkflowDesigner, {
  normalizeWorkflow,
  serializeConfig,
  standardStages,
  type Config,
  type Workflow,
  type WorkflowProfile,
} from './WorkflowDesigner';

type Settings = {
  config: Config;
  version?: string;
  profiles?: WorkflowProfile[];
  types?: Config['projectTypes'];
};

function draftName(workflows: Workflow[], source?: Workflow) {
  if (!source) return '';
  const base = source.name + ' copy';
  let name = base;
  for (let n = 2; workflows.some((w) => w.name === name); n++) name = base + ' ' + n;
  return name;
}

function NewWorkflow({
  workflows,
  source,
  onCreate,
  onClose,
}: {
  workflows: Workflow[];
  source?: Workflow;
  onCreate: (workflow: Workflow) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(draftName(workflows, source));
  const [start, setStart] = useState(source ? 'copy-' + source.id : 'one');
  const [category, setCategory] = useState('');
  const base = workflows.find((w) => 'copy-' + w.id === start);
  const duplicate = workflows.some(
    (w) => w.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || duplicate) return;
    const workflow: Workflow = base
      ? {
          ...structuredClone(base),
          sourceWorkflowId: base.sourceWorkflowId || base.id,
        }
      : {
          projectType: category || undefined,
          id: '',
          name: '',
          stages: start === 'one' ? ['Overview'] : [...standardStages],
          objects: [],
        };
    onCreate({ ...workflow, id: crypto.randomUUID(), name: name.trim() });
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('input')?.select();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="new-workflow-heading"
      className="workflow-dialog"
      onCancel={onClose}
    >
      <form className="editor" onSubmit={create}>
        <h2 id="new-workflow-heading">{source ? 'Duplicate workflow' : 'Add workflow'}</h2>
        <label>
          Workflow name
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {duplicate && (
          <p className="error" role="alert">
            Choose a different workflow name.
          </p>
        )}
        <label>
          Start from
          <select value={start} onChange={(e) => setStart(e.target.value)}>
            <option value="one">One stage · Overview</option>
            <option value="standard">Standard six stages</option>
            <optgroup label="Copy a workflow">
              {workflows
                .filter((w) => !w.archived)
                .map((w) => (
                  <option key={w.id} value={'copy-' + w.id}>
                    {w.name}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        {!base && (
          <label>
            Available for
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Both access categories</option>
              <option value="commercial">Projects · commercial protection</option>
              <option value="internal_eer">Internal</option>
            </select>
          </label>
        )}
        <p className="workflow-note">
          {base
            ? 'Copies stages, fields, permissions, access category, departments and tasks. Project records and type defaults stay unchanged.'
            : 'Add fields, departments and tasks in the designer. Save when ready to use the workflow.'}
        </p>
        <div className="form-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!name.trim() || duplicate}>
            Continue to designer
          </button>
        </div>
      </form>
    </dialog>
  );
}

function WorkflowSummary({ workflow }: { workflow: Workflow }) {
  const nodes = normalizeWorkflow(workflow).nodes!;
  const steps = nodes.filter((n) => !n.parent);
  const departments = nodes.flatMap((n) => n.departments || []);
  const tasks =
    departments.reduce((n, d) => n + d.tasks.length, 0) +
    nodes.reduce((n, o) => n + (o.taskTemplates || []).filter((t) => t.trim()).length, 0);
  return (
    <>
      <ol className="workflow-sequence" aria-label="Project stages">
        {steps.map((n, i) => (
          <li key={n.id}>
            {i > 0 && (
              <span>
                {n.parallelWithPrevious ? (
                  <span
                    title="Runs in parallel with the previous stage"
                    aria-label="in parallel with"
                  >
                    +
                  </span>
                ) : (
                  '→'
                )}
              </span>
            )}
            {n.name}
          </li>
        ))}
      </ol>
      <p className="workflow-note">
        {workflow.projectType
          ? workflow.projectType === 'commercial'
            ? 'Commercial'
            : 'Internal'
          : 'Both categories'}{' '}
        · {nodes.length} {nodes.length === 1 ? 'page' : 'pages'} · {departments.length}{' '}
        {departments.length === 1 ? 'department' : 'departments'} · {tasks} default{' '}
        {tasks === 1 ? 'task' : 'tasks'}
      </p>
    </>
  );
}

export default function Configuration({ onDefaults }: { onDefaults: () => void }) {
  const [settings, setSettings] = useState<Settings>();
  const [config, setConfig] = useState<Config>();
  const [editing, setEditing] = useState('');
  const [creating, setCreating] = useState<Workflow | null>();
  const [archived, setArchived] = useState(false);
  const [blockedArchive, setBlockedArchive] = useState('');
  const [compatibility, setCompatibility] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = !!config && config !== settings?.config;
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await request<Settings>('/workflow-config');
        if (!active) return;
        if (!result.config)
          throw new Error('Workflow settings are unavailable. Refresh before editing.');
        if (!Array.isArray(result.profiles)) {
          setCompatibility(
            'The backend is running an older workflow API. Restart the updated backend to load all workflow settings.',
          );
          result.profiles = (
            await request<{ profiles: WorkflowProfile[] }>('/admin/profiles')
          ).profiles;
        }
        if (active) {
          setSettings(result);
          setConfig(result.config);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Returning to the library keeps its drafts and save controls mounted.
  useLocalBack(editing ? () => setEditing('') : undefined, { blocked: busy, keepDraft: true });

  if (!settings || !config)
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : (
      <p>Loading workflows…</p>
    );
  const workflows = config.workflows;
  const current = workflows.find((w) => w.id === editing);
  const types = settings.types || config.projectTypes;
  const archivedCount = workflows.filter((w) => w.archived).length;
  const profiles = settings.profiles || [];
  const saved = settings.config;
  function change(next: Workflow[]) {
    setConfig(
      next.length === saved.workflows.length && next.every((w, i) => w === saved.workflows[i])
        ? saved
        : { ...saved, workflows: next },
    );
    setMessage('');
    setError('');
  }
  function update(next: Workflow) {
    change(workflows.map((w) => (w.id === next.id ? next : w)));
  }
  function open(id: string) {
    setEditing(id);
    setBlockedArchive('');
    setError('');
    setMessage('');
    // Align the panel itself. A sticky toolbar can be visible while the name
    // and the beginning of the form are still behind it on small screens.
    requestAnimationFrame(() => {
      const panel = top.current?.parentElement;
      if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' });
    });
  }
  async function save() {
    if (!settings || !config || busy) return;
    if (!dirty) {
      setMessage('No changes to save.');
      return;
    }
    const changed = workflows.filter((w) => !saved.workflows.includes(w));
    if (
      changed.some(
        (w) =>
          !w.name.trim() ||
          workflows.some(
            (other) =>
              other !== w && w.name.trim().toLowerCase() === other.name.trim().toLowerCase(),
          ),
      )
    ) {
      setError('Give each workflow a unique name before saving.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = serializeConfig(config, saved);
      const response = await request<Settings>('/workflow-config', {
        method: 'PUT',
        body: JSON.stringify({ config: payload, expectedVersion: settings.version }),
      });
      const result = response.config ? response : await request<Settings>('/workflow-config');
      setSettings({ ...settings, ...result });
      setConfig(result.config);
      setMessage('Workflow configuration saved');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function discard() {
    if (!window.confirm('Discard all unsaved workflow changes?')) return;
    setConfig(saved);
    setArchived(false);
    open('');
  }
  return (
    <section className="panel workflow-settings" data-unsaved={dirty || undefined}>
      {compatibility && (
        <p className="permission-note" role="status">
          {compatibility}
        </p>
      )}
      <div ref={top} className={'workflow-top' + (current || dirty ? ' has-actions' : '')}>
        <div className="workflow-heading">
          {current ? (
            <button type="button" onClick={() => open('')}>
              ← Workflows
            </button>
          ) : (
            <h2>Workflow configuration</h2>
          )}
          <div className="workflow-actions">
            {dirty && (
              <>
                <span className="draft-label">Unsaved changes</span>
                <button disabled={busy} onClick={discard}>
                  Discard changes
                </button>
              </>
            )}
            {!current && !archived && (
              <button
                disabled={busy}
                className={dirty ? '' : 'primary'}
                onClick={() => setCreating(null)}
              >
                + Add workflow
              </button>
            )}
            {(current || dirty) && (
              <button
                className="primary"
                disabled={busy || !profiles.length || (!dirty && !compatibility)}
                onClick={() => void save()}
              >
                {busy ? 'Saving…' : 'Save workflows'}
              </button>
            )}
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="workflow-confirmation" role="status">
            {message}
          </p>
        )}
      </div>
      <fieldset className="workflow-body" disabled={busy}>
        {current ? (
          <>
            <div className="workflow-identity">
              <label>
                Workflow name
                <input
                  value={current.name}
                  onChange={(e) => update({ ...current, name: e.target.value })}
                />
              </label>
              <label>
                When to use it (optional)
                <input
                  placeholder="Shown when creating a project"
                  value={current.description || ''}
                  onChange={(e) => update({ ...current, description: e.target.value })}
                />
              </label>
            </div>
            <WorkflowDesigner
              key={current.id}
              workflow={current}
              onChange={update}
              profiles={profiles}
            />
          </>
        ) : (
          <>
            <p className="workflow-note">
              Set up stages, forms and recurring work once. Existing projects keep their saved
              workflow.
            </p>
            <div className="workflow-heading workflow-filters">
              <div className="tabs">
                <button
                  aria-pressed={!archived}
                  className={archived ? '' : 'selected'}
                  onClick={() => setArchived(false)}
                >
                  Active ({workflows.length - archivedCount})
                </button>
                <button
                  aria-pressed={archived}
                  className={archived ? 'selected' : ''}
                  onClick={() => {
                    setArchived(true);
                    setBlockedArchive('');
                  }}
                >
                  Archived ({archivedCount})
                </button>
              </div>
            </div>
            <div className="workflow-cards">
              {workflows
                .filter((w) => !!w.archived === archived)
                .map((w) => {
                  const defaults = types.filter((t) => t.workflowId === w.id);
                  const isDraft = !saved.workflows.some((s) => s.id === w.id);
                  return (
                    <article className="workflow-card" key={w.id}>
                      <div className="workflow-heading">
                        <h3>{w.name}</h3>
                        {isDraft ? (
                          <span className="draft-label">New draft</span>
                        ) : (
                          defaults.length > 0 && (
                            <span className="default-label">
                              Default for {defaults.map((t) => t.name).join(', ')}
                            </span>
                          )
                        )}
                      </div>
                      {w.description && <p className="workflow-note">{w.description}</p>}
                      <WorkflowSummary workflow={w} />
                      <div className="workflow-actions">
                        {archived ? (
                          <button
                            onClick={() => {
                              update({ ...w, archived: false });
                              setArchived(false);
                              setMessage(
                                'Save workflows to make “' + w.name + '” available again.',
                              );
                            }}
                          >
                            Restore
                          </button>
                        ) : (
                          <>
                            <button className="primary" onClick={() => open(w.id)}>
                              Open Designer
                            </button>
                            <button onClick={() => setCreating(w)}>Duplicate</button>
                            {isDraft ? (
                              <button
                                onClick={() => change(workflows.filter((other) => other !== w))}
                              >
                                Remove draft
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  if (defaults.length) {
                                    setBlockedArchive(w.id);
                                    return;
                                  }
                                  setBlockedArchive('');
                                  update({ ...w, archived: true });
                                  setMessage('Save workflows to archive “' + w.name + '”.');
                                }}
                              >
                                Archive
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      {blockedArchive === w.id && (
                        <div className="archive-guidance">
                          <p className="workflow-note">
                            Choose another default for {defaults.map((t) => t.name).join(', ')}{' '}
                            before archiving. {dirty && 'Save your changes first.'}
                          </p>
                          <div className="workflow-actions">
                            <button onClick={() => setBlockedArchive('')}>Cancel</button>
                            <button disabled={dirty} onClick={onDefaults}>
                              Change default
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
            </div>
            {archived && !archivedCount && <p className="workflow-note">No archived workflows.</p>}
            <p className="workflow-note">
              Archiving removes a workflow from new projects. You can restore it from Archived.
            </p>
          </>
        )}
      </fieldset>
      {creating !== undefined && (
        <NewWorkflow
          workflows={workflows}
          source={creating || undefined}
          onClose={() => setCreating(undefined)}
          onCreate={(next) => {
            change([...workflows, next]);
            setCreating(undefined);
            open(next.id);
          }}
        />
      )}
    </section>
  );
}
