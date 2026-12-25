import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';
import type { Feedback } from '../types/feedback';
import { FeedbackDetails } from './feedback/FeedbackDetails';

/**
 * Load the caller's permitted feedback records and refresh after an authorised review update.
 */
export default function FeedbackRegister() {
  const [items, setItems] = useState<Feedback[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<Feedback | null>(null);
  const load = useCallback(async () => {
    const r = await request<{ feedback: Feedback[]; canManage: boolean }>('/feedback');
    setItems(r.feedback);
    setCanManage(r.canManage);
  }, []);
  useEffect(() => {
    const refresh = () =>
      void load()
        .catch((e) => setError((e as Error).message))
        .finally(() => setLoading(false));
    refresh();
    window.addEventListener('feedback-submitted', refresh);
    return () => window.removeEventListener('feedback-submitted', refresh);
  }, [load]);
  const rows = items.filter(
    (f) =>
      (status === 'All' || f.status === status) &&
      [f.description, f.page, f.createdBy, f.id].some((v) =>
        v.toLowerCase().includes(search.toLowerCase()),
      ),
  );
  return (
    <section className="panel">
      <div className="toolbar">
        <div>
          <h2>Demo feedback</h2>
          <p className="muted">
            {canManage
              ? 'All submitted feedback. Review issues and track follow-up.'
              : 'Your submissions and their current status.'}
          </p>
        </div>
        <button onClick={() => void load().catch((e) => setError((e as Error).message))}>
          Refresh feedback
        </button>
      </div>
      <div className="report-presets">
        {['All', 'New', 'In progress', 'Resolved'].map((s) => (
          <button key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s} ({s === 'All' ? items.length : items.filter((f) => f.status === s).length})
          </button>
        ))}
      </div>
      <label className="feedback-search">
        Search feedback
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Description, page or submitter"
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading feedback…</p>
      ) : rows.length ? (
        <div className="report-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Submitted</th>
                <th scope="col">Type / page</th>
                <th scope="col">Description</th>
                <th scope="col">Submitted by</th>
                <th scope="col">Status</th>
                <th scope="col">Review</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>{new Date(f.createdAt).toLocaleString()}</td>
                  <td>
                    {f.type}
                    <small className="report-subtext">{f.page}</small>
                  </td>
                  <td>
                    {f.description.slice(0, 150)}
                    {f.description.length > 150 ? '…' : ''}
                    {f.hasScreenshot && (
                      <small className="report-subtext">Screenshot attached</small>
                    )}
                  </td>
                  <td>{f.createdBy}</td>
                  <td>
                    <span className="report-pill">{f.status}</span>
                  </td>
                  <td>
                    <button onClick={() => setDetail(f)}>View feedback</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="report-empty">
          <h3>No matching feedback</h3>
          <p>Use Send feedback in the header while exploring the app.</p>
        </div>
      )}
      {detail && (
        <FeedbackDetails
          key={detail.id}
          item={detail}
          canManage={canManage}
          onClose={() => setDetail(null)}
          onSaved={load}
        />
      )}
    </section>
  );
}
