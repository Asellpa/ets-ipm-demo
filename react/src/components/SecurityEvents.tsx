import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';
type Account = {
  id?: string;
  username?: string;
  userId?: string;
  active?: boolean;
  profileId?: string;
};
type Event = {
  id: string;
  ts: string;
  type: string;
  outcome: string;
  reason?: string;
  httpStatus?: number;
  actor: Account | null;
  account: Account | null;
  previousAccount?: Account;
  changedFields?: string[];
  backendVersion: string;
  instanceId: string;
  requestId?: string;
  authMode: string;
  storageMode?: string;
  dataDirectory?: string;
};
type Result = {
  events: Event[];
  nextCursor: string | null;
  damagedEntries: number;
  available: boolean;
};
const names: Record<string, string> = {
  backend_started: 'Backend started',
  login: 'Sign-in',
  logout: 'Sign-out',
  account_created: 'Account created',
  account_updated: 'Account updated',
  account_offboarded: 'Account offboarded',
  password_reset: 'Password reset',
};
const reasons: Record<string, string> = {
  accepted: 'Accepted',
  invalid_password: 'Password did not match',
  credential_unavailable: 'Stored credential missing or invalid',
  unknown_account: 'Account not identified',
  user_id_mismatch: 'User ID did not match the account',
  inactive_account: 'Account inactive',
  rate_limited: 'Too many login attempts',
  origin_rejected: 'Request origin rejected',
  identity_managed_externally: 'Company identity manages sign-in',
  request_rejected: 'Request rejected',
  operation_failed: 'Operation failed',
  logging_unavailable: 'Security history unavailable',
};
const outcomes: Record<string, string> = {
  attempt: 'Requested',
  success: 'Succeeded',
  failure: 'Failed',
  blocked: 'Blocked',
};
const initial = { account: '', type: '', outcome: '', from: '', to: '' };
function person(value: Account | null) {
  return value
    ? `${value.username || value.id || 'Known account'}${value.userId ? ' (ID ' + value.userId + ')' : ''}`
    : 'Not authenticated';
}
/**
 * Page through private security events using UTC filters. The dedicated endpoint enforces Sysadmin access.
 */
