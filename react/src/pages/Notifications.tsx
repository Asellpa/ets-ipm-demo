import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { type Session } from '../types/api';
type Notice = { id: string; ts?: string; text: string; readBy?: string[]; readByIds?: string[] };

/**
 * Maintain per-account read state while keeping dismissal controls outside the scrolling notification list.
 */
export default function NotificationBell({
  data,
  onRefresh,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [onlyUnread, setOnlyUnread] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const notices = data.notifications as Notice[];
  const isRead = (n: Notice) =>
    n.readByIds && data.actorId
      ? n.readByIds.includes(data.actorId)
      : !!n.readBy?.includes(data.user);
  const unread = notices.filter((n) => !isRead(n)),
    visible = onlyUnread ? unread : notices;
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  function close() {
    dialog.current?.close();
    setOpen(false);
  }
  async function read(ids: string[]) {
    setBusy(true);
    setError('');
    try {
      await request('/notifications/read', { method: 'POST', body: JSON.stringify({ ids }) });
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className={'notification-bell ' + (unread.length ? 'has-unread' : '')}
        aria-label={`Notifications, ${unread.length} unread`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        title={unread.length ? `${unread.length} unread notifications` : 'Notifications'}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {unread.length > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unread.length > 99 ? '99+' : unread.length}
          </span>
        )}
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="notification-dialog"
          aria-labelledby="notification-title"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
        >
          <div className="notification-header">
            <div className="toolbar">
              <div>
                <h2 id="notification-title">Notifications</h2>
                <small>{unread.length} unread</small>
              </div>
              <button type="button" aria-label="Close notifications" onClick={close}>
                ×
              </button>
            </div>
            <div className="notification-actions">
              <label>
                <input
                  type="checkbox"
                  checked={onlyUnread}
                  onChange={(e) => setOnlyUnread(e.target.checked)}
                />{' '}
                Unread only
              </label>
              <button
                disabled={busy || !unread.length}
                onClick={() => void read(unread.map((n) => n.id))}
              >
                Mark all read
              </button>
            </div>
          </div>
          <div
            className="notification-body"
            role="region"
            aria-label="Notification list"
            tabIndex={0}
          >
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {visible.length ? (
              <ul className="notification-list">
                {visible.map((n) => {
                  const isUnread = !isRead(n);
                  return (
                    <li key={n.id} className={isUnread ? 'unread' : ''}>
                      <div>
                        <p>{n.text}</p>
                        <time>{n.ts ? new Date(n.ts).toLocaleString() : ''}</time>
                        <small>{isUnread ? 'Unread' : 'Read'}</small>
                      </div>
                      {isUnread && (
                        <button
                          disabled={busy}
                          aria-label={'Mark as read: ' + n.text}
                          onClick={() => void read([n.id])}
                        >
                          Mark read
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="report-empty">
                <h3>{onlyUnread ? 'You’re all caught up' : 'No notifications yet'}</h3>
                <p>
                  {onlyUnread
                    ? 'There are no unread notifications.'
                    : 'Task assignments and project updates will appear here.'}
                </p>
              </div>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
