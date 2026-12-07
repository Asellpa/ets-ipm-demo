# Private security-event history

This history starts when the updated backend is first started. It cannot reconstruct
earlier login failures or prove what caused an incident before installation.

## Review an incident

Sign in as System Administrator and open **Audit & History > Security events**.
Business Admin and other roles cannot view this tab or call its API. The existing
activity-history permissions remain unchanged.

Filter by account username/User ID, event, outcome and UTC date range. Pages contain
at most 50 events in the interface; older/newer controls browse without loading the
whole log. A failed app login displays a support reference. Match that reference to
the event's Request ID. All times in this view and its date filters are UTC.

Recorded operations include local sign-in/sign-out; account creation and updates;
password resets; offboarding/reactivation through Manage Users or Team; and backend
startup. Startup records identify the backend instance, version and local data
directory. If Git metadata and APP_VERSION are absent, the version is `unversioned`.
Company identity-provider sign-in events remain in the gateway/IdP's own logs; the
application does not claim to observe the external authentication exchange.

An authenticated account change has a Requested event before it begins and a final
Succeeded, Failed or Blocked event with the same request ID. Login results distinguish
known-account password failure, User ID mismatch, inactive account, unknown account
and throttling privately. The public invalid-credentials message stays generic.
Unknown submitted usernames/IDs are not retained, because they may accidentally
contain a password. Account identifiers come only from recognised stored records.

Only selected account identifiers/status, actor, changed-field names, request ID,
UTC timestamp, result, authentication mode and backend version/instance are retained.
Passwords, password hashes/salts, cookies, session tokens, request bodies, headers,
private staff-profile values and reset/offboarding free text are excluded. Old and
new identity/status identifiers are retained for account edits; private profile
details are represented only by the changed field name.

## Storage and backup

- Local JSON demo: private `security-events.jsonl` beside the running `db.json` in
  ETS_DATA_DIR (default `data`). It is excluded from Git and the production image.
  New files use owner-only POSIX permissions; Windows operators must protect the
  data directory with the same private ACLs used for the database/backups.
- PostgreSQL: private rows use the reserved `__security_event` collection in the
  existing database schema. They are excluded from the normal domain loader,
  bootstrap, user exports and JSON import. Normal database dumps include them.
  No schema reset or new migration is needed for this increment.
- Ordinary demo clearing, including `--include-history`, leaves security history
  and existing backup files intact. Account diagnostics still operate read-only.
- A complete local-demo backup now includes **both db.json and
  security-events.jsonl**, plus any separate private files. Stop the backend for a
  consistent local copy. An ordinary role-filtered JSON export is not this backup.
- No automatic deletion/pruning is introduced. Monitor storage growth and define
  protected archive/retention with the data owner before any operator removal.

The read-only API is `GET /api/admin/security-events`. Filters are `type`, `outcome`,
`account`, `from`, `to`, `limit` (1-100) and a returned opaque `cursor`. `from` is
inclusive and `to` exclusive; both are valid UTC ISO timestamps. File reads scan at
most 1 MiB per page; a filtered page may be empty while older history is available.

## Failure behaviour and limits

If the initial event cannot be persisted, a tracked account/login operation is
rejected before it changes account state. Backend startup also requires a writable
security store. If the final file append fails after a JSON account write has
already committed, the earlier Requested event remains; the response has
`X-Security-Log-Status: degraded` and the backend emits a redacted diagnostic.
The API does not falsely report that the committed account change failed.
Readiness becomes unavailable and the security view reports degraded writing until
a later security event is written successfully. Preserve the file and investigate
storage/permissions; do not keep retrying password resets blindly.

PostgreSQL API events share the application transaction, including rejected login
outcomes. Rolled-back successes do not remain successful security events; a redacted
failure is recorded after rollback when the database is available.

This is application security history, not a tamper-proof or cryptographically signed
forensic log. A host/database administrator can alter it. Direct offline account
edits, file restoration and legacy maintenance scripts are not retroactively audited
as in-app account changes. Protected off-host backups/monitoring are still required.
No existing passwords, user roles, projects or historical backups are changed by
installing this feature.
