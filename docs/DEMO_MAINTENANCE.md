# Windows demo maintenance and backup

These commands apply to the local JSON demo, not a PostgreSQL deployment. Do not
clear records or reset passwords as routine maintenance. Never upload database
files, backup folders, Defender resource paths or tunnel tokens into chat.

## Preserve the live data before updating dependencies

1. Ask users to save work. In the backend terminal, press Ctrl+C. Keep that backend
   stopped until the backup command finishes. Stop the frontend before npm ci to
   avoid the Windows esbuild file lock. The tunnel service can remain running.
2. Pull the reviewed maintenance release using git pull --ff-only. Stop on errors.
   Pulling this release does not run a data migration or install packages. The
   backup helper uses Node built-ins and runs before npm ci.
3. From the repository root run:

   ```powershell
   npm run demo:backup
   if ($LASTEXITCODE -ne 0) { throw "Backup not verified. Stop here." }
   ```

   Default destination: a sibling `ets-ipm-backups` directory outside the app.
   To choose a protected external/encrypted volume, use
   `npm run demo:backup -- --backup-dir "E:\IPM-backups"` instead.
   The helper takes ETS_DATA_DIR/ETS_FILE_DIR/PORT from the current terminal;
   preserve the backend's settings and set PORT if it differs from 5174.
4. Keep the JSON receipt. `verified: true` means file hashes, inventory, database
   structure, and referenced inline/private attachment contents matched in that
   snapshot. Security history and older backups in the data directory are copied.
   `securityHistoryPresent: false` needs investigation; do not silently treat
   missing security history as expected after deploying security-event logging.
5. An independent read-only check is:

   ```powershell
   npm run demo:backup -- --verify "FULL-PATH-TO-THE-SNAPSHOT"
   ```

   Never start the application directly against the backup folder. Restore into
   a new isolated directory for testing. Verification does not prove that every
   business workflow can be recovered; company acceptance still needs a restore
   drill with representative records, permissions, and downloads.

New snapshot directories receive private POSIX permissions or a Windows ACL for
the current account and SYSTEM before records are copied. Historical backups and
source records are never changed or pruned. Copy failures retain an INCOMPLETE.txt
marker and return failure. Do not restore incomplete snapshots blindly.

These local copies are **not encrypted by the helper** and are not an off-site
backup. Use a protected encrypted volume and a separately secured off-device copy.
Keep deployment secrets/configuration and their recovery instructions separately;
the helper does not collect .env files or cloudflared credentials. File hashes
detect accidental corruption, not a malicious operator rewriting both files and
manifest. The helper does not silently stop/restart processes or schedule jobs.

## Install the reviewed dependency fixes

After the backup succeeds, run npm ci and npm ci --prefix react from the project
root. Stop on any failure. Restart npm run dev in the existing backend terminal;
restart npm --prefix react run demo in the existing frontend terminal so their
Cloudflare origin, secure-cookie and host settings remain in place. The demo
backend defaults to 127.0.0.1 unless HOST is explicitly set; production container
binding is unchanged. A restart
signs out local sessions. Review security events for the new backend version.

## Check the actual Windows host

Open PowerShell as Administrator on the hosting laptop and run:

```powershell
.\scripts\check-windows-security.ps1
```

This reads Defender protection/signature status, limited threat history, scan
start/finish/stop event IDs, firewall profiles, application/database listener
addresses, relevant service status and disk-encryption status. Missing/denied
checks are reported as unavailable, never as a pass. No process command lines,
service executable arguments, detection resource paths or credential values are
collected. Keep output private. Do not weaken an organisation execution policy
to run it; use the approved administrator process or individual documented cmdlets.

Optional: add -QuickScan to update Defender definitions and request a quick scan.
Existing Defender remediation policy applies; this can quarantine detected files.
No Defender exclusions, firewall rules, users, passwords or tunnel settings are
changed. A returned scan command alone is not completion evidence: check the new
QuickScanEndTime and matching Defender scan events. Event 1001 means finished;
1002 means stopped. A clean quick scan cannot prove the host is uncompromised.

EDR is not established by an antivirus scan or by the presence of the Sense
service. Verify enrollment, last sensor contact, alerts and policy in the actual
EDR management console. This collector installs no EDR product. If there are
active detections or unexplained account changes, preserve evidence and involve
the organisation's incident owner before deleting files, resetting data or
restoring over the application.

References: Microsoft Defender on-demand scans, Get-MpComputerStatus,
Get-MpThreat, and Defender scan troubleshooting/event IDs in Microsoft Learn.
