# Investigate a local demo login failure

Keep the backend and frontend running. Use a separate terminal at the repository root:

```powershell
node scripts/diagnose-login.cjs --user Stephan
```

Enter the password locally at the hidden prompt. Never paste it into chat or put it
in command arguments. The tool reads the current `data/db.json` and recognised
maintenance backups in that directory. `ETS_DATA_DIR` or `--data-dir PATH` selects
a different local data directory. It does not read PostgreSQL.

The output contains account identity/status, file modification dates, saved login
and password-reset timestamps, and `matches` / `does not match` / missing or invalid
credential results. It excludes passwords, hashes, salts and unrelated records.
No file, account, audit record, login counter or running service is changed. File
symlinks are ignored. Up to 100 recent backups plus the current file are checked.

## Interpret the evidence

- Resetting to the same password produces a fresh random salt and hash. Comparing
  raw old/current hashes cannot establish whether the underlying password changed.
- A backup match proves that the supplied password verifies against that saved
  record. It does not prove the exact value submitted during a failed login or
  establish the account state immediately before the failure.
- A mismatch identifies a different or damaged saved credential; it does not say
  who changed it or whether a restore, another data directory or input difference
  caused the incident. Check snapshot dates and the account reset/change audit.
- If no pre-incident backup exists, this tool cannot recover the overwritten hash.
- Demo failed-login attempts are not currently persisted in the audit. Successful
  login overwrites `lastLoginAt`; an administrator password reset records
  `passwordChangedAt` and an audit event. Direct file replacement/editing is not
  recorded as an administrator reset.
- The login requires username/name, User ID and password, with an active account.
  The throttling response is HTTP 429 with a distinct message. Invalid credentials
  and inactive/missing accounts use the same generic HTTP 401 message.

Use `--password-stdin` only for controlled local automation with a secure input
source. Piped input has one final line ending removed; other spaces are preserved.
Retain private backups and existing audit history until the incident is reviewed.
