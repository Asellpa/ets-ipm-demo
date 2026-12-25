import { type Workflow } from '../../types/workflow';
import { normalizeWorkflow } from './workflow-model';

/**
 * Summarise a template's actual nodes, recurring work and defaults before the designer is opened.
 */
export function WorkflowSummary({ workflow }: { workflow: Workflow }) {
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
