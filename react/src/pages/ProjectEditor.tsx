import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';
import { useLocalBack } from '../components/page-back';
import { localToday } from '../calendar';
import { type Project } from '../types/api';
import {
  compatibleWorkflows,
  eligibleTypes,
  type PreviewStep,
  type Template,
} from '../workflow-catalog';

function PreviewSteps({ steps, nested = false }: { steps: PreviewStep[]; nested?: boolean }) {
  return (
    <ol className="preview-steps" aria-label={nested ? undefined : 'Project stages'}>
      {steps.map((step, index) => {
        const label = (
          <>
            {step.name}
            {index > 0 && step.parallel && <small>Parallel</small>}
          </>
        );
        const children = step.children;
        return (
          <li key={index}>
            {children?.length ? (
              <details open>
                <summary>
                  {label}
                  <small>
                    {children.length} {children.length === 1 ? 'child' : 'children'}
                  </small>
                </summary>
                <PreviewSteps steps={children} nested />
              </details>
            ) : (
              label
            )}
          </li>
        );
      })}
    </ol>
  );
}

type Field = { key: string; label: string; kind?: 'date' | 'textarea' };
const fields: Field[] = [
  { key: 'client', label: 'Client / department' },
  { key: 'owner', label: 'Project owner' },
  { key: 'aircraft', label: 'Aircraft' },
  { key: 'registration', label: 'Registration' },
  { key: 'releaseType', label: 'Release type' },
  { key: 'sector', label: 'Sector' },
  { key: 'priority', label: 'Priority' },
  { key: 'status', label: 'Status' },
  { key: 'scope', label: 'Scope', kind: 'textarea' },
  { key: 'startDate', label: 'Start date', kind: 'date' },
  { key: 'edd', label: 'Expected delivery date', kind: 'date' },
  { key: 'requiredInputs', label: 'Required inputs', kind: 'textarea' },
  { key: 'deliverables', label: 'Deliverables', kind: 'textarea' },
  { key: 'clientFocal', label: 'Client focal point' },
  { key: 'doaFocal', label: 'DOA focal point' },
  { key: 'site', label: 'Site' },
  { key: 'sage', label: 'SAGE reference' },
  { key: 'nreStatus', label: 'NRE status' },
  { key: 'remarks', label: 'Remarks', kind: 'textarea' },
];
const pricingFields = [
  { key: 'rom', label: 'ROM / pricing' },
  { key: 'poStatus', label: 'PO status' },
  { key: 'negotiationNotes', label: 'Negotiation notes' },
  { key: 'offerDetails', label: 'Offer details' },
  { key: 'agreementDetails', label: 'Agreement details' },
] as const;
/**
 * Select a compatible workflow and named project lead, preview its permitted work, then create the versioned instance.
 */
