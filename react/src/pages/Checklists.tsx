import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { useLocalBack } from '../components/page-back';
import type { Catalog, Template } from '../types/checklists';
import { starters } from './checklists/checklist-defaults';
import { RunForm } from './checklists/RunForm';

/**
 * Keep personal, history, reviewer and template scopes distinct.
 * Request sequencing prevents a late response from restoring a previous scope or overwriting a newer selection.
 */
export default function Checklists({
  embedded = false,
  onOpen,
}: {
  embedded?: boolean;
  onOpen?: () => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [tab, setTab] = useState('mine'),
    [editing, setEditing] = useState<Template | null>(null),
    [lines, setLines] = useState(''),
    [draftItems, setDraftItems] = useState<{ text: string; required: boolean }[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  useLocalBack(editing ? () => setEditing(null) : undefined, { blocked: busy });
  const [page, setPage] = useState(1),
    [status, setStatus] = useState('all'),
    [date, setDate] = useState(''),
    [person, setPerson] = useState('all');
  const [fetching, setFetching] = useState(true);
  const sequence = useRef(0);
  const [reloadKey, setReloadKey] = useState(0);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    scope =
      embedded || tab === 'mine'
        ? 'mine'
        : tab === 'history'
          ? 'history'
          : tab === 'review'
            ? 'review'
            : 'templates',
    path =
      '/checklists?timeZone=' +
      encodeURIComponent(timeZone) +
      '&scope=' +
      scope +
      '&page=' +
      page +
      '&limit=25&status=' +
      status +
      '&date=' +
      date +
      (scope === 'review' ? '&userId=' + encodeURIComponent(person) : '');
  const currentPath = useRef(path);
  const load = useCallback(async () => {
    if (currentPath.current !== path) return;
    const requestId = ++sequence.current;
    setFetching(true);
    try {
      const next = await request<Catalog>(path);
      if (requestId === sequence.current && currentPath.current === path) {
        setCatalog(next);
        setError('');
      }
    } catch (e) {
      if (requestId === sequence.current && currentPath.current === path) {
        setCatalog(null);
        setError((e as Error).message);
      }
      throw e;
    } finally {
      if (requestId === sequence.current && currentPath.current === path) setFetching(false);
    }
  }, [path]);
  useEffect(() => {
    currentPath.current = path;
    void load().catch(() => {});
    return () => {
      currentPath.current = '';
    };
  }, [load, path]);
  async function start(t: Template) {
    setBusy(true);
    setError('');
    try {
      await request('/checklists/runs?timeZone=' + encodeURIComponent(timeZone), {
        method: 'POST',
        body: JSON.stringify({ templateId: t.id }),
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(t?: Template) {
    setEditing(
      t || {
        id: '',
        name: '',
        shift: 'morning',
        roleIds: [],
        active: true,
        revision: 0,
        items: [],
      },
    );
    setDraftItems(
      t
        ? t.items.map(({ text, required }) => ({ text, required }))
        : starters.morning.map((text) => ({ text, required: true })),
    );
    setLines('');
    setError('');
    setNotice('');
  }
  async function saveTemplate() {
    if (!editing) return;
    setBusy(true);
    setError('');
    try {
      const items = draftItems.map((item) => ({ ...item, text: item.text.trim() }));
      await request('/checklists/templates' + (editing.id ? '/' + editing.id : ''), {
        method: editing.id ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...editing, items, expectedRevision: editing.revision }),
      });
      setEditing(null);
      await load();
      setNotice('Checklist template saved. Existing runs keep their saved version.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    if (
      (editing || document.querySelector('.checklist-run[data-unsaved=true]')) &&
      !window.confirm('Discard unsaved checklist changes and reload?')
    )
      return;
    setBusy(true);
    setError('');
    try {
      setEditing(null);
      await load();
      setReloadKey((k) => k + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const refreshButton = (
    <button
      type="button"
      disabled={busy || fetching}
      aria-label="Refresh checklists"
      title="Refresh checklists"
      onClick={() => void reload()}
    >
      {embedded ? 'Refresh' : 'Refresh checklists'}
    </button>
  );
  if (!catalog || catalog.scope !== scope)
    return (
      <section>
        <p role={error ? 'alert' : 'status'}>{error || 'Loading shift checklists…'}</p>
        {error && <button onClick={() => void load().catch(() => {})}>Reload checklists</button>}
      </section>
    );
  const mine = catalog.runs.filter((r) => r.userId === catalog.userId);
  return (
    <div className={embedded ? 'checklists-embedded' : 'checklists-workspace'}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {embedded && (
        <div className="daily-checklist-heading">
          <h2>Daily shift checklists</h2>
          <p className="field-help">
            {catalog.today} · {timeZone}
          </p>
          <div className="daily-checklist-actions">
            {onOpen && (
              <button type="button" onClick={onOpen}>
                Open checklists
              </button>
            )}
            {refreshButton}
          </div>
        </div>
      )}
      {!embedded && (
        <nav className="tabs settings-tabs" aria-label="Checklist views">
          {[
            ['mine', 'My shift'],
            ['history', 'My history'],
            ...(catalog.canReview ? [['review', 'Staff review']] : []),
            ...(catalog.canManage ? [['templates', 'Templates']] : []),
          ].map(([id, name]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => {
                if (
                  (editing || document.querySelector('.checklist-run[data-unsaved=true]')) &&
                  !window.confirm('Discard unsaved checklist changes?')
                )
                  return;
                setEditing(null);
                setPage(1);
                setStatus('all');
                setDate('');
                setPerson('all');
                setTab(id);
              }}
            >
              {name}
            </button>
          ))}
        </nav>
      )}
      {!embedded && (
        <>
          <div className="form-actions checklist-refresh">{refreshButton}</div>
          <p className="field-help">
            Daily readiness and handover records. Project tasks, time logs and approvals are
            maintained separately. Today: {catalog.today} ({timeZone}).
          </p>
        </>
      )}
      {tab === 'mine' && (
        <>
          {catalog.templates
            .filter((t) => t.active && t.assigned !== false)
            .map((t) => {
              const run = mine.find((r) => r.templateId === t.id);
              return run ? (
                <RunForm
                  key={run.id + ':' + run.revision + ':' + reloadKey}
                  run={run}
                  onSaved={async () => {
                    await load();
                    setNotice('Checklist saved.');
                  }}
                />
              ) : (
                <section className="panel" key={t.id}>
                  <h3>{t.name}</h3>
                  <p>
                    {t.items.length} items ·{' '}
                    {t.shift === 'morning' ? 'Start of shift' : 'End of day'}
                  </p>
                  {embedded && (
                    <ul className="checklist-preview">
                      {t.items.map((item) => (
                        <li key={item.id}>
                          <span aria-hidden="true" className="empty-check">
                            □
                          </span>
                          <span>{item.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button className="checklist-start" disabled={busy} onClick={() => void start(t)}>
                    Start checklist
                  </button>
                </section>
              );
            })}
          {mine
            .filter(
              (r) =>
                !catalog.templates.some(
                  (t) => t.id === r.templateId && t.active && t.assigned !== false,
                ),
            )
            .map((r) => (
              <RunForm
                key={r.id + ':' + r.revision + ':' + reloadKey}
                run={r}
                onSaved={async () => {
                  await load();
                  setNotice('Checklist saved.');
                }}
              />
            ))}
          {!catalog.templates.some((t) => t.active && t.assigned !== false) && !mine.length && (
            <div className="checklist-empty">
              <strong>No checklist assigned</strong>
              <p>
                No shift checklist is assigned to your role. Ask an administrator to configure one.
              </p>
            </div>
          )}
        </>
      )}
      {(tab === 'history' || tab === 'review') && (
        <section className="panel">
          <h2>{tab === 'review' ? 'Staff checklist review' : 'My checklist history'}</h2>
          <p className="muted">
            Review access permits reading, not submitting for other users. History is retained; use
            filters and pages to find earlier records.
          </p>
          <div className="checklist-history-filters">
            <label>
              Date
              <input
                aria-label="Checklist history date"
                type="date"
                value={date}
                onChange={(e) => {
                  setPage(1);
                  setDate(e.target.value);
                }}
              />
            </label>
            <label>
              Status
              <select
                aria-label="Checklist history status"
                value={status}
                onChange={(e) => {
                  setPage(1);
                  setStatus(e.target.value);
                }}
              >
                {['all', 'Draft', 'Submitted'].map((s) => (
                  <option key={s} value={s}>
                    {s === 'all' ? 'All statuses' : s}
                  </option>
                ))}
              </select>
            </label>
            {tab === 'review' && (
              <label>
                Staff member
                <select
                  aria-label="Checklist staff member"
                  value={person}
                  onChange={(e) => {
                    setPage(1);
                    setPerson(e.target.value);
                  }}
                >
                  <option value="all">All staff</option>
                  {catalog.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              onClick={() => {
                setPage(1);
                setStatus('all');
                setDate('');
                setPerson('all');
              }}
            >
              Clear filters
            </button>
          </div>
          <p role="status">
            {catalog.pagination.total
              ? 'Showing ' +
                ((catalog.pagination.page - 1) * catalog.pagination.pageSize + 1) +
                '–' +
                Math.min(
                  catalog.pagination.page * catalog.pagination.pageSize,
                  catalog.pagination.total,
                ) +
                ' of ' +
                catalog.pagination.total +
                ' records'
              : 'No matching checklist records.'}
          </p>
          {catalog.history
            .filter((r) => tab === 'review' || r.userId === catalog.userId)
            .map((r) => (
              <details className="checklist-history" key={r.id}>
                <summary>
                  {r.date} · {r.user} · {r.name} · {r.status}
                </summary>
                <p>
                  Time zone: {r.timeZone} · Template version {r.templateRevision}
                </p>
                <ul>
                  {r.items.map((i) => (
                    <li key={i.id}>
                      {r.answers[i.id] ? '✓' : '○'} {i.text}
                    </li>
                  ))}
                </ul>
                {r.notes && <p>{r.notes}</p>}
                {r.history.map((h, i) => (
                  <p key={i}>
                    {h.action} · {h.user} · {new Date(h.at).toLocaleString()}
                    {h.reason ? ' · ' + h.reason : ''}
                  </p>
                ))}
              </details>
            ))}
          <div className="form-actions">
            <button
              disabled={
                fetching || catalog.pagination.page !== page || !catalog.pagination.hasPrevious
              }
              onClick={() => setPage((p) => p - 1)}
            >
              Previous records
            </button>
            <button
              disabled={fetching || catalog.pagination.page !== page || !catalog.pagination.hasNext}
              onClick={() => setPage((p) => p + 1)}
            >
              Next records
            </button>
          </div>
        </section>
      )}
      {tab === 'templates' &&
        (editing ? (
          <form
            data-unsaved="true"
            className="panel editor"
            onSubmit={(e) => {
              e.preventDefault();
              void saveTemplate();
            }}
          >
            <h2>{editing.id ? 'Edit checklist template' : 'New checklist template'}</h2>
            <label>
              Template name
              <input
                disabled={busy}
                required
                maxLength={160}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <label>
              Shift
              <select
                disabled={busy}
                value={editing.shift}
                onChange={(e) =>
                  setEditing({ ...editing, shift: e.target.value as Template['shift'] })
                }
              >
                <option value="morning">Start of shift</option>
                <option value="end">End of day</option>
              </select>
            </label>
            <fieldset>
              <legend>Assigned roles</legend>
              {catalog.profiles.map((p) => (
                <label key={p.id}>
                  <input
                    disabled={busy}
                    type="checkbox"
                    checked={editing.roleIds.includes(p.id)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        roleIds: e.target.checked
                          ? [...editing.roleIds, p.id]
                          : editing.roleIds.filter((id) => id !== p.id),
                      })
                    }
                  />
                  {p.name}
                </label>
              ))}
            </fieldset>
            <fieldset disabled={busy} className="checklist-items-editor">
              <legend>Checklist items</legend>
              <p className="field-help">
                Define the items here. Staff tick them off in My Work for each day.
              </p>
              {draftItems.map((item, index) => (
                <div className="checklist-editor-row" key={index}>
                  <label className="checklist-editor-text">
                    Item {index + 1}
                    <input
                      aria-label={'Checklist item ' + (index + 1)}
                      required
                      maxLength={500}
                      value={item.text}
                      onChange={(e) =>
                        setDraftItems((items) =>
                          items.map((v, i) => (i === index ? { ...v, text: e.target.value } : v)),
                        )
                      }
                    />
                  </label>
                  <label className="checklist-required">
                    <input
                      aria-label={'Required item ' + (index + 1)}
                      type="checkbox"
                      checked={item.required}
                      onChange={(e) =>
                        setDraftItems((items) =>
                          items.map((v, i) =>
                            i === index ? { ...v, required: e.target.checked } : v,
                          ),
                        )
                      }
                    />
                    Required
                  </label>
                  <button
                    type="button"
                    aria-label={'Remove checklist item ' + (index + 1)}
                    disabled={busy || draftItems.length === 1}
                    onClick={() => setDraftItems((items) => items.filter((_, i) => i !== index))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={busy || draftItems.length >= 50}
                onClick={() => setDraftItems((items) => [...items, { text: '', required: true }])}
              >
                + Add checklist item
              </button>
              <details className="checklist-bulk">
                <summary
                  onClick={() =>
                    setLines(draftItems.map((i) => (i.required ? '' : '? ') + i.text).join('\n'))
                  }
                >
                  Paste item list
                </summary>
                <label>
                  One item per line
                  <textarea
                    aria-label="Checklist items"
                    value={lines}
                    onChange={(e) => setLines(e.target.value)}
                  />
                </label>
                <p className="field-help">
                  Prefix an optional item with “? ”. Applying replaces the current item list; review
                  it before saving.
                </p>
                <button
                  type="button"
                  disabled={busy || !lines.trim()}
                  onClick={() => {
                    const items = lines
                      .split('\n')
                      .map((x) => x.trim())
                      .filter(Boolean)
                      .map((text) => ({
                        text: text.startsWith('? ') ? text.slice(2).trim() : text,
                        required: !text.startsWith('? '),
                      }));
                    if (items.length > 50) {
                      setError('Use up to 50 checklist items');
                      return;
                    }
                    setDraftItems(items);
                  }}
                >
                  Apply pasted items
                </button>
              </details>
            </fieldset>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Replace the current item list with starter items?'))
                  setDraftItems(starters[editing.shift].map((text) => ({ text, required: true })));
              }}
            >
              Use shift starter items
            </button>
            <label>
              <input
                disabled={busy}
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
              />
              Active template
            </label>
            <div className="form-actions">
              <button type="button" disabled={busy} onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button className="primary" disabled={busy || !editing.roleIds.length}>
                Save checklist template
              </button>
            </div>
          </form>
        ) : (
          <section className="panel">
            <div className="toolbar">
              <h2>Role-based templates</h2>
              <button onClick={() => edit()}>+ New checklist template</button>
            </div>
            {catalog.templates.map((t) => (
              <div className="toolbar" key={t.id}>
                <span>
                  <strong>{t.name}</strong> · {t.active ? 'Active' : 'Archived'} ·{' '}
                  {t.roleIds
                    .map((id) => catalog.profiles.find((p) => p.id === id)?.name || 'Removed role')
                    .join(', ')}
                </span>
                <button onClick={() => edit(t)}>Edit template</button>
              </div>
            ))}
          </section>
        ))}
    </div>
  );
}
