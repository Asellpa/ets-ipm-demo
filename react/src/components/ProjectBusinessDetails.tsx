import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';
import { type Project, type Session } from '../types/api';
import type { Contact } from './ClientContacts';
type Link = { label: string; url: string };
type LinkResult = { documentLinks: Link[]; version: string; canEdit: boolean };
type FocalResult = { clientContactIds: string[]; version: string; canEdit: boolean };
/**
 * Maintain project contacts and named document locations while preserving the record's separate business-data revision.
 */
export default function ProjectBusinessDetails({
  project,
  data,
}: {
  project: Project;
  data: Session;
}) {
  const [links, setLinks] = useState<Link[]>([]),
    [draft, setDraft] = useState<Link[] | null>(null),
    [version, setVersion] = useState(''),
    [ids, setIds] = useState<string[]>([]),
    [savedIds, setSavedIds] = useState('[]'),
    [focalVersion, setFocalVersion] = useState(''),
    [contacts, setContacts] = useState<Contact[]>([]),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [canEdit, setCanEdit] = useState(false),
    [canFocal, setCanFocal] = useState(false);
  const canSeeFocals =
    !!project.clientId &&
    !!data.permissions.viewClients &&
    project.fieldAccess?.clientFocal !== 'hidden';
  const load = useCallback(async () => {
    const [r, f, c] = await Promise.all([
      request<LinkResult>('/projects/' + project.id + '/document-links'),
      canSeeFocals ? request<FocalResult>('/projects/' + project.id + '/focal-contacts') : null,
      canSeeFocals
        ? request<{ contacts: Contact[] }>('/clients/' + project.clientId + '/contacts')
        : null,
    ]);
    return { r, f, c };
  }, [project.id, project.clientId, canSeeFocals]);
  useEffect(() => {
    let active = true;
    load()
      .then(({ r, f, c }) => {
        if (!active) return;
        setLinks(r.documentLinks);
        setVersion(r.version);
        setCanEdit(r.canEdit);
        setContacts(c?.contacts || []);
        setIds(f?.clientContactIds || []);
        setSavedIds(JSON.stringify(f?.clientContactIds || []));
        setFocalVersion(f?.version || '');
        setCanFocal(!!f?.canEdit);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [load]);
  async function saveLinks() {
    setBusy(true);
    setError('');
    try {
      await request('/projects/' + project.id + '/document-links', {
        method: 'PUT',
        body: JSON.stringify({ documentLinks: draft, expectedVersion: version }),
      });
      const r = await request<LinkResult>('/projects/' + project.id + '/document-links');
      setLinks(r.documentLinks);
      setVersion(r.version);
      setDraft(null);
      setMessage('Document links saved');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveFocals() {
    setBusy(true);
    setError('');
    try {
      await request('/projects/' + project.id + '/focal-contacts', {
        method: 'PUT',
        body: JSON.stringify({ clientContactIds: ids, expectedVersion: focalVersion }),
      });
      const f = await request<FocalResult>('/projects/' + project.id + '/focal-contacts');
      setIds(f.clientContactIds);
      setSavedIds(JSON.stringify(f.clientContactIds));
      setFocalVersion(f.version);
      setMessage('Focal contacts saved');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="project-business-details">
      <summary>Attachments &amp; client focal contacts</summary>
      <button
        disabled={busy}
        onClick={async () => {
          if (
            (draft || JSON.stringify(ids) !== savedIds) &&
            !window.confirm('Discard unsaved document links and focal contacts?')
          )
            return;
          setBusy(true);
          try {
            const { r, f, c } = await load();
            setLinks(r.documentLinks);
            setVersion(r.version);
            setCanEdit(r.canEdit);
            setContacts(c?.contacts || []);
            setIds(f?.clientContactIds || []);
            setSavedIds(JSON.stringify(f?.clientContactIds || []));
            setFocalVersion(f?.version || '');
            setCanFocal(!!f?.canEdit);
            setDraft(null);
            setError('');
            setMessage('Details reloaded');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Reload document details
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <section aria-label="Project document links">
        <h3>
          {links[0] ? (
            <a href={links[0].url} target="_blank" rel="noopener noreferrer">
              Attachments ↗
            </a>
          ) : (
            'Attachments'
          )}
        </h3>
        <p className="muted">
          Project document locations. Access to files is controlled by your company’s SharePoint
          permissions.
        </p>
        {links.map((l, i) => (
          <p key={i}>
            <a href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label} ↗
            </a>
          </p>
        ))}
        {!links.length && <p>No document location configured.</p>}
        {canEdit && !draft && (
          <button
            onClick={() =>
              setDraft(links.length ? links : [{ label: 'Project documents', url: '' }])
            }
          >
            Configure document links
          </button>
        )}
        {draft && (
          <div data-unsaved="true">
            {draft.map((l, i) => (
              <fieldset disabled={busy} key={i}>
                <label>
                  Link name
                  <input
                    maxLength={120}
                    value={l.label}
                    onChange={(e) =>
                      setDraft((v) =>
                        v!.map((x, j) => (i === j ? { ...x, label: e.target.value } : x)),
                      )
                    }
                  />
                </label>
                <label>
                  SharePoint / document URL
                  <input
                    type="url"
                    maxLength={2048}
                    value={l.url}
                    onChange={(e) =>
                      setDraft((v) =>
                        v!.map((x, j) => (i === j ? { ...x, url: e.target.value } : x)),
                      )
                    }
                  />
                </label>
                <button
                  disabled={busy}
                  onClick={() => setDraft((v) => v!.filter((_, j) => i !== j))}
                >
                  Remove link
                </button>
              </fieldset>
            ))}
            <div className="form-actions">
              <button
                disabled={busy || draft.length >= 50}
                onClick={() => setDraft((v) => [...v!, { label: '', url: '' }])}
              >
                + Document link
              </button>
              <button disabled={busy} onClick={() => setDraft(null)}>
                Cancel links
              </button>
              <button className="primary" disabled={busy} onClick={() => void saveLinks()}>
                Save document links
              </button>
            </div>
          </div>
        )}
      </section>
      {canSeeFocals && (
        <section
          data-unsaved={JSON.stringify(ids) !== savedIds ? 'true' : undefined}
          aria-label="Client focal contacts"
        >
          <h3>Client focal contacts</h3>
          {!contacts.length && <p>No contacts configured for this client.</p>}
          {contacts
            .filter((c) => c.active || ids.includes(c.id))
            .map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  disabled={!canFocal || busy || (!c.active && !ids.includes(c.id))}
                  checked={ids.includes(c.id)}
                  onChange={(e) =>
                    setIds((v) => (e.target.checked ? [...v, c.id] : v.filter((id) => id !== c.id)))
                  }
                />
                {c.name}
                {!c.active ? ' (archived)' : ''}
                {c.email ? ' · ' + c.email : ''}
              </label>
            ))}
          {canFocal && (
            <button
              className="primary"
              disabled={busy || JSON.stringify(ids) === savedIds}
              onClick={() => void saveFocals()}
            >
              Save focal contacts
            </button>
          )}
          {data.permissions.manageClientContacts && (
            <div className="toolbar">
              <label>
                New contact name
                <input
                  disabled={busy}
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button
                disabled={busy || !name.trim()}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    await request('/clients/' + project.clientId + '/contacts', {
                      method: 'POST',
                      body: JSON.stringify({ name }),
                    });
                    setName('');
                    const c = await request<{ contacts: Contact[] }>(
                      '/clients/' + project.clientId + '/contacts',
                    );
                    setContacts(c.contacts);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Add client contact
              </button>
              <small>Edit contact details in Clients.</small>
            </div>
          )}
        </section>
      )}
    </details>
  );
}
