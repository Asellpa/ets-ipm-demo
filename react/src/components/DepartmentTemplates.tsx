import type { DefaultTask, DepartmentTemplate } from '../types/department-templates';
import type { WorkflowProfile } from '../types/workflow';

/**
 * Edit recurring workflow department/task definitions. A default role limits eligibility; it does not choose a staff member.
 */
export default function DepartmentTemplates({
  value,
  onChange,
  profiles,
}: {
  value: DepartmentTemplate[];
  onChange: (value: DepartmentTemplate[]) => void;
  profiles: WorkflowProfile[];
}) {
  const roles = profiles.filter((p) => p.id !== 'prof-admin');
  const update = (index: number, change: Partial<DepartmentTemplate>) =>
    onChange(value.map((d, i) => (i === index ? { ...d, ...change } : d)));
  return (
    <fieldset>
      <legend>Default departments and tasks</legend>
      <div className="workflow-heading">
        <p className="workflow-note">
          New projects start with these tasks unassigned. A role guides assignment without granting
          access.
        </p>
        <button type="button" onClick={() => onChange([...value, { name: '', tasks: [] }])}>
          + Default department
        </button>
      </div>
      {value.map((d, i) => {
        const updateTask = (j: number, change: Partial<DefaultTask>) =>
          update(i, { tasks: d.tasks.map((task, k) => (k === j ? { ...task, ...change } : task)) });
        return (
          <section className="department-group" key={i}>
            <div className="department-row">
              <label>
                Department name
                <input
                  maxLength={120}
                  value={d.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  if (
                    !d.tasks.length ||
                    window.confirm('Remove this department and its default tasks from the draft?')
                  )
                    onChange(value.filter((_, j) => j !== i));
                }}
              >
                Remove default department
              </button>
            </div>
            {d.tasks.map((t, j) => (
              <div className="task-row" key={j}>
                <label>
                  Default task title
                  <input
                    maxLength={200}
                    value={t.title}
                    onChange={(e) => updateTask(j, { title: e.target.value })}
                  />
                </label>
                <label>
                  Estimated hours
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="0.25"
                    value={t.hours || ''}
                    placeholder="0"
                    onChange={(e) => updateTask(j, { hours: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Default role
                  <select
                    aria-label={'Default role for task ' + (j + 1) + ' in department ' + (i + 1)}
                    value={t.roleId}
                    onChange={(e) => updateTask(j, { roleId: e.target.value })}
                  >
                    <option value="">Unassigned role</option>
                    {roles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => update(i, { tasks: d.tasks.filter((_, k) => k !== j) })}
                >
                  Remove default task
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                update(i, { tasks: [...d.tasks, { title: '', hours: 0, roleId: '' }] })
              }
            >
              + Default task
            </button>
          </section>
        );
      })}
    </fieldset>
  );
}
