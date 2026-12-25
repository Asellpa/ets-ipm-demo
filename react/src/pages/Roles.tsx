import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';
import type { Profile, Response } from '../types/roles';
import { ProfileEditor } from './roles/ProfileEditor';

/**
 * Manage permitted capability profiles; workflow object/field policies are maintained in Project Settings.
 */
export default function Roles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const result = await request<Response>('/admin/profiles');
    setProfiles(result.profiles);
    setPermissions(result.permissions);
  }, []);
  useEffect(() => {
    load()
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [load]);
  async function save(p: Profile) {
    await request(p.id ? '/admin/profiles/' + encodeURIComponent(p.id) : '/admin/profiles', {
      method: p.id ? 'PATCH' : 'POST',
      body: JSON.stringify({
        name: p.name,
        description: p.description,
        permissions: p.permissions,
      }),
    });
    await load();
    setDraft(null);
    setMessage(
      p.id
        ? 'Role profile saved'
        : 'Role profile created. Review object and field access in Project Settings before assigning users.',
    );
  }
  return (
    <section className="panel">
      <div className="toolbar">
        <div>
          <h2>Permission Profiles</h2>
          <p className="muted">
            Profiles are reusable permission sets. Assign a profile to a user under Manage Users.
            Configure workflow object and field access in Project Settings.
          </p>
        </div>
        <button
          className="primary"
          disabled={loading}
          onClick={() => {
            setMessage('');
            setDraft({ id: '', name: '', description: '', permissions: {} });
          }}
        >
          + Create Profile
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {loading ? (
        <p>Loading permission profiles…</p>
      ) : (
        <div className="profile-cards">
          {profiles.map((p) => (
            <article className="profile-card" key={p.id}>
              <h3>{p.name}</h3>
              <p className="muted">{p.description || 'No description'}</p>
              <p>
                <strong>{permissions.filter((k) => p.permissions[k] === true).length}</strong>{' '}
                permissions enabled
              </p>
              <div className="button-group">
                <button
                  onClick={() => {
                    setMessage('');
                    setDraft(p);
                  }}
                >
                  Manage Permissions
                </button>
                <button
                  onClick={() => {
                    setMessage('');
                    setDraft({
                      ...p,
                      id: '',
                      name: p.name + ' copy',
                      permissions: { ...p.permissions },
                    });
                  }}
                >
                  Copy application permissions
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {draft && (
        <ProfileEditor
          key={draft.id || 'new'}
          profile={draft}
          permissions={permissions}
          onClose={() => setDraft(null)}
          onSave={save}
          onDelete={async () => {
            await request('/admin/profiles/' + encodeURIComponent(draft.id), { method: 'DELETE' });
            await load();
            setDraft(null);
            setMessage('Role profile deleted');
          }}
        />
      )}
    </section>
  );
}
