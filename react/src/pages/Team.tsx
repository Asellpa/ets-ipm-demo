import { useLocalBack } from '../components/page-back';
import { useState } from 'react';
import { request } from '../api';
import { type Session, type User } from '../types/api';
/**
 * Maintain eligible staff resource details separately from protected account/role administration.
 */
export default function Team({
  data,
  onRefresh,
}: {
  data: Session;
  onRefresh: () => Promise<void>;
}) {
  const [initial, setInitial] = useState<User | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty =
    !!editing &&
    ((editing.position || '') !== (initial?.position || '') ||
      editing.capacity !== initial?.capacity);
  useLocalBack(editing ? () => setEditing(null) : undefined, { blocked: busy });
  return (
    <section className="panel">
      <h2>Team roster</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {editing && (
        <form
          data-unsaved={dirty || undefined}
          className="editor"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await request('/users/' + editing.id, {
                method: 'PATCH',
                body: JSON.stringify({ position: editing.position, capacity: editing.capacity }),
              });
              await onRefresh();
              setEditing(null);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Edit availability: {editing.name}</h3>
          <label>
            Position
            <input
              value={editing.position || ''}
              onChange={(e) => setEditing({ ...editing, position: e.target.value })}
            />
          </label>
          <label>
            Daily capacity
            <input
              required
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              value={editing.capacity || 8}
              onChange={(e) => setEditing({ ...editing, capacity: Number(e.target.value) })}
            />
          </label>
          <button disabled={busy}>Save team member</button>
          <button type="button" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </form>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Position</th>
            <th scope="col">Daily capacity</th>
            {data.permissions.manageTeam && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {data.users
            .filter((u) => u.resourceEnabled !== false)
            .map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.position || '—'}</td>
                <td>{u.capacity ?? '—'}</td>
                {data.permissions.manageTeam && (
                  <td>
                    <button
                      onClick={() => {
                        setInitial(u);
                        setEditing({ ...u });
                      }}
                    >
                      Edit availability
                    </button>
                  </td>
                )}
              </tr>
            ))}
        </tbody>
      </table>
      {!data.users.some((u) => u.resourceEnabled !== false) && <p>No active team members found.</p>}
    </section>
  );
}
