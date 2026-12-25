# Maintenance review — 13 December 2026

Scope: react-migration source, isolated synthetic tests, dependency advisories,
backup tooling, and a single unauthenticated HTTPS request to demo.etsdwc.com.
The application remains on the operator's Windows laptop. No live records,
passwords, historical backups, Cloudflare policies or endpoint settings were
changed by this review.

## Confirmed dependency findings and targeted fixes

- Frontend developer tooling: cross-spawn 7.0.6 was reported critical/high for
  Windows command/argument injection (GHSA-ghv9-86vm-4v8m,
  GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f). The lockfile now resolves 7.1.2.
- The existing TypeScript parser override pinned minimatch 11.0.1, reported high
  for excessive pattern compilation time and moderate for escaping behaviour
  (GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4). The override now selects 11.0.10, also fixing the low-severity shared-cache
  advisory GHSA-3924-r96c-gp9w affecting intermediate releases.
- These findings concern build/lint tooling. This review did not establish an
  exploited path from an IPM web request or evidence of host compromise.
- After the targeted updates, backend and frontend npm audits reported zero known
  advisories at all severities. Audits are point-in-time dependency
  checks, not a full assessment of custom code or a malware scan. CI now checks
  backend and frontend dependency advisories at high severity or above.

The demo backend now defaults to the loopback interface when HOST is unset.
Cloudflare Tunnel and the frontend API proxy continue to use localhost. Explicit
HOST settings remain authoritative; production container defaults are unchanged.
This does not establish the binding of the already-running laptop process.

## Application and performance checks

The pre-change production build, lint and 40 available backend tests passed;
three PostgreSQL tests require the dedicated CI database. The security regression
suite exercises authentication/throttling, origin checks, role and field access,
private exports/attachments, durable security events and account boundaries.

The synthetic benchmark used 200 projects and 2,000 tasks: median bootstrap read
89 ms, p95 163 ms, ten concurrent reads 827 ms. A conditional refresh returned
304 with a zero-byte body. These figures describe this isolated runner only and
do not establish laptop performance, write concurrency or production capacity.

The public HTTPS requests to /, /api/bootstrap and /api/export.json returned 302
redirects to Cloudflare Access. This
confirms that an unauthenticated request encountered the access gate at that
moment. It does not verify allowed-user policies, MFA, the authenticated app,
all paths, origin reachability or the absence of a direct-network bypass.

## Backup and endpoint evidence boundaries

New local backup tooling copies all data files, security history and configured
private blobs; checks file hashes, inventory and attachment contents; protects
new folders; and refuses a listening backend and unsafe paths. It never clears
records or prunes backups. Tests restore synthetic records into a separate
directory and sign in without modifying the source or snapshot. Windows CI
additionally exercises its ACL path and the Windows PowerShell security collector.

The isolated workspace has no live db.json. A verified live-data backup is still
pending the operator running the command on the Windows laptop and providing
its redacted receipt. Local backup copies are not automatically encrypted and
need a protected off-device copy plus separately retained deployment secrets.

The Windows collector reports protection, signatures, limited detection history,
scan events, firewall profiles, relevant listeners/services, encryption status,
OS build, recently installed updates and disk-space status.
By default it only reads. -QuickScan requests a signature update and antivirus scan
under existing Defender policy. It installs no EDR and cannot establish sensor
enrollment or a clean host. Actual laptop results, EDR console status and backup
receipts remain unverified until supplied by the operator.