export default function SecurityEvents() {
  const [draft, setDraft] = useState(initial),
    [filters, setFilters] = useState(initial),
    [cursor, setCursor] = useState(''),
    [history, setHistory] = useState<string[]>([]),
    [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    const params = new URLSearchParams({ limit: '50' });
    for (const key of ['account', 'type', 'outcome'] as const)
      if (filters[key]) params.set(key, filters[key]);
    if (filters.from) params.set('from', filters.from + 'T00:00:00.000Z');
    if (filters.to) {
      const end = new Date(filters.to + 'T00:00:00.000Z');
      end.setUTCDate(end.getUTCDate() + 1);
      params.set('to', end.toISOString());
    }
    if (cursor) params.set('cursor', cursor);
    request<Result>('/admin/security-events?' + params, { signal: controller.signal })
      .then((value) => {
        if (active) setResult(value);
      })
      .catch((err) => {
        if (active) {
          setResult(null);
          setError((err as Error).message);
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters, cursor, reload]);
  function apply(e: FormEvent) {
    e.preventDefault();
    setHistory([]);
    setCursor('');
    setFilters({ ...draft });
  }
  return (
    <section className="panel security-events" aria-label="Security event history">
      <div className="security-events-heading">
        <div>
          <h2>Security events</h2>
          <p>
            System Administrator only. Times and date filters use UTC. History starts when this
            update is installed.
          </p>
        </div>
        <button
          disabled={busy}
          onClick={() => {
            setCursor('');
            setHistory([]);
            setReload((v) => v + 1);
          }}
        >
          Refresh security events
        </button>
      </div>
      <form onSubmit={apply}>
        <div className="security-event-filters">
          <label>
            Account username or User ID
            <input
              value={draft.account}
              maxLength={160}
              onChange={(e) => setDraft({ ...draft, account: e.target.value })}
            />
          </label>
          <label>
            Event
            <select
              aria-label="Event"
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            >
              <option value="">All events</option>
              {Object.entries(names).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Outcome
            <select
              aria-label="Outcome"
              value={draft.outcome}
              onChange={(e) => setDraft({ ...draft, outcome: e.target.value })}
            >
              <option value="">All outcomes</option>
              {Object.entries(outcomes).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            From date (UTC)
            <input
              type="date"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label>
            To date (UTC)
            <input
              type="date"
              min={draft.from}
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
        </div>
        <div className="toolbar">
          <button disabled={busy}>Apply security filters</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(initial);
              setFilters(initial);
              setCursor('');
              setHistory([]);
            }}
          >
            Clear security filters
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && !result.available && (
        <p role="alert" className="error">
          Security-event writing is degraded. Check backend storage before further account changes.
        </p>
      )}
      {Boolean(result?.damagedEntries) && (
        <p role="alert" className="error">
          Some entries could not be read. Preserve the log and ask your maintainer to investigate.
        </p>
      )}
      {busy ? (
        <p role="status">Loading security events…</p>
      ) : (
        result && (
          <>
            <div className="security-events-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">When (UTC)</th>
                    <th scope="col">Event / result</th>
                    <th scope="col">Account</th>
                    <th scope="col">Performed by</th>
                    <th scope="col">Backend / details</th>
                  </tr>
                </thead>
                <tbody>
                  {result.events.map((event) => (
                    <tr key={event.id}>
                      <td>{event.ts.replace('T', ' ').replace('Z', ' UTC')}</td>
                      <td>
                        <strong>{names[event.type] || event.type}</strong>
                        <span className={'security-event-outcome security-event-' + event.outcome}>
                          {outcomes[event.outcome] || event.outcome}
                        </span>
                        {event.reason && (
                          <small>{reasons[event.reason] || 'Recorded result'}</small>
                        )}
                      </td>
                      <td>
                        {event.account
                          ? person(event.account)
                          : event.type === 'backend_started'
                            ? 'System'
                            : 'Unidentified account'}
                      </td>
                      <td>{event.type === 'backend_started' ? 'System' : person(event.actor)}</td>
                      <td>
                        <span>{event.backendVersion}</span>
                        <details>
                          <summary>Event details</summary>
                          <dl>
                            <dt>Event ID</dt>
                            <dd>{event.id}</dd>
                            {event.requestId && (
                              <>
                                <dt>Request ID</dt>
                                <dd>{event.requestId}</dd>
                              </>
                            )}
                            <dt>Backend instance</dt>
                            <dd>{event.instanceId}</dd>
                            <dt>Authentication</dt>
                            <dd>
                              {event.authMode === 'proxy' ? 'Company identity' : 'Local account'}
                            </dd>
                            {event.httpStatus && (
                              <>
                                <dt>HTTP status</dt>
                                <dd>{event.httpStatus}</dd>
                              </>
                            )}
                            {event.account?.id && (
                              <>
                                <dt>Account record ID</dt>
                                <dd>{event.account.id}</dd>
                              </>
                            )}
                            {event.previousAccount && (
                              <>
                                <dt>Account before request</dt>
                                <dd>
                                  {person(event.previousAccount)}
                                  {event.previousAccount.active === false ? ' · Inactive' : ''}
                                </dd>
                              </>
                            )}
                            {event.changedFields?.length ? (
                              <>
                                <dt>Changed fields</dt>
                                <dd>{event.changedFields.join(', ')}</dd>
                              </>
                            ) : null}
                            {event.storageMode && (
                              <>
                                <dt>Record storage</dt>
                                <dd>
                                  {event.storageMode === 'postgres' ? 'PostgreSQL' : 'Local JSON'}
                                </dd>
                              </>
                            )}
                            {event.dataDirectory && (
                              <>
                                <dt>Data directory</dt>
                                <dd>{event.dataDirectory}</dd>
                              </>
                            )}
                          </dl>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!result.events.length && (
              <p>
                No matching security events on this page.
                {result.nextCursor ? ' Older history is available.' : ''}
              </p>
            )}
            <div className="security-events-pagination">
              <span>
                {result.events.length} events on this page. Requested and completed events share a
                request ID.
              </span>
              <div>
                <button
                  disabled={!history.length}
                  onClick={() => {
                    setCursor(history[history.length - 1]);
                    setHistory(history.slice(0, -1));
                  }}
                >
                  Newer security events
                </button>
                <button
                  disabled={!result.nextCursor}
                  onClick={() => {
                    setHistory([...history, cursor]);
                    setCursor(result.nextCursor || '');
                  }}
                >
                  Older security events
                </button>
              </div>
            </div>
          </>
        )
      )}
      <p className="field-help">
        Unknown submitted text, passwords, hashes, session tokens and request bodies are not
        retained. A requested event records an attempt; only a succeeded event confirms the
        application accepted it. Routine demo cleanup retains this history.
      </p>
    </section>
  );
}
