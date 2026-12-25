import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../api';
import { localToday } from '../calendar';
import { owners, priorities, statuses, type RoadmapItem } from './roadmap-items';
import './roadmap.css';

type Plan = { revision: number; items: RoadmapItem[] };
type Status = RoadmapItem['status'];
const statusKeys = Object.keys(statuses) as Status[];
const tones = { todo: 'neutral', doing: 'blue', blocked: 'yellow', done: 'green' };
const blank: RoadmapItem = {
  id: '',
  title: '',
  notes: '',
  owner: 'me',
  status: 'todo',
  priority: 'P1',
  due: '',
};
const endpoint = '/test/roadmap';
const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function orderItems(a: RoadmapItem, b: RoadmapItem) {
  // Open work first, ordered by upcoming deadline and priority. Keep items on hold separate.
  const rank = { doing: 0, todo: 0, blocked: 1, done: 2 };
  return (
    rank[a.status] - rank[b.status] ||
    (a.due || 'z').localeCompare(b.due || 'z') ||
    a.priority.localeCompare(b.priority)
  );
}

function deadline(item: RoadmapItem, today: string) {
  if (!item.due) return 'none';
  if (item.status === 'done') return 'completed';
  if (item.due === today) return 'today';
  return item.due < today ? 'overdue' : 'upcoming';
}

function DueDate({ item, today }: { item: RoadmapItem; today: string }) {
  if (!item.due) return <span className="roadmap-date">No date</span>;
  const status = deadline(item, today);
  return (
    <time className="roadmap-date" dateTime={item.due} data-when={status}>
      {dates.format(new Date(item.due + 'T12:00:00'))}
      {status === 'overdue' && <strong>Overdue</strong>}
      {status === 'today' && <strong>Today</strong>}
    </time>
  );
}

function Progress({ items }: { items: RoadmapItem[] }) {
  const done = items.filter((item) => item.status === 'done').length;
  const percent = items.length ? Math.round((done / items.length) * 100) : 0;
  return (
    <div className="roadmap-progress">
      <div className="roadmap-ring" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <circle cx="24" cy="24" r="21" />
          <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray={percent + ' 100'} />
        </svg>
        {percent}%
      </div>
      <div>
        <h2>
          {done} of {items.length} complete
        </h2>
        <span>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <rect x="2.5" y="7" width="11" height="8" rx="2" />
            <path d="M5 7V4a3 3 0 1 1 6 0v3M8 10v2" />
          </svg>
          Private to tester
        </span>
      </div>
    </div>
  );
}

const statusOptions = statusKeys.map((key) => (
  <option key={key} value={key}>
    {statuses[key]}
  </option>
));
const priorityOptions = priorities.map((key) => <option key={key}>{key}</option>);

