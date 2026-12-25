import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, request } from './api';
import { labels, sections, visible } from './app/navigation';
import type { Page } from './app/navigation.types';
import AccountMenu from './components/AccountMenu';
import AppNavigation from './components/AppNavigation';
import { ErrorBoundary } from './components/ErrorBoundary';
import CapacityWarnings from './components/CapacityWarnings';
import { PageBack, type LocalBack } from './components/page-back';
import { useAppearance } from './hooks/useAppearance';
import About from './pages/About';
import Audit from './pages/Audit';
import Checklists from './pages/Checklists';
import Clients from './pages/Clients';
import FeedbackRegister from './pages/Feedback';
import { FeedbackButton } from './pages/feedback/FeedbackButton';
import { Login } from './pages/Login';
import NotificationBell from './pages/Notifications';
import { Overview } from './pages/Overview';
import Projects from './pages/Projects';
import ProjectSettings from './pages/ProjectSettings';
import Reports from './pages/Reports';
import Resources from './pages/Resources';
import Roadmap from './pages/Roadmap';
import Roles from './pages/Roles';
import Tasks from './pages/Tasks';
import Team from './pages/Team';
import Users from './pages/Users';
import { type Session } from './types/api';

// Navigation belongs to one signed-in identity and access scope. Polling may
// refresh records, but another user or a permission change starts a fresh stack.
function scope(data: Session) {
  return JSON.stringify([
    data.actorId,
    data.userId,
    data.profile,
    data.permissions,
    data.testRoadmap === true,
  ]);
}

/**
 * Assemble the signed-in shell from the role-filtered bootstrap response.
 * UI visibility is a convenience; every protected operation is authorised again by the API.
 */
export default function App() {
  const [data, setData] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const refresh = useCallback(async () => {
    const next = await request<Session>('/bootstrap');
    setData((previous) =>
      previous === next || JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
    );
  }, []);
  useEffect(() => {
    refresh()
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [refresh]);
  useAppearance(data?.preferences?.appearance || 'system');
  const signedIn = Boolean(data);
  useEffect(() => {
    if (!signedIn) return;
    let active = true,
      failures = 0;
    // Preserve a focused project draft during polling, but apply role changes and session revocation.
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const modal = document.querySelector('.project-popup[open]');
      const editing =
        modal?.contains(document.activeElement) &&
        document.activeElement?.matches('input,textarea,select');
      request<Session>('/bootstrap')
        .then((next) => {
          failures = 0;
          if (active) setStale(false);
          if (active)
            setData((previous) => {
              if (editing && previous && scope(previous) === scope(next)) return previous;
              return previous === next || JSON.stringify(previous) === JSON.stringify(next)
                ? previous
                : next;
            });
        })
        .catch((err) => {
          if (active && err instanceof ApiError && err.status === 401) setData(null);
          else if (active && ++failures >= 2) setStale(true);
        });
    }, 3000);
    return () => {
      active = false;
      setStale(false);
      window.clearInterval(timer);
    };
  }, [signedIn]);
  async function logout() {
    try {
      if (data?.authMode === 'proxy') {
        window.location.assign('/oauth2/sign_out?rd=%2F');
        return;
      }
      await request('/logout', { method: 'POST', body: '{}' });
    } finally {
      setData(null);
    }
  }
  if (loading) return <div className="loading">Loading ETS IPM…</div>;
  if (!data) return <Login onLogin={refresh} />;
  return (
    <Workspace
      key={JSON.stringify([data.actorId, data.userId])}
      data={data}
      refresh={refresh}
      logout={logout}
      stale={stale}
    />
  );
}

