# ETS IPM TEST

Use TEST to try a change before deciding whether to update the demo. For the Windows tunnel, follow [Configure test.etsdwc.com](#configure-testetsdwccom). Look for the yellow **TEST** banner before editing anything. Enter invented data only.

| | TEST | Demo |
| --- | --- | --- |
| Branch | `staging` | `react-migration` |
| Windows checkout | Separate `ets-ipm-test` folder | Existing `ets-ipm-demo` folder |
| Local address | `http://127.0.0.1:5275` on the computer running TEST | Existing frontend on port 5175 |
| API | Own process on a private, automatically allocated loopback port | Existing backend on port 5174 |
| Storage | `.ipm-test/` inside the TEST checkout | Existing demo data directory |
| Access | Dedicated test credentials and session cookie | Existing demo accounts and Cloudflare Access |

A push to `staging` runs GitHub QA. It leaves the demo branch, running servers and records alone. The branch contains code. Each running copy has its own private records and needs a restart to use a new revision.

## First run on Windows

Leave both demo terminals and the tunnel running. Open **a new PowerShell window**. With Git and Node.js 22.12+ or 24 installed, run these commands one at a time. Stop if a command fails. If the TEST folder already exists, use the update steps below.

```powershell
Set-Location "$HOME\Desktop\IPM"
git clone --single-branch --branch staging https://github.com/Asellpa/ets-ipm-demo.git ets-ipm-test
Set-Location .\ets-ipm-test
npm ci
npm ci --prefix react
npm run staging
```

1. At the first prompt, choose a new TEST-only password of at least 12 characters. Type it twice. Each character appears as `*`. Never reuse a demo password.
2. Open [TEST on this computer](http://127.0.0.1:5275). Sign in as `tester` with user ID `9001` and the password you just set.
3. Test Admin has the business Admin profile. Test Lead and Test Engineer are synthetic assignment targets with no sign-in credentials. The app uses its built-in workflows. No live accounts, custom templates, files or projects are imported.
4. Try duplicating Projects in Project Settings, adding a recurring task and saving the workflow. Check it in + New project, save a synthetic project, archive the copy and confirm the saved project still opens. See the [workflow review](WORKFLOW_REVIEW.md).
5. Stop TEST with Ctrl+C in its own terminal. Start it again with `npm run staging` in the TEST folder. The existing password and test records persist.

## My roadmap

In the yellow TEST workspace, sign in as `tester` (9001) and open **My roadmap**. **All items** shows the project plan. **My actions** narrows it to your work. Select a status count to filter, change the status directly in a row, or open a title to edit its owner, priority, deadline and notes. **New item** adds an action. Owners are planning labels. No one is notified or given new access.

The initial plan is a suggested checklist drawn from the handover, backlog and recent review. It does not sync with GitHub or mark deployments complete. The first save creates `.ipm-test/roadmap.json` on this host. Later releases leave your saved plan alone, including an intentionally empty list. Only the original TEST Admin can use the tracker through the app. Anyone sharing that login or administering the host and its backups can see the plan. Keep sensitive data out of it. A conflicting save from another tab prompts you to keep a copy of your edits before reloading.

**Back** returns to an open editor's parent view or the previous application page in this session. It stays inside ETS. Use the close control for modal dialogs. Signing out or changing permissions clears the page history.

## Get later changes

For an existing installation, save work and stop only TEST. Leave the tunnel running. Verify that the current folder is the separate TEST clone on `staging`. Use the full reviewed TEST commit in place of the placeholder.

```powershell
Set-Location "$HOME\Desktop\IPM\ets-ipm-test"
git status --short --branch
$testPin = '<approved 40-character TEST commit>'
git fetch --no-tags origin staging
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed' }
$helper = git show ($testPin + ':scripts/safe-update.cjs')
if ($LASTEXITCODE -ne 0 -or !$helper) { throw 'Update helper unavailable' }
$helper | node - test $testPin
if ($LASTEXITCODE -ne 0) { throw 'Stop and check the snapshot or update error' }
```

Wait for the verified revision and matching files message before restarting. Run `npm ci` and `npm ci --prefix react` if dependencies changed. Stop on any error. Run `npm run staging:tunnel` for the tunnel or `npm run staging` for local use.

The helper uses the current checkout's backup utility before a fast-forward. It verifies the database, security history, attachments and local settings before and after the change. It stops on mismatched storage, legacy workflow conversion, tracked edits or a running app. Keep both printed directories private, including the environment copy with local `.env*` files. TEST snapshots go under `../ets-ipm-test-backups`. The separate DEMO mode uses `../ets-ipm-backups` and records selected settings from the original backend terminal. The snapshots are local, unencrypted and exclude Cloudflare, Windows and service configuration. Retain a protected off-device copy.

Keep `.ipm-test/` private. It contains the test database, salted password verifier, security history and private files. The launcher keeps TEST builds in `react/dist-test/`. It ignores demo database and file locations and starts the API with local authentication. If port 5275 is busy, check whether TEST is already open. Never run demo setup or clearing commands to update TEST.

## Reset the TEST password

If you are signed in as `tester`, check the yellow TEST banner and open **Manage Users**. On the **Test Admin** row choose **Reset password**, enter a new password and select **Update password**. Sign in again.

If you are locked out, use PowerShell on the laptop hosting TEST. Save any open TEST work, then press Ctrl+C in **only the TEST terminal**. This signs out TEST sessions. Leave DEMO and the tunnel running.

Run each line separately and stop on any error. Check that the status shows the `staging` branch. If the recovery command is missing, use the verified update procedure above first.

```powershell
Set-Location "$HOME\Desktop\IPM\ets-ipm-test"
git status --short --branch
npm run staging:reset-password
```

1. At **New password for tester**, type a unique TEST password of at least 12 characters. Each character appears as `*`. Leading and trailing spaces do not count toward the minimum. If Ctrl+V produces no stars, type directly or use the terminal's Paste menu. Keep the password out of shell commands and chat.
2. Press Enter once. At **Confirm TEST password**, repeat the password and press Enter. An empty, short or mismatched entry prompts you to try again. Ctrl+C cancels without saving.
3. Wait for **TEST password updated for tester / 9001**. Then run `npm run staging:tunnel` for the Windows tunnel or `npm run staging` for local use. Sign in as `tester` with User ID `9001`.

The command only updates the original active TEST Admin's password and change timestamp. It records the reset in the private TEST security history. Projects, workflows, permissions, other accounts and files stay in place. If Cloudflare denies access before the ETS login page, check the TEST Access policy separately.

## Configure test.etsdwc.com

The domain should reach the **Windows TEST copy** through Cloudflare Access and the existing Windows tunnel. The Codex preview is a separate, personal instance with its own data. Keep the demo terminals, route, DNS and policy unchanged.

### 1. Start TEST on the tunnel host

Use a new PowerShell window on the laptop running the demo tunnel. On first use, run the following one line at a time. Stop on errors.

```powershell
Set-Location "$HOME\Desktop\IPM"
git clone --single-branch --branch staging https://github.com/Asellpa/ets-ipm-demo.git ets-ipm-test
Set-Location .\ets-ipm-test
npm ci
npm ci --prefix react
npm run staging:tunnel
```

If you already have the TEST folder, skip the clone. Stop only its TEST terminal, follow [Get later changes](#get-later-changes) and use `npm run staging:tunnel` in place of `npm run staging`. Only one mode runs on port 5275 at a time.

The first start asks for a TEST-only password for `tester`, user ID `9001`. The tunnel mode binds the frontend to `127.0.0.1:5275`, allows the TEST hostname and sets secure cookies for the HTTPS address. Keep this terminal open. Check the local response from a second PowerShell window.

```powershell
curl.exe --fail --silent --show-error --header "Host: test.etsdwc.com" http://127.0.0.1:5275/ | Select-String -SimpleMatch 'Use synthetic data only'
```

Expect the TEST banner text. This verifies the local origin only. Sign in through HTTPS after the access and routing steps.

### 2. Protect the hostname before publishing

In [Cloudflare Zero Trust](https://one.dash.cloudflare.com/), use the account that manages the demo.

1. Open **Access controls → Applications → Add an application → Self-hosted**. Name it **ETS IPM TEST**.
2. Add the public hostname `test.etsdwc.com`. Leave the path blank to protect the whole host, including `/api`. Check for existing matching applications or bypass rules.
3. Add an **Allow** policy with **Include → Emails** for approved testers only. Select the approved login method used for the demo. Save the application. Keep the TEST allowlist separate so changes do not affect demo access.

### 3. Add a route to the existing dashboard-managed tunnel

Open **Networks → Connectors → Cloudflare Tunnels**. Select the healthy tunnel serving `demo.etsdwc.com` on this laptop. Choose **Edit → Published application routes → Add a published application route**. Older dashboards may call this **Public Hostnames**. Add a new route.

| Field | Value |
| --- | --- |
| Subdomain | `test` |
| Domain | `etsdwc.com` |
| Path | Leave blank |
| Service type | `HTTP` |
| URL | `127.0.0.1:5275` |
| HTTP Host Header | Leave unset to preserve `test.etsdwc.com` |

Save the route. The dashboard normally creates the proxied DNS record. If a record already exists, check what it serves before changing it. Keep the demo route on 5175. Cloudflare handles HTTPS at the edge. The same-machine hop uses HTTP. No router or firewall port needs opening. Keep the API private.

If the tunnel is locally managed, the dashboard route editor may be unavailable. The equivalent ingress rule uses hostname `test.etsdwc.com` and service `http://127.0.0.1:5275` before the catch-all. Coordinate the DNS route and any connector reload with the operator to avoid interrupting DEMO. If multiple machines run this tunnel, every connector must reach the same TEST origin or the laptop needs its own tunnel.

### 4. Verify the separation

- From a fresh signed-out private browser, visit `https://test.etsdwc.com/` and `https://test.etsdwc.com/api/bootstrap`. Both must be protected by Access. Check the Access policy tester for an approved and an unapproved identity. If the app is reachable before Access, remove the new TEST route until the policy is fixed.
- After Access, look for the yellow TEST banner. Use the Windows TEST credentials and create one synthetic project. Check that the demo still opens separately and does not show the test project. Never enter customer data into TEST.
- For a 502 response, check the TEST terminal, loopback check and service type. For a blocked host, check the launch command and Host header override. If you see DEMO, stop and check the route port.
- The laptop, tunnel and TEST process must stay up for the domain to work. Each later update needs a restart of TEST in tunnel mode. A Git push alone leaves the running Windows copy unchanged.

## Access and promotion

Local TEST is available on its own host. A private Codex Cloud preview needs HTTP port 5275 configured for that chat. An operator can use the exact private preview hostname in `CODEX_PREVIEW_HOST` with `npm run staging -- --cloud` on the Cloud machine. Only the frontend listens beyond loopback in that mode. A sleeping or replaced Cloud computer may need a restart or a new copy. A separate protected site for other people requires its own access policy and hosting.

After review, promote only approved code to `react-migration` through a separate reviewed change. Follow the [demo maintenance procedure](DEMO_MAINTENANCE.md) before updating the running demo. Test records and accounts never move with the code.