export default function Roadmap() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [load, setLoad] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState<RoadmapItem | null>(null);
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('');
  const [due, setDue] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const dialog = useRef<HTMLDialogElement>(null);
  const alert = useRef<HTMLDivElement>(null);

  const items = plan?.items ?? [];
  const original = draft?.id ? items.find((item) => item.id === draft.id) : blank;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(original);
  const editing = draft !== null;
  const saving = Boolean(plan && busy);

  useEffect(() => {
    const controller = new AbortController();
    request<Plan>(endpoint, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        setPlan(next);
        setDraft(null);
        setConflict(false);
        setError('');
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (editing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [error, editing]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);

  function reload() {
    if (dirty && !window.confirm('Discard your draft and load the latest roadmap?')) return;
    setMessage('');
    setBusy(true);
    setLoad((value) => value + 1);
  }

  function edit(item: RoadmapItem) {
    setMessage('');
    setError('');
    setDraft(item);
  }

  function cancel() {
    if (busy || (dirty && !window.confirm('Discard unsaved roadmap changes?'))) return;
    setDraft(null);
    if (!conflict) setError('');
  }

  async function save(next: RoadmapItem[], notice: string) {
    if (!plan || busy || conflict) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await request<Plan>(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ revision: plan.revision, items: next }),
      });
      setPlan(updated);
      setDraft(null);
      setMessage(notice);
    } catch (err) {
      const stale = err instanceof ApiError && err.status === 409;
      setConflict(stale);
      setError(
        stale
          ? 'This roadmap changed in another session. Copy any edits you want to keep before reloading.'
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }

  function update(item: RoadmapItem) {
    const existing = Boolean(item.id);
    const next = existing
      ? items.map((row) => (row.id === item.id ? item : row))
      : [{ ...item, id: crypto.randomUUID() }, ...items];
    void save(next, existing ? 'Changes saved.' : 'Item added.');
  }

  function clearFilters() {
    setQuery('');
    setPriority('');
    setDue('');
    setStatus('');
    setMessage('');
  }

  const feedback = error && (
    <div ref={alert} className="roadmap-error" role="alert">
      {error}
      {(conflict || !plan) && (
        <button disabled={busy} onClick={reload} type="button">
          {plan ? 'Reload latest' : 'Try again'}
        </button>
      )}
    </div>
  );

  if (!plan)
    return <div className="roadmap">{busy ? <p role="status">Loading roadmap…</p> : feedback}</div>;

  const today = localToday();
  const scope = items.filter((item) => !mine || item.owner === 'me');
  const search = query.trim().toLowerCase();
  const rows = scope
    .filter(
      (item) =>
        (!status || item.status === status) &&
        (!priority || item.priority === priority) &&
        (!due || deadline(item, today) === due) &&
        (!search ||
          [item.title, item.notes, owners[item.owner]].some((value) =>
            value.toLowerCase().includes(search),
          )),
    )
    .sort(orderItems);
  const filtered = Boolean(query || priority || status || due);
  const locked = busy || conflict;
  const atLimit = items.length >= 500;
  return (
    <div className="roadmap" data-unsaved={dirty || saving}>
      <div className="roadmap-summary">
        <Progress items={scope} />
        <div className="roadmap-counts" role="group" aria-label="Filter by status">
          {statusKeys.map((key) => (
            <button
              key={key}
              data-tone={tones[key]}
              aria-pressed={status === key}
              onClick={() => {
                setStatus(status === key ? '' : key);
                setMessage('');
              }}
            >
              <span>{statuses[key]}</span>
              <strong>{scope.filter((item) => item.status === key).length}</strong>
            </button>
          ))}
        </div>
        <button
          className="primary roadmap-add"
          disabled={locked || atLimit}
          onClick={() => edit(blank)}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M2 8h12M8 2v12" />
          </svg>
          New item
        </button>
      </div>
      {atLimit && (
        <p>The roadmap has reached its limit of 500 items. Remove an item before adding another.</p>
      )}
      <div className="roadmap-toolbar">
        <div className="roadmap-scope" role="group" aria-label="Roadmap view">
          <button
            aria-pressed={!mine}
            onClick={() => {
              setMine(false);
              clearFilters();
            }}
          >
            All items
          </button>
          <button
            aria-pressed={mine}
            onClick={() => {
              setMine(true);
              clearFilters();
            }}
          >
            My actions
          </button>
        </div>
        <div className="roadmap-filters">
          <input
            type="search"
            placeholder="Search roadmap"
            aria-label="Search roadmap"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setMessage('');
            }}
          />
          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setMessage('');
            }}
          >
            <option value="">All priorities</option>
            {priorityOptions}
          </select>
          <select
            aria-label="Filter by due date"
            value={due}
            onChange={(event) => {
              setDue(event.target.value);
              setMessage('');
            }}
          >
            <option value="">Any due date</option>
            <option value="overdue">Overdue</option>
            <option value="today">Due today</option>
            <option value="upcoming">Upcoming</option>
            <option value="none">No date</option>
          </select>
        </div>
      </div>
      {filtered && (
        <div className="roadmap-results">
          <span role="status">
            {rows.length} of {scope.length} items
          </span>
          <button onClick={clearFilters}>Clear filters</button>
        </div>
      )}
      {!editing && feedback}
      <div className="roadmap-list">
        <div className="roadmap-columns roadmap-head" aria-hidden="true">
          <span>Action</span>
          <span>Owner</span>
          <span>Priority</span>
          <span>Due date</span>
          <span>Status</span>
        </div>
        <ul aria-label="Roadmap items">
          {rows.map((item) => (
            <li className="roadmap-columns" key={item.id}>
              <button
                className="roadmap-action"
                aria-label={item.title}
                title="View or edit item"
                disabled={locked}
                onClick={() => edit(item)}
              >
                <strong>{item.title}</strong>
                {item.notes && <span>{item.notes}</span>}
              </button>
              <span className="roadmap-owner">{owners[item.owner]}</span>
              <strong className="roadmap-priority" data-priority={item.priority}>
                {item.priority}
              </strong>
              <DueDate item={item} today={today} />
              <select
                aria-label={'Status for ' + item.title}
                className="roadmap-status tone-select"
                data-tone={tones[item.status]}
                value={item.status}
                disabled={locked}
                onChange={(event) => update({ ...item, status: event.target.value as Status })}
              >
                {statusOptions}
              </select>
            </li>
          ))}
        </ul>
        {!rows.length && (
          <div className="empty">
            <h3>
              {filtered
                ? 'No matching items'
                : mine
                  ? 'No actions assigned to you'
                  : 'Your roadmap is empty'}
            </h3>
            <p>
              {filtered
                ? 'Try a different filter or search term.'
                : 'Choose New item to add your first action.'}
            </p>
          </div>
        )}
      </div>
      <div className="roadmap-notice" role="status">
        {!editing && (saving ? 'Saving…' : message)}
      </div>
      <dialog
        ref={dialog}
        className="roadmap-dialog"
        aria-labelledby="roadmap-editor-title"
        onCancel={(event) => {
          event.preventDefault();
          cancel();
        }}
      >
        {draft && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.title.trim()) update({ ...draft, title: draft.title.trim() });
            }}
          >
            <h2 id="roadmap-editor-title">{draft.id ? 'Edit roadmap item' : 'New roadmap item'}</h2>
            <fieldset disabled={busy}>
              <label>
                Title
                <input
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </label>
              <label>
                Notes
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={draft.notes}
                  onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                />
              </label>
              <div className="roadmap-form-grid">
                <label>
                  Owner
                  <select
                    value={draft.owner}
                    onChange={(event) =>
                      setDraft({ ...draft, owner: event.target.value as RoadmapItem['owner'] })
                    }
                  >
                    {Object.entries(owners).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={draft.status}
                    onChange={(event) =>
                      setDraft({ ...draft, status: event.target.value as Status })
                    }
                  >
                    {statusOptions}
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    value={draft.priority}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        priority: event.target.value as RoadmapItem['priority'],
                      })
                    }
                  >
                    {priorityOptions}
                  </select>
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    min="0001-01-01"
                    max="9999-12-31"
                    value={draft.due}
                    onChange={(event) => setDraft({ ...draft, due: event.target.value })}
                  />
                </label>
              </div>
              <p>Only tester sees this plan. Choosing an owner sends no notifications.</p>
            </fieldset>
            {feedback}
            <div className="roadmap-editor-actions">
              {draft.id && (
                <button
                  type="button"
                  disabled={locked}
                  className="roadmap-delete"
                  onClick={() => {
                    if (window.confirm('Delete “' + original?.title + '” from your roadmap?'))
                      void save(
                        items.filter((item) => item.id !== draft.id),
                        'Item deleted.',
                      );
                  }}
                >
                  Delete item
                </button>
              )}
              <button type="button" disabled={busy} onClick={cancel}>
                Cancel
              </button>
              <button
                className="primary"
                type="submit"
                disabled={locked || !dirty || !draft.title.trim()}
              >
                {busy ? 'Saving…' : draft.id ? 'Save changes' : 'Save item'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