function Workspace({
  data,
  refresh,
  logout,
  stale,
}: {
  data: Session;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  stale: boolean;
}) {
  const [pages, setPages] = useState<Page[]>(['overview']);
  const access = scope(data);
  const [previousAccess, setPreviousAccess] = useState(access);
  const localBack = useRef<LocalBack | null>(null);
  const available = sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => visible(data, item)),
  }));
  const canOpen = (id: Page) =>
    available.some((section) => section.items.some((item) => item.id === id));
  const current = pages[pages.length - 1];
  const page = canOpen(current) ? current : 'overview';
  // Keep a permitted page (e.g. personal checklists after staff access ends).
  // Drop all prior destinations and remount its contents under the new permissions.
  if (previousAccess !== access) {
    setPreviousAccess(access);
    setPages(page === 'overview' ? ['overview'] : ['overview', page]);
  }
  const canGoBack = pages.length > 1;
  function focusPage() {
    window.requestAnimationFrame(() => {
      document
        .querySelector('#main-navigation [aria-current=page]')
        ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.getElementById('page-heading')?.focus({ preventScroll: true });
    });
  }
  // A save under way blocks Back, which closes the editor, but never the navigation menu.
  function canLeave() {
    return (
      !document.querySelector('[data-unsaved=true]') ||
      window.confirm('Discard unsaved changes before leaving this page?')
    );
  }
  function navigate(next: Page) {
    if (!canOpen(next)) return false;
    if (next !== page) {
      if (!canLeave()) return false;
      setPages([...pages, next]);
    }
    focusPage();
    return true;
  }
  function back() {
    if (!canGoBack) return;
    const detail = localBack.current;
    if (detail?.blocked || (!detail?.keepDraft && !canLeave())) return;
    if (detail) detail.close();
    else setPages(pages.slice(0, -1).filter(canOpen));
    focusPage();
  }

  function content() {
    switch (page) {
      case 'overview':
        return <Overview data={data} />;
      case 'roadmap':
        return data.testRoadmap === true ? <Roadmap /> : null;
      case 'clients':
        return <Clients data={data} onRefresh={refresh} />;
      case 'checklists':
        return (
          <>
            <CapacityWarnings embedded />
            <Checklists />
          </>
        );
      case 'projects':
        return (
          <Projects
            data={data}
            onRefresh={refresh}
            onConfigure={data.permissions.manageSettings ? () => navigate('settings') : undefined}
          />
        );
      case 'mywork':
        return (
          <div className="my-work-layout">
            <div className="my-work-tasks">
              <Tasks key="mywork" data={data} onRefresh={refresh} onlyMine />
            </div>
            <aside className="my-work-checklists" aria-label="My daily checklists">
              <CapacityWarnings embedded />
              <Checklists embedded onOpen={() => navigate('checklists')} />
            </aside>
          </div>
        );
      case 'tasks':
        return <Tasks key="alltasks" data={data} onRefresh={refresh} />;
      case 'users':
        return <Users data={data} onRefresh={refresh} />;
      case 'roles':
        return <Roles />;
      case 'settings':
        return <ProjectSettings />;
      case 'about':
        return <About />;
      case 'feedback':
        return <FeedbackRegister />;
      case 'reports':
        return <Reports data={data} onRefresh={refresh} />;
      case 'team':
        return <Team data={data} onRefresh={refresh} />;
      case 'audit':
        return <Audit data={data} />;
      case 'resources':
        return <Resources data={data} onRefresh={refresh} />;
    }
  }
  return (
    <div className="shell" key={access}>
      <AppNavigation sections={available} currentPage={page} onNavigate={navigate} />
      <main className="main" id="main-content" tabIndex={-1}>
        <header>
          <div className="page-heading-group">
            <button
              type="button"
              className="page-back"
              aria-label="Back"
              disabled={!canGoBack}
              title={canGoBack ? 'Back to the previous view' : 'No previous page'}
              onClick={back}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 12H5m6-6-6 6 6 6" />
              </svg>
              <span>Back</span>
            </button>
            <div>
              <small>Integrated Project Management</small>
              <h1 id="page-heading" tabIndex={-1}>
                {labels[page]}
              </h1>
            </div>
          </div>
          <div className="identity">
            <FeedbackButton page={labels[page]} />
            <NotificationBell data={data} onRefresh={refresh} />
            <AccountMenu data={data} onRefresh={refresh} onSignOut={logout} />
          </div>
        </header>
        {stale && (
          <p role="alert" className="error">
            Connection lost. The information on this page may be out of date, and changes may not
            save. Reconnecting…
          </p>
        )}
        <section className="content">
          <ErrorBoundary key={page}>
            {['tasks', 'audit', 'reports'].includes(page) && (
              <div className="permission-note" aria-label="Under construction">
                <strong>Under construction</strong>
                <p>
                  This area is being redesigned. Existing tools remain available for demo testing.
                </p>
              </div>
            )}
            <PageBack.Provider value={localBack}>{content()}</PageBack.Provider>
          </ErrorBoundary>
        </section>
      </main>
    </div>
  );
}
