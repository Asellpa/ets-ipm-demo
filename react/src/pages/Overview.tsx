import { EmptyState } from '../components/EmptyState';
import { isTaskAssignee } from '../lib/task-access';
import { isLeaf } from '../lib/task-selection';
import { isOpenTask } from '../project-utils';
import { type Project, type Session } from '../types/api';

/**
 * Summarise accessible project work using leaf-task and shared cancellation rules.
 */
export function Overview({ data }: { data: Session }) {
  const leaf = data.tasks.filter(isLeaf);
  const stats = [
    ['Projects', data.projects.length],
    ['Open Tasks', leaf.filter(isOpenTask).length],
    ['Completed Tasks', leaf.filter((t) => t.status === 'Completed').length],
    ['Assigned to Me', leaf.filter((t) => isTaskAssignee(t, data)).length],
  ];
  return (
    <>
      <div className="stats">
        {stats.map(([label, value]) => (
          <div className="stat" key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="panel">
        <h2>Active tasks and escalation flags</h2>
        {leaf.filter(isOpenTask).map((t) => (
          <p key={t.id}>
            {t.wbs} · {t.title} · {t.status} {t.flag && <span className="flag">{t.flag}</span>}
          </p>
        ))}
      </div>
      <div className="panel">
        <h2>Project portfolio</h2>
        {data.projects.length ? (
          data.projects.slice(0, 8).map((p: Project) => (
            <p key={p.id}>
              {p.wbs} · {p.title}
            </p>
          ))
        ) : (
          <EmptyState
            title="No projects yet"
            description="Your workspace is ready for its first project."
          />
        )}
      </div>
    </>
  );
}
