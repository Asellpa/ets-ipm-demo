/**
 * Present a consistent empty-state heading and explanation without imposing any navigation or data changes.
 */
export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
