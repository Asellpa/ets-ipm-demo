import { useEffect, useRef, useState } from 'react';

type NavigationSection<Page extends string> = {
  title: string;
  items: { id: Page; label: string }[];
};

/**
 * Render the permitted sections with desktop scroll isolation and a compact mobile disclosure.
 * The caller decides whether unsaved edits allow navigation; focus moves only after it accepts.
 */
export default function AppNavigation<Page extends string>({
  sections,
  currentPage,
  onNavigate,
}: {
  sections: NavigationSection<Page>[];
  currentPage: Page;
  onNavigate: (page: Page) => boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !sidebar.current?.contains(event.target))
        setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [expanded]);

  return (
    <>
      <a className="skip-navigation" href="#main-content">
        Skip to content
      </a>
      <aside
        ref={sidebar}
        className={'sidebar' + (expanded ? ' navigation-expanded' : '')}
        aria-label="Main navigation"
      >
        <div className="sidebar-heading">
          <div className="brand">
            ETS <span>IPM</span>
          </div>
          <button
            ref={toggle}
            className="navigation-toggle"
            aria-label="Main menu"
            aria-controls="main-navigation"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Close menu' : 'Menu'}
          </button>
        </div>
        <div id="main-navigation" className="sidebar-links">
          {sections
            .filter((section) => section.items.length)
            .map((section) => (
              <nav key={section.title} aria-label={section.title}>
                <small>{section.title}</small>
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    className={currentPage === item.id ? 'current' : ''}
                    aria-current={currentPage === item.id ? 'page' : undefined}
                    onClick={() => {
                      if (!onNavigate(item.id)) return;
                      setExpanded(false);
                      window.scrollTo({ top: 0, behavior: 'instant' });
                      window.requestAnimationFrame(() =>
                        document.getElementById('page-heading')?.focus({ preventScroll: true }),
                      );
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            ))}
        </div>
      </aside>
    </>
  );
}
