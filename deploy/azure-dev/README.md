# ETS IPM on Azure DEV

This trial runs on one existing Linux F1 instance with Node 24 LTS. It serves React and the API on the App Service port. It does not use Vite at runtime, PostgreSQL, the legacy public folder, the laptop tunnel, a deployment slot or automatic GitHub deployment. It creates no Azure resources. The subscription may have other costs.

Use **synthetic work only**. Keep the existing DEMO and TEST running. The DEV site has its own local login, short-lived in-memory sessions and JSON storage. Sign in as a project lead with workflow settings access. Imports, account changes, file attachments and feedback screenshots are unavailable. The sample engineer is for assignments and cannot sign in.

## 1. Check without changing the web app

1. Use the Azure portal in the right subscription. Open Cloud Shell in **Bash** mode. Select the option to continue without a storage account for an ephemeral session. Stop if prompted to provision paid storage or upgrade. Stay in the same session for the upload.
2. Choose **Manage files → Upload** and select the supplied <code>ETS-Azure-DEV.zip</code>. Check the SHA-256 against the value provided with the download.
3. Run the following in Cloud Shell. Substitute your actual resource group and app name for the two example values. The development app name must start with <code>ets-ipm-dev-</code>.

```bash
sha256sum ETS-Azure-DEV.zip
work=$(mktemp -d)
unzip -q ETS-Azure-DEV.zip -d "$work" && cd "$work"
bash stage.sh check rg-example ets-ipm-dev-example
```

A passing check verifies Linux, Running, F1, Node 24 LTS, HTTPS Only and the archive checksum. A failure is a stop point. Do not post account IDs, tokens, raw logs, secrets or publish profiles.

## 2. Prepare the existing app

Confirm this is the personal DEV app. Check the current app's **Settings → Configuration → General settings** (or **Stack settings**). Record the exact Startup Command privately, including whether it is empty. Confirm the existing code runs from <code>/home/site/wwwroot</code>, persistent <code>/home</code> storage is enabled, and no other deployment runs automatically. Review Networking and restrict access to approved testers first. Keep HTTPS Only enabled. Do not use any DEMO credentials.

Pause changes to the legacy Azure site. If there is real data, storage outside /home, a database connection, other consumers, an unknown startup script, or no approved backup, stop for a separate review. Azure can pause free sites and the F1 plan has resource quotas.

## 3. Stage outside the existing application

Only after the check passes, use the same Cloud Shell and names.

```bash
bash stage.sh upload rg-example ets-ipm-dev-example
```

This sends the current startup configuration (command and stack) and checked archive to two randomly named private files under <code>/home/site</code> via the authenticated Kudu file API. It reads each back and compares bytes. It leaves <code>wwwroot</code> and the running command alone. If permissions, SCM or Azure policy block the operation, stop. Do not enable basic publishing credentials. Keep the printed commands and paths private.

## 4. Snapshot and initialise

1. In the app's **Development Tools → SSH → Go**, run only the parenthesised block printed by the upload. It verifies the archive again, creates a separate release folder and verifies a private snapshot of the old <code>wwwroot</code> and startup configuration against the source. The snapshot stays under <code>/home/ets-backup-…</code>. It is an on-host rollback copy. It excludes Azure platform settings, external databases and external storage. No application settings or secrets need changing.
2. Only after the snapshot is verified, run the separate <code>node …/launch.cjs init</code> command printed by the upload. Enter a unique password from your password manager twice (20 or more characters). Do this only in the interactive SSH prompt. Keep the password private. The app stores a salted hash. Initialisation refuses to overwrite existing records.
3. Wait for **Azure DEV storage verified**. Keep the printed paths, previous command and backup receipt. If anything fails, leave the old startup command in place.

### Legacy JSON in ETS_DATA_DIR

Leave the original Azure setting in place. When set, it must point to a dedicated folder under <code>/home</code> with a regular <code>db.json</code> file and no links. The snapshot adds a separate <code>legacy-data.tar.gz</code> and checks its contents against this directory. Keep the old site quiet until the switch. The initialiser checks the receipt, all three backup hashes and the legacy records before creating DEV data. Changes since the backup stop setup. Preserve any partial copies and review before retrying. Neither an override that hides the legacy path nor deleting the setting is necessary.

The API receives its own dedicated DEV path. Switching back to the original startup command retains the original data path. Store an independent backup before relying on this trial for anything beyond synthetic testing.

## 5. Activate and test

With the old command saved, replace only the Azure DEV Startup Command with the printed <code>node /home/ets-dev-…/launch.cjs</code> command **without init**. Saving restarts the DEV web app. Keep the current stack, plan, app settings and other deployments unchanged.

- Open the default HTTPS domain in a private browser. Check for the Azure DEV label. Verify <code>/health/live</code> shows the expected revision and <code>/health/ready</code> returns ready.
- Use **azuredev** with ID **9101** and your new password. Create one fictitious project, open the workflow and save a sample field.
- Restart only the Azure DEV app once. Sign in again. Verify the same project, workflow and field survived. A new session is expected. The database is under <code>/home/ets-ipm-dev-data</code>. Do not run init again.
- **Rollback** by restoring the exact prior Startup Command, including an empty value if applicable. Save and verify the previous site. No file restoration is needed for a normal rollback. Keep both data directories and the backup intact. Never restore an old copy over newer work.

## 6. Use the remaining free period

Start with a restart and workflow rehearsal, then check quota use, cold starts, denied access and backup recovery. Review subscription Cost Analysis and remaining credits after the first day and weekly. An alert does not cap spend. Before trial expiry export any needed synthetic results and decide whether to retire DEV. Do not place company records here or move DEMO traffic. A production plan needs approved hosting ownership and region, MFA, managed database, scanned file storage, recovery and business sign-off.

## Build and verify from source

In a clean checkout of azure-dev on Linux with Node 24, GNU tar, OpenSSL and Chromium, run the commands below. Use the local Chromium path or install Playwright's managed browser and omit the path variable. The builder reads only committed source and selected frontend assets.

```bash
npm ci
npm ci --prefix react
npm run azure:package
CHROMIUM_PATH=/usr/bin/chromium node deploy/azure-dev/verify.cjs "azure-artifacts/ets-dev-$(git rev-parse --short=12 HEAD).tar.gz"
node --test tests/azure-dev.test.cjs
```

Never deploy a checkout or point Deployment Center at this branch. The upload contains only the release archive, checksum, instructions and staging helper.
