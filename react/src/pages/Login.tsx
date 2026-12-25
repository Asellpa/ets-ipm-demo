import { useEffect, useState } from 'react';
import { ApiError, request } from '../api';

/**
 * Choose the configured local/company sign-in flow and show a generic error with a sanitised support reference.
 */
export function Login({ onLogin }: { onLogin: () => Promise<void> }) {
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
        <p>Sign in to your project workspace.</p>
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
