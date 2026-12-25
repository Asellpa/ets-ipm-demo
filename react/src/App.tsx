import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from './api';
import { labels, sections, visible } from './app/navigation';
import type { Page } from './app/navigation.types';
import AccountMenu from './components/AccountMenu';
import AppNavigation from './components/AppNavigation';
import { EmptyState } from './components/EmptyState';
import { ErrorBoundary } from './components/ErrorBoundary';
import CapacityWarnings from './components/CapacityWarnings';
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
import Roles from './pages/Roles';
import Tasks from './pages/Tasks';
import Team from './pages/Team';
import Users from './pages/Users';
import { type Session } from './types/api';

/**
 * Assemble the signed-in shell from the role-filtered bootstrap response.
 * UI visibility is a convenience; every protected operation is authorised again by the API.
 */
export default function App() {
  const [data, setData] = useState<Session | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
            setData((previous) =>
              editing &&
              previous?.profile === next.profile &&
              JSON.stringify(previous.permissions) === JSON.stringify(next.permissions)
                ? previous
                : previous === next || JSON.stringify(previous) === JSON.stringify(next)
                  ? previous
                  : next,
            );
        })
        .catch((err) => {
          if (active && err instanceof ApiError && err.status === 401) {
            setData(null);
            setPage('overview');
          } else if (active && ++failures >= 2) setStale(true);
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
      setPage('overview');
    }
  }
  if (loading) return <div className="loading">Loading ETS IPM…</div>;
  if (!data) return <Login onLogin={refresh} />;
  const selected = sections.flatMap((s) => s.items).find((i) => i.id === page);
  const safePage = selected && visible(data, selected.permission) ? page : 'overview';
  return (
    <div
      className="shell"
      key={data.userId + ':' + data.profile + ':' + JSON.stringify(data.permissions)}
    >
      <AppNavigation
        sections={sections.map((section) => ({
          ...section,
          items: section.items.filter((item) => visible(data, item.permission)),
        }))}
        currentPage={safePage}
        onNavigate={(next) => {
          if (
            document.querySelector('[data-unsaved=true]') &&
            !window.confirm('Discard unsaved changes before leaving this page?')
          )
            return false;
          setPage(next);
          setError('');
          return true;
        }}
      />
      <main className="main" id="main-content" tabIndex={-1}>
        <header>
          <div>
            <small>Integrated Project Management</small>
            <h1 id="page-heading" tabIndex={-1}>
              {labels[safePage]}
            </h1>
          </div>
          <div className="identity">
            <FeedbackButton page={labels[safePage]} />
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
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <section className="content">
          <ErrorBoundary key={safePage}>
            {['tasks', 'audit', 'reports'].includes(safePage) && (
              <div className="permission-note" aria-label="Under construction">
                <strong>Under construction</strong>
                <p>
                  This area is being redesigned. Existing tools remain available for demo testing.
                </p>
              </div>
            )}
            {safePage === 'overview' ? (
              <Overview data={data} />
            ) : safePage === 'clients' ? (
              <Clients data={data} onRefresh={refresh} />
            ) : safePage === 'checklists' ? (
              <>
                <CapacityWarnings embedded />
                <Checklists
                  key={
                    data.userId +
                    ':' +
                    data.profile +
                    ':' +
                    Boolean(data.permissions.manageChecklists) +
                    ':' +
                    Boolean(data.permissions.reviewChecklists)
                  }
                />
              </>
            ) : safePage === 'projects' ? (
              <Projects
                data={data}
                onRefresh={refresh}
                onConfigure={
                  data.permissions.manageSettings ? () => setPage('settings') : undefined
                }
              />
            ) : safePage === 'mywork' ? (
              <div className="my-work-layout">
                <div className="my-work-tasks">
                  <Tasks key="mywork" data={data} onRefresh={refresh} onlyMine />
                </div>
                <aside className="my-work-checklists" aria-label="My daily checklists">
                  <CapacityWarnings embedded />
                  <Checklists
                    key={
                      data.userId +
                      ':' +
                      data.profile +
                      ':' +
                      Boolean(data.permissions.manageChecklists) +
                      ':' +
                      Boolean(data.permissions.reviewChecklists)
                    }
                    embedded
                    onOpen={() => {
                      if (
                        document.querySelector('[data-unsaved=true]') &&
                        !window.confirm('Discard unsaved changes before opening checklists?')
                      )
                        return;
                      setPage('checklists');
                    }}
                  />
                </aside>
              </div>
            ) : safePage === 'tasks' ? (
              <Tasks key="alltasks" data={data} onRefresh={refresh} />
            ) : safePage === 'users' ? (
              <Users data={data} onRefresh={refresh} />
            ) : safePage === 'roles' ? (
              <Roles />
            ) : safePage === 'settings' ? (
              <ProjectSettings />
            ) : safePage === 'about' ? (
              <About />
            ) : safePage === 'feedback' ? (
              <FeedbackRegister />
            ) : safePage === 'reports' ? (
              <Reports data={data} onRefresh={refresh} />
            ) : safePage === 'team' ? (
              <Team data={data} onRefresh={refresh} />
            ) : safePage === 'audit' ? (
              <Audit data={data} />
            ) : safePage === 'resources' ? (
              <Resources data={data} onRefresh={refresh} />
            ) : (
              <div className="panel">
                <EmptyState
                  title="Migration in progress"
                  description="This area is unavailable. Contact your administrator if you need access."
                />
              </div>
            )}
          </ErrorBoundary>
        </section>
      </main>
    </div>
  );
}
