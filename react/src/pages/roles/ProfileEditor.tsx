import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Profile } from '../../types/roles';
import { permissionLabels } from '../permissionLabels';
import { builtIn, groups } from './permission-groups';

/**
 * Edit application capabilities within the caller's delegation boundary.
 * Copying these flags does not copy workflow object or field permissions.
 */
export function ProfileEditor({
  profile,
  permissions,
  onClose,
  onSave,
  onDelete,
}: {
  profile: Profile;
  permissions: string[];
  onClose: () => void;
  onSave: (p: Profile) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Profile>(() => ({
    ...profile,
    permissions: { ...profile.permissions, manageRoles: profile.id === 'prof-admin' },
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const protectedProfile = ['prof-admin', 'prof-app-admin'].includes(draft.id);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({ ...draft, name: draft.name.trim() });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const warnings = [];
  if (draft.permissions.manageTime && !draft.permissions.updateActualMH)
    warnings.push('Staff time approval also requires Update Actual MH.');
  if (draft.permissions.manageClientContacts && !draft.permissions.viewClients)
    warnings.push('Managing focal contacts requires View Client Profiles.');
  if (draft.permissions.manageCapacityWarnings && !draft.permissions.viewCapacity)
    warnings.push('Enable View Capacity to open staff warnings in Resource Planning.');
  if (
    draft.permissions.manageCalendar &&
    !draft.permissions.viewCapacity &&
    !draft.permissions.manageSettings
  )
    warnings.push('Enable View Capacity or Manage Settings to open the calendar editor.');
  if (draft.permissions.manageClients && !draft.permissions.viewClients)
    warnings.push('Managing clients requires View Client Profiles.');
  if (
    !draft.permissions.viewCommercial &&
    ['createCommercial', 'viewCommercialFields', 'viewRFQEngineering'].some(
      (k) => draft.permissions[k],
    )
  )
    warnings.push(
      'Commercial permissions require View Commercial Projects to access existing commercial records.',
    );
  if (draft.permissions.manageLeave && !draft.permissions.viewCapacity)
    warnings.push('Enable View Capacity to access the leave editor in Resource Planning.');
  if (
    draft.permissions.importData &&
    (!draft.permissions.createCommercial || !draft.permissions.createTasks)
  )
    warnings.push(
      'Tracker import also requires Create Commercial Projects and Create Tasks / Departments.',
    );
  if (draft.permissions.importData && !draft.permissions.viewReports)
    warnings.push(
      'The React import screen is under Reports; enable View Management Reports to access it.',
    );
  return (
    <dialog
      ref={dialog}
      className="profile-dialog"
      aria-labelledby="profile-editor-title"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(e) => void save(e)}>
        <div className="toolbar">
          <h2 id="profile-editor-title">
            {draft.id ? 'Manage Role Profile' : 'Create Role Profile'}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Close permission editor"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="muted">
          Profiles control application access. Assign them to users under Manage Users.
        </p>
        {!draft.id && (
          <p className="permission-note" role="note">
            New profiles inherit workflow defaults. Copy application permissions copies only the
            application checkboxes; object and field rules are not copied. Review Project Settings →
            Field permissions before assigning this profile to users.
          </p>
        )}
        {protectedProfile && (
          <p className="permission-note">
            {draft.id === 'prof-admin'
              ? 'System Administrator is protected and always retains full access.'
              : 'Admin is protected and retains application and business role administration; system access stays protected.'}{' '}
            Use Copy application permissions to start a custom profile, then review its object and
            field access.
          </p>
        )}
        <div className="profile-fields">
          <label>
            Profile Name
            <input
              autoFocus
              required
              maxLength={120}
              disabled={busy || protectedProfile}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Description
            <input
              disabled={busy}
              maxLength={500}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
        </div>
        <h3>Application Permissions</h3>
        {groups.map((g) => (
          <fieldset className="permission-group" key={g.name}>
            <legend>{g.name}</legend>
            <div className="role-permissions">
              {g.keys
                .filter((k) => permissions.includes(k))
                .map((k) => (
                  <label className="role-permission" key={k}>
                    <input
                      type="checkbox"
                      disabled={busy || protectedProfile || k === 'manageRoles'}
                      checked={
                        k === 'manageRoles'
                          ? draft.id === 'prof-admin'
                          : Boolean(draft.permissions[k])
                      }
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          permissions: { ...draft.permissions, [k]: e.target.checked },
                        })
                      }
                    />
                    <span>
                      <strong>{permissionLabels[k]?.label || k}</strong>
                      <small>{permissionLabels[k]?.help}</small>
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
        ))}
        {warnings.length > 0 && (
          <aside className="permission-note" aria-label="Permission guidance">
            <strong>Check these selections</strong>
            <ul>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <p>Access to pricing and pre-handover RFQ engineering are separate permissions.</p>
          </aside>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="profile-actions">
          {draft.id && !builtIn.has(draft.id) && (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('Delete this profile? Assigned profiles cannot be deleted.'))
                  return;
                setBusy(true);
                try {
                  await onDelete();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete Profile
            </button>
          )}
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !draft.name.trim()}>
            {busy ? 'Saving…' : 'Save Profile'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