export default function ProjectEditor({
  users,
  project,
  initialType,
  canCommercial,
  canEer,
  canViewCommercialFields,
  clients = [],
  onSaved,
  onCancel,
  onConfigure,
}: {
  users: { id: string; name: string }[];
  clients?: { id: string; name: string }[];
  project?: Project;
  initialType?: string;
  canCommercial: boolean;
  canEer: boolean;
  canViewCommercialFields?: boolean;
  onSaved: (project?: Project) => Promise<void>;
  onCancel: () => void;
  onConfigure?: () => void;
}) {
  const [catalog, setCatalog] = useState<{
    protocolVersion?: number;
    defaultManagerId?: string;
    projectTypes?: {
      id: string;
      name: string;
      kind: string;
      active: boolean;
      workflowId: string;
    }[];
    workflows: Template[];
    managers: { id: string; name: string }[];
  }>({ workflows: [], managers: [] });
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [workflowId, setWorkflowId] = useState(project?.workflowId || '');
  const [managerId, setManagerId] = useState(project?.managerId || '');
  const [supervisorId, setSupervisorId] = useState(project?.supervisorId || '');
  const initial =
    project?.projectTypeId ||
    project?.type ||
    initialType ||
    (canCommercial ? 'commercial' : 'internal_eer');
  const [type, setType] = useState(initial);
  const existing = Boolean(project);
  useEffect(() => {
    let active = true;
    request<typeof catalog>('/workflow-templates')
      .then((result) => {
        if (active) {
          if (result.protocolVersion !== 2)
            throw new Error(
              'The backend is older than this project form. Pull the latest code and restart the backend on port 5174 before creating a project.',
            );
          setCatalog(result);
          setLoaded(true);
          if (!existing) {
            const eligible = eligibleTypes(result.projectTypes || [], canCommercial, canEer);
            const selected = eligible.find((t) => t.id === initial) || eligible[0];
            setType(selected?.id || '');
            setWorkflowId(selected?.workflowId || '');
            setManagerId(result.defaultManagerId || '');
          }
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [existing, initial, canCommercial, canEer]);
  const projectTypes = project
    ? catalog.projectTypes || []
    : eligibleTypes(catalog.projectTypes || [], canCommercial, canEer);
  const selectedType = projectTypes.find((t) => t.id === type);
  const kind = selectedType?.kind || project?.type || type;
  const choices = compatibleWorkflows(catalog.workflows, kind);
  const selected = choices.find((w) => w.id === workflowId);
  const preview = selected?.preview;
  const validLead = Boolean(managerId || supervisorId);
  function leave(action: () => void) {
    if (!dirty || window.confirm('Discard unsaved project details?')) action();
  }
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {
      title: project?.title || '',
      stage: project?.stage || '',
    };
    for (const field of fields)
      initial[field.key] = String(
        (project as unknown as Record<string, unknown> | undefined)?.[field.key] ?? '',
      );
    if (!project) initial.startDate = localToday();
    for (const field of pricingFields)
      initial[field.key] = String(
        (project as unknown as { pricing?: Record<string, string> } | undefined)?.pricing?.[
          field.key
        ] ?? '',
      );
    return initial;
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useLocalBack(onCancel, { blocked: busy });
  const set = (key: string, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (values.startDate && values.edd && values.edd < values.startDate)
        throw new Error('Expected delivery date cannot precede start date');
      if (!loaded || (!selected && !project))
        throw new Error('Select an existing workflow before creating a project');
      if (!validLead) throw new Error('Assign a project manager or supervisor for parent sign-off');
      const payload: Record<string, string> = {
        type: kind,
        projectTypeId: type,
        ...(!project || !project.fieldAccess?.title || project.fieldAccess.title === 'edit'
          ? { title: values.title.trim() || 'Untitled project' }
          : {}),
        ...(!project
          ? { workflowId, managerId, supervisorId }
          : {
              ...(managerId !== project.managerId ? { managerId } : {}),
              ...(supervisorId !== project.supervisorId ? { supervisorId } : {}),
            }),
      };
      if (
        project &&
        project.workflowSchemaVersion !== 3 &&
        (canViewCommercialFields || kind !== 'commercial')
      )
        payload.stage = values.stage;
      for (const field of project && project.workflowSchemaVersion !== 3 ? fields : [])
        if (field.key !== 'status' || canViewCommercialFields || kind !== 'commercial')
          payload[field.key] = values[field.key] || '';
      if (
        project &&
        project.workflowSchemaVersion !== 3 &&
        kind === 'commercial' &&
        canViewCommercialFields
      )
        for (const field of pricingFields) payload[field.key] = values[field.key] || '';
      const result = await request<{ project: Project }>(
        project ? '/projects/' + encodeURIComponent(project.id) : '/projects',
        { method: project ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      );
      await onSaved(result.project);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="panel editor project-entry"
      data-unsaved={dirty || undefined}
      onChange={() => setDirty(true)}
      onSubmit={(e) => void submit(e)}
    >
      <h2>{project ? 'Edit project' : 'Create project'}</h2>
      <div className={project ? '' : 'project-entry-layout'}>
        <fieldset disabled={busy} className="project-inputs">
          <label className="record-name">
            Record name (optional)
            <input
              maxLength={200}
              disabled={!!project?.fieldAccess?.title && project.fieldAccess.title !== 'edit'}
              value={values.title}
              onChange={(e) => set('title', e.target.value)}
            />
          </label>
          <label>
            Project type
            <select
              aria-label="Project type"
              disabled={existing || !loaded}
              value={type}
              onChange={(e) => {
                const next = projectTypes.find((t) => t.id === e.target.value);
                setType(e.target.value);
                setWorkflowId(next?.workflowId || '');
              }}
            >
              {projectTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Workflow
            <select
              aria-label="Workflow"
              required
              disabled={existing || !loaded || !choices.length}
              value={selected || project ? workflowId : ''}
              onChange={(e) => setWorkflowId(e.target.value)}
            >
              {!selected && (
                <option value={project?.workflowId || ''}>
                  {!project
                    ? 'Select a workflow'
                    : project.workflowId
                      ? 'Saved project workflow'
                      : 'No workflow attached'}
                </option>
              )}
              {choices.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <p className="workflow-note">
            {loaded && !validLead
              ? 'Select a manager or supervisor to enable Save project.'
              : 'A named manager or supervisor signs off each parent stage.'}
          </p>
          <label>
            Project manager
            <select
              aria-label="Project manager"
              disabled={!loaded}
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {catalog.managers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Project supervisor
            <select
              aria-label="Project supervisor"
              disabled={!loaded}
              value={supervisorId}
              onChange={(e) => setSupervisorId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {catalog.managers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {loaded && !catalog.managers.length && (
            <p role="alert">Ask an administrator to add an eligible project lead.</p>
          )}
        </fieldset>
        {!project && selected && (
          <aside className="project-preview" aria-label="Workflow preview" aria-live="polite">
            <div className="workflow-heading">
              <h3>{selected.name}</h3>
              {selectedType?.workflowId === selected.id && (
                <span className="default-label">Type default</span>
              )}
            </div>
            {selected.description && <p className="workflow-note">{selected.description}</p>}
            {preview && (
              <>
                {preview.steps.length ? (
                  <PreviewSteps key={selected.id} steps={preview.steps} />
                ) : (
                  <p className="workflow-note">No stages are visible to you in this preview.</p>
                )}
                {preview.tasks || preview.departments ? (
                  <p className="project-workload">
                    {preview.departments} {preview.departments === 1 ? 'department' : 'departments'}{' '}
                    · {preview.tasks} unassigned {preview.tasks === 1 ? 'task' : 'tasks'}
                    {preview.hours > 0 &&
                      ' · ' + Number(preview.hours.toFixed(2)) + ' estimated hours'}
                  </p>
                ) : null}
              </>
            )}
            <p className="workflow-note">
              Choose Save project to open the workflow and fill in its fields.
            </p>
          </aside>
        )}
      </div>
      {project && project.workflowSchemaVersion !== 3 && (
        <>
          {' '}
          <label>
            Stage
            <input
              disabled={kind === 'commercial' && !canViewCommercialFields}
              value={values.stage}
              onChange={(e) => set('stage', e.target.value)}
            />
          </label>
          <h3>Project details</h3>
          {fields.map((field) => (
            <label key={field.key}>
              {field.label}
              {field.key === 'client' && kind === 'commercial' ? (
                <select value={values.client || ''} onChange={(e) => set('client', e.target.value)}>
                  <option value="">Select client…</option>
                  {values.client && !clients.some((c) => c.name === values.client) && (
                    <option disabled value={values.client}>
                      {values.client} (saved name)
                    </option>
                  )}
                  {clients.map((c) => (
                    <option key={c.id}>{c.name}</option>
                  ))}
                </select>
              ) : field.key === 'owner' ? (
                <select value={values.owner || ''} onChange={(e) => set('owner', e.target.value)}>
                  <option value="">Unassigned</option>
                  {values.owner && !users.some((u) => u.name === values.owner) && (
                    <option disabled value={values.owner}>
                      {values.owner} (unavailable)
                    </option>
                  )}
                  {users.map((u) => (
                    <option key={u.id} value={u.name}>
                      {u.name}
                    </option>
                  ))}
                </select>
              ) : field.kind === 'textarea' ? (
                <textarea
                  value={values[field.key] || ''}
                  onChange={(e) => set(field.key, e.target.value)}
                />
              ) : (
                <input
                  disabled={
                    field.key === 'status' && kind === 'commercial' && !canViewCommercialFields
                  }
                  type={field.kind === 'date' ? 'date' : 'text'}
                  min={
                    field.kind === 'date'
                      ? field.key === 'edd' && values.startDate
                        ? values.startDate
                        : '1900-01-01'
                      : undefined
                  }
                  max={field.kind === 'date' ? '2100-12-31' : undefined}
                  value={values[field.key] || ''}
                  onChange={(e) => set(field.key, e.target.value)}
                />
              )}
            </label>
          ))}
          {kind === 'commercial' && canViewCommercialFields && (
            <>
              <h3>Restricted commercial information</h3>
              {pricingFields.map((field) => (
                <label key={field.key}>
                  {field.label}
                  <textarea
                    value={values[field.key] || ''}
                    onChange={(e) => set(field.key, e.target.value)}
                  />
                </label>
              ))}
            </>
          )}
        </>
      )}
      {!project && loaded && (!projectTypes.length || !choices.length) && (
        <div role="alert">
          {!projectTypes.length
            ? 'No project types are available for your role.'
            : 'No active workflow matches this project type.'}
          {onConfigure && (
            <button type="button" onClick={onConfigure}>
              Configure workflows
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" disabled={busy} onClick={() => leave(onCancel)}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={busy || !loaded || (!project && (!selectedType || !selected)) || !validLead}
        >
          {busy ? 'Saving…' : 'Save project'}
        </button>
      </div>
    </form>
  );
}
