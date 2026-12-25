import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';
import { useLocalBack } from '../components/page-back';
import { type Session, type User } from '../types/api';
import { type ProfileField } from '../types/business-settings';
import { ProfileFields } from './settings/ProfileFields';
type Draft = User & { password?: string };
/**
 * Maintain authorised account details and private profile values through administration endpoints.
 * Authentication fields and business metadata remain distinct even though they share this screen.
 */
export default function Users({
  data,
  onRefresh,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
}) {
  const [customFields, setCustomFields] = useState<ProfileField[]>([]);
  const [configureFields, setConfigureFields] = useState(false);
  const [authMode, setAuthMode] = useState('local');
  const [users, setUsers] = useState<User[]>([]);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [tab, setTab] = useState('active');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [result, fields] = await Promise.all([
      request<{ authMode?: string; users: User[]; profiles: { id: string; name: string }[] }>(
        '/admin/users',
      ),
      request<{ fields: ProfileField[] }>('/user-fields'),
    ]);
    setAuthMode(result.authMode || 'local');
    setUsers(result.users);
    setProfiles(result.profiles);
    setCustomFields(fields.fields);
  }, []);
  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, [load]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      await request('/admin/users' + (draft.id ? '/' + draft.id : ''), {
        method: draft.id ? 'PATCH' : 'POST',
        body: JSON.stringify(draft),
      });
      await load();
      await onRefresh();
      setDraft(null);
      setMessage('User saved');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function active(u: User) {
    if (u.active !== false && !window.confirm('Offboard ' + u.name + ' and disable access?'))
      return;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ openTasks?: number }>(
        '/admin/users/' + u.id + (u.active !== false ? '/offboard' : ''),
        {
          method: u.active !== false ? 'POST' : 'PATCH',
          body: JSON.stringify(
            u.active !== false ? { reason: 'Offboarded by administrator' } : { active: true },
          ),
        },
      );
      await load();
      await onRefresh();
      if (u.active !== false)
        setMessage(
          u.name +
            ' was offboarded.' +
            (result.openTasks
              ? ` ${result.openTasks} open ${result.openTasks === 1 ? 'task needs' : 'tasks need'} a new assignee; project leads have been notified.`
              : ''),
        );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const newUser: Draft = {
    id: '',
    name: '',
    username: '',
    userId: '',
    profileId: profiles.find((p) => p.id === 'prof-tse')?.id || profiles[0]?.id,
    email: '',
    position: '',
    capacity: 8,
    active: true,
    password: '',
  };
  const initial: Draft | undefined = draft?.id
    ? users.find((user) => user.id === draft.id)
    : newUser;
  const dirty =
    !!draft &&
    ((
      [
        'name',
        'username',
        'userId',
        'email',
        'position',
        'profileId',
        'capacity',
        'password',
      ] as const
    ).some((key) => (draft[key] ?? '') !== (initial?.[key] ?? '')) ||
      customFields.some(
        ({ id }) => (draft.profileDetails?.[id] || '') !== (initial?.profileDetails?.[id] || ''),
      ));
  function closeFields() {
    setConfigureFields(false);
    void load();
  }
  function cancelPassword() {
    setPassword('');
    setPasswordUser(null);
  }
  useLocalBack(
    configureFields
      ? closeFields
      : draft
        ? () => setDraft(null)
        : passwordUser
          ? cancelPassword
          : undefined,
    { blocked: busy },
  );
  if (configureFields)
    return (
      <>
        <button
          onClick={() => {
            if (
              document.querySelector('[data-unsaved=true]') &&
              !window.confirm('Discard unsaved profile field changes?')
            )
              return;
            closeFields();
          }}
        >
          ← Manage users
        </button>
        <ProfileFields />
      </>
    );
  return (
    <section className="panel">
      {!draft && !passwordUser && (
        <div className="toolbar">
          <button onClick={() => setConfigureFields(true)}>Configure profile fields</button>
          <button
            disabled={busy}
            onClick={() => {
              setDraft(newUser);
              setError('');
            }}
          >
            + New user
          </button>
          <div className="tabs">
            <button aria-pressed={tab === 'active'} onClick={() => setTab('active')}>
              Active Users ({users.filter((u) => u.active !== false).length})
            </button>
            <button aria-pressed={tab === 'inactive'} onClick={() => setTab('inactive')}>
              Offboarded / Inactive ({users.filter((u) => u.active === false).length})
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {draft ? (
        <form data-unsaved={dirty || undefined} className="editor" onSubmit={(e) => void save(e)}>
          <h2>{draft.id ? 'Edit user' : 'Create user'}</h2>
          {(['name', 'username', 'userId', 'email', 'position'] as const).map((k) => (
            <label key={k}>
              {
                {
                  name: 'Full name',
                  username: 'Username',
                  userId: 'User ID',
                  email: 'Email',
                  position: 'Position',
                }[k]
              }
              <input
                type={k === 'email' ? 'email' : 'text'}
                required={
                  ['name', 'username', 'userId'].includes(k) ||
                  (authMode === 'proxy' && k === 'email')
                }
                value={draft[k] || ''}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Role profile
            <select
              value={draft.profileId}
              onChange={(e) => setDraft({ ...draft, profileId: e.target.value })}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {draft.resourceEnabled !== false ? (
            <label>
              Daily capacity
              <input
                type="number"
                min="0.5"
                max="24"
                step="0.5"
                required
                value={draft.capacity}
                onChange={(e) => setDraft({ ...draft, capacity: Number(e.target.value) })}
              />
            </label>
          ) : (
            <p className="muted">Administration account · No manhour capacity</p>
          )}
          {!draft.id && authMode !== 'proxy' && (
            <label>
              Initial password
              <input
                required
                minLength={6}
                type="password"
                autoComplete="new-password"
                value={draft.password || ''}
                onChange={(e) => setDraft({ ...draft, password: e.target.value })}
              />
            </label>
          )}
          {customFields
            .filter((f) => f.active || draft.profileDetails?.[f.id])
            .map((f) => (
              <label key={f.id}>
                {f.label}
                {!f.active ? ' (archived)' : ''}
                <input
                  disabled={!f.active}
                  type={f.type === 'date' ? 'date' : 'text'}
                  value={draft.profileDetails?.[f.id] || ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      profileDetails: { ...draft.profileDetails, [f.id]: e.target.value },
                    })
                  }
                />
              </label>
            ))}
          <div className="form-actions">
            <button type="button" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              Save user
            </button>
          </div>
        </form>
      ) : !passwordUser ? (
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Username / ID</th>
              <th scope="col">Profile</th>
              <th scope="col">Position</th>
              <th scope="col">Daily capacity</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users
              .filter((u) => (tab === 'active' ? u.active !== false : u.active === false))
              .map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>
                    {u.username} / {u.userId}
                  </td>
                  <td>
                    {u.profileId === 'prof-admin'
                      ? 'System Administrator'
                      : profiles.find((p) => p.id === u.profileId)?.name}
                  </td>
                  <td>{u.position}</td>
                  <td>{u.resourceEnabled === false ? 'Not applicable' : u.capacity}</td>
                  <td>
                    {u.profileId === 'prof-admin' && data.profile !== 'System Administrator' ? (
                      <span className="muted">Protected account</span>
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            setDraft({ ...u });
                            setError('');
                          }}
                        >
                          Edit
                        </button>
                        {authMode !== 'proxy' && (
                          <button
                            onClick={() => {
                              setPasswordUser(u);
                              setPassword('');
                            }}
                          >
                            Reset password
                          </button>
                        )}
                        <button
                          disabled={busy || u.name === data.user}
                          onClick={() => void active(u)}
                        >
                          {u.active === false ? 'Activate' : 'Offboard'}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : null}
      {passwordUser && (
        <form
          data-unsaved={!!password || undefined}
          className="editor"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await request('/admin/users/' + passwordUser.id + '/password', {
                method: 'POST',
                body: JSON.stringify({ password }),
              });
              setPassword('');
              setPasswordUser(null);
              setMessage('Password reset; existing sessions revoked');
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Reset password for {passwordUser.name}</h3>
          <label>
            New password
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="form-actions">
            <button type="button" onClick={cancelPassword}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              Update password
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
