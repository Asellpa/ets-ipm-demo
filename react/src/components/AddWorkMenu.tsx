import { useEffect, useRef } from 'react';

/**
 * Group task/department creation choices in a disclosure that dismisses with Escape or an outside pointer.
 */
export function AddWorkMenu({ onAdd }: { onAdd: (workPackage: boolean) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  function choose(workPackage: boolean) {
    if (menu.current) menu.current.open = false;
    onAdd(workPackage);
  }
  return (
    <details
      className="add-work-menu"
      ref={menu}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menu.current?.open) {
          event.preventDefault();
          menu.current.open = false;
          menu.current.querySelector('summary')?.focus();
        }
      }}
    >
      <summary role="button">
        + Add <span aria-hidden="true">▾</span>
      </summary>
      <div className="add-work-options">
        <button type="button" aria-label="New task" onClick={() => choose(false)}>
          <strong>Task</strong>
          <span>Assign and track an individual piece of work.</span>
        </button>
        <button type="button" aria-label="New department" onClick={() => choose(true)}>
          <strong>Department</strong>
          <span>Optional group for related tasks.</span>
        </button>
      </div>
    </details>
  );
}
