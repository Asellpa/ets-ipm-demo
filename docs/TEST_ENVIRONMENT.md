# ETS IPM TEST

Use TEST to try a change before deciding whether to update the demo. Look for the yellow **TEST** banner before editing anything. Enter invented data only.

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

1. At the first prompt, choose a new TEST-only password of at least 12 characters. Type it twice. Input is hidden. Never reuse a demo password.
2. Open [TEST on this computer](http://127.0.0.1:5275). Sign in as `tester` with user ID `9001` and the password you just set.
3. Test Admin has the business Admin profile. Test Lead and Test Engineer are synthetic assignment targets with no sign-in credentials. The app uses its built-in workflows. No live accounts, custom templates, files or projects are imported.
4. Try duplicating Projects in Project Settings, adding a recurring task and saving the workflow. Check it in + New project, save a synthetic project, archive the copy and confirm the saved project still opens. See the [workflow review](WORKFLOW_REVIEW.md).
5. Stop TEST with Ctrl+C in its own terminal. Start it again with `npm run staging` in the TEST folder. The existing password and test records persist.

## Get later changes

Stop only TEST. Verify that the current folder is the separate TEST clone, the branch is `staging` and there are no unexpected local edits before pulling.

```powershell
Set-Location "$HOME\Desktop\IPM\ets-ipm-test"
git status --short --branch
git pull --ff-only origin staging
npm ci
npm ci --prefix react
npm run staging
```

Keep `.ipm-test/` private. It contains the test database, salted password verifier, security history and private files. The launcher keeps TEST builds in `react/dist-test/`. It ignores demo database and file locations and starts the API with local authentication. If port 5275 is busy, check whether TEST is already open. Never run demo setup or clearing commands to update TEST.

## Access and promotion

Local TEST is available on its own host. A private Codex Cloud preview needs HTTP port 5275 configured for that chat. An operator can use the exact private preview hostname in `CODEX_PREVIEW_HOST` with `npm run staging -- --cloud` on the Cloud machine. Only the frontend listens beyond loopback in that mode. A sleeping or replaced Cloud computer may need a restart or a new copy. A separate protected site for other people requires its own access policy and hosting.

After review, promote only approved code to `react-migration` through a separate reviewed change. Follow the [demo maintenance procedure](DEMO_MAINTENANCE.md) before updating the running demo. Test records and accounts never move with the code.
