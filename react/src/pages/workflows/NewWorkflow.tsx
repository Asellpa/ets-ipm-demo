import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type Workflow } from '../../types/workflow';
import { draftName } from './workflow-drafts';
import { standardStages } from './workflow-model';

/**
 * Create a local workflow draft or a deep copy; persistence occurs only when the catalogue is saved.
 */
export function NewWorkflow({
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
