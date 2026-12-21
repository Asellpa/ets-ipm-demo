import { PageBack, type LocalBack } from './components/page-back';
import Roadmap from './pages/Roadmap';
import AppNavigation from './components/AppNavigation';
import CapacityWarnings from './components/CapacityWarnings';
import { useAppearance } from './components/Appearance';
import AccountMenu from './components/AccountMenu';
import { isTaskAssignee } from './api';
import Clients from './pages/Clients';
import Checklists from './pages/Checklists';
import { useCallback, useEffect, useRef, useState } from 'react';
import { request, ApiError, type Session, type Project, type Task } from './api';
import About from './pages/About';
import { isOpenTask } from './project-utils';
import Users from './pages/Users';
import Reports from './pages/Reports';
import Team from './pages/Team';
import Audit from './pages/Audit';
import Resources from './pages/Resources';
import Projects from './pages/Projects';
import Tasks from './pages/Tasks';
import FeedbackRegister, { FeedbackButton } from './pages/Feedback';
import NotificationBell from './pages/Notifications';
import Roles from './pages/Roles';
import ProjectSettings from './pages/ProjectSettings';
type Page =
  | 'roadmap'
  | 'clients'
  | 'checklists'
  | 'settings'
  | 'about'
  | 'feedback'
  | 'tasks'
  | 'overview'
  | 'projects'
  | 'mywork'
  | 'resources'
  | 'team'
  | 'reports'
  | 'audit'
  | 'users'
  | 'roles';
const sections: { title: string; items: { id: Page; label: string; permission?: string }[] }[] = [
  {
    title: 'WORKSPACE',
    items: [
      { id: 'overview', label: 'Overview' },
      { id: 'mywork', label: 'My Work' },
      { id: 'roadmap', label: 'My roadmap' },
      { id: 'checklists', label: 'Shift Checklists' },
      { id: 'clients', label: 'Clients', permission: 'viewClients' },
      { id: 'projects', label: 'Project Register' },
      { id: 'tasks', label: 'Tasks & Departments' },
    ],
  },
  {
    title: 'RESOURCES',
    items: [
      { id: 'resources', label: 'Resource Planning', permission: 'viewCapacity' },
      { id: 'team', label: 'Team' },
    ],
  },
  {
    title: 'REPORTING',
    items: [
      { id: 'feedback', label: 'Feedback' },
      { id: 'reports', label: 'Reports', permission: 'viewReports' },
      { id: 'audit', label: 'Audit & History', permission: 'viewAudit' },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [
      { id: 'users', label: 'Manage Users', permission: 'manageUsers' },
      { id: 'roles', label: 'Role Management', permission: 'manageBusinessRoles' },
      { id: 'settings', label: 'Project Settings', permission: 'manageSettings' },
    ],
  },
  { title: 'HELP', items: [{ id: 'about', label: 'Help & guides' }] },
];
const labels = Object.fromEntries(sections.flatMap((s) => s.items.map((i) => [i.id, i.label])));

const isLeaf = (task: Task) => Number(task.level ?? 3) >= 3;
function Blank({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
function Login({ onLogin }: { onLogin: () => Promise<void> }) {
  const [user, setUser] = useState('');
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [supportReference, setSupportReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [authMode, setAuthMode] = useState('checking');
  useEffect(() => {
    request<{ mode: string }>('/auth/config')
      .then((c) => setAuthMode(c.mode))
      .catch(() => setAuthMode('local'));
  }, []);
  if (authMode === 'checking')
    return (
      <main className="login">
        <p>Checking sign-in…</p>
      </main>
    );
  if (authMode === 'proxy')
    return (
      <main className="login">
        <section className="login-card">
          <div className="brand">
            ETS <span>IPM</span>
          </div>
          <h1>Company sign-in</h1>
          <p>
            Use your company account. If access is denied, ask your administrator to check your
            account and email mapping.
          </p>
          <a className="button" href="/oauth2/start?rd=%2F">
            Continue with company account
          </a>
        </section>
      </main>
    );
  return (
    <main className="login">
      <form
        className="login-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          setSupportReference('');
          try {
            await request('/login', {
              method: 'POST',
              body: JSON.stringify({ user, id, password }),
            });
            await onLogin();
          } catch (err) {
            setError((err as Error).message);
            setSupportReference(err instanceof ApiError ? err.requestId || '' : '');
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="brand">
          ETS <span>IPM</span>
        </div>
        <h1>Welcome back</h1>
        <p>{import.meta.env.MODE === 'azure-dev'
          ? 'Azure DEV · Use synthetic data only. File uploads are disabled.'
          : 'Sign in to your project workspace.'}</p>
        <label>
          Username
          <input required value={user} onChange={(e) => setUser(e.target.value)} />
        </label>
        <label>
          User ID
          <input required value={id} onChange={(e) => setId(e.target.value)} />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {supportReference && <p className="field-help">Support reference: {supportReference}</p>}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}

function Overview({ data }: { data: Session }) {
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
          <Blank
            title="No projects yet"
            description="Your workspace is ready for its first project."
          />
        )}
      </div>
    </>
  );
}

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

export default function App() {
  const [data, setData] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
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
    let active = true;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const modal = document.querySelector('.project-popup[open]');
      const editing =
        modal?.contains(document.activeElement) &&
        document.activeElement?.matches('input,textarea,select');
      request<Session>('/bootstrap')
        .then((next) => {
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
        });
    }, 3000);
    return () => {
      active = false;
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
    />
  );
}

function Workspace({
  data,
  refresh,
  logout,
}: {
  data: Session;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}) {
  const [pages, setPages] = useState<Page[]>(['overview']);
  const access = scope(data);
  const [previousAccess, setPreviousAccess] = useState(access);
  const localBack = useRef<LocalBack | null>(null);
  const available = sections.map((section) => ({
    ...section,
    items: section.items.filter((item) =>
      item.id === 'roadmap'
        ? data.testRoadmap === true
        : !item.permission || Boolean(data.permissions[item.permission]),
    ),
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
  function canLeave() {
    return (
      !localBack.current?.blocked &&
      (!document.querySelector('[data-unsaved=true]') ||
        window.confirm('Discard unsaved changes before leaving this page?'))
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
        return import.meta.env.MODE !== 'azure-dev' && data.testRoadmap === true ? <Roadmap /> : null;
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
              <small>{import.meta.env.MODE === 'azure-dev'
                ? 'Azure DEV · Synthetic data only'
                : 'Integrated Project Management'}</small>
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
        <section className="content">
          {['tasks', 'audit', 'reports'].includes(page) && (
            <div className="permission-note" aria-label="Under construction">
              <strong>Under construction</strong>
              <p>
                This area is being redesigned. Existing tools remain available for demo testing.
              </p>
            </div>
          )}
          <PageBack.Provider value={localBack}>{content()}</PageBack.Provider>
        </section>
      </main>
    </div>
  );
}
