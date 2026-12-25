# Codex handover — ETS IPM

> Continuation note, 25 December 2026: use [CODE_GUIDE.md](CODE_GUIDE.md) for current component/helper/type paths and [REFACTOR_REVIEW.md](REFACTOR_REVIEW.md) for maintainability findings. Later [security results](SECURITY_REVIEW_RESULTS.md) and [workflow review](WORKFLOW_REVIEW.md) supersede the original unassessed-review status and earlier evidence counts below. The product constraints and held delegated-administration proposal still apply.

Prepared: 17 December 2026 (Asia/Colombo). Owner/contact: Asel; business owner and demo reviewer: Stephan.

## Start here

Continue the existing ETS project management application. Keep it in demo until the client accepts the existing functionality. The current objective is consolidation, security verification and dependable operation. Avoid expanding the feature set.

Read this file, README.md, docs/DEMO_BACKLOG.md, docs/SECURITY_REVIEW_PLAN.md and any AGENTS.md present in the checkout before editing. The branch contained no repository AGENTS.md when this handover was prepared. Follow applicable instructions supplied by the actual Codex environment.

First verify the current Git branch, HEAD, working tree and available services. Preserve uncommitted work. Inspect the actual implementation and test coverage before claiming a defect or a completed requirement. Older STATUS/PENDING_WORK/FRD documents are dated history and may be superseded; resolve conflicts against current code, current instructions and the consolidated backlog.

## Repository and release state

| Item | Handover state |
|---|---|
| Repository | https://github.com/Asellpa/ets-ipm-demo |
| Normal update branch | react-migration — do not assume main is the working branch |
| Branch HEAD before this handover | d8a842e7dd0e196f4cf63ee679c8d84d13d34db2 |
| Last validated application-code revision | a90ece66fef297f35137c48e5929222673e4e742 |
| Subsequent change | d8a842e7dd0e196f4cf63ee679c8d84d13d34db2 retained the security checklists and backlog link; documentation only |
| Last validated CI evidence | https://github.com/Asellpa/ets-ipm-demo/actions/runs/49585182940 |
| Held feature branch | codex/delegated-user-administration |
| Held feature revision | 33eaea5a6b003b5590ca0d8354d6a4c427d7b5af |

The validated a90ece6 build passed TypeScript/production build, lint, all 46 backend tests including PostgreSQL with no skips, all 77 Chromium browser tests, dependency audits, the container build and Windows backup/ACL/restore-helper checks. The 77 browser tests also passed locally. This is revision-specific functional and selected negative-security evidence, not a full penetration test or a certification of the live laptop.

The latest change affecting UI pins the desktop sidebar to the viewport with independent scrolling and gives narrow screens a persistent Menu disclosure. Navigation resets document scroll, focuses the page heading and exposes the current page accessibly. Existing permission filtering and unsaved-change guards were retained. A test-only fix supplies Asia/Dubai alongside Dubai work dates in the completion-policy test.

No live installed revision was verified while preparing this handover. A repository update does not prove Asel has pulled, rebuilt or restarted the running app.

## Runtime and data

- Reported live demo host: Asel's Windows laptop, not an independently operated production server.
- Windows checkout: C:\Users\Asel\Desktop\IPM\ets-ipm-demo.
- Backend: Node.js API on 127.0.0.1:5174, started from the repository root with npm run dev.
- Frontend: React/TypeScript, Vite preview on 127.0.0.1:5175, started from the root with npm --prefix react run demo. That command builds first. When already inside react, use npm run demo instead.
- Public demo hostname: https://demo.etsdwc.com, through Cloudflare Access and a Windows cloudflared service.
- react/vite.config.ts explicitly allows demo.etsdwc.com for both dev and preview, and proxies /api to 127.0.0.1:5174 with changeOrigin:false.
- Existing demo terminal settings include HOST=127.0.0.1, APP_ORIGINS=https://demo.etsdwc.com and SESSION_COOKIE_SECURE=true. Preserve the actual hosting settings; do not copy production secrets into commands or documentation.
- HTTPS at the public hostname is separate from the local service protocol. The same-machine origin can use HTTP through the encrypted tunnel. Do not configure an HTTPS origin against a port without a TLS listener.
- Cloudflare Access identity/allowlist and application users are separate in the current demo arrangement. Creating an application account does not automatically grant Cloudflare Access or send an OTP. Verify the actual Access policy separately.
- Demo records normally persist in data/db.json, overridden by ETS_DATA_DIR; confirm the active directory and storage mode before any diagnosis.
- Historical demo attachments may be embedded in JSON; production/private-file paths depend on ETS_FILE_DIR and configuration. Backups must include records, referenced files and security history.
- Private local security history is security-events.jsonl beside the active db.json. It is excluded from normal user exports. Do not upload database files or raw private logs into chat or commit them.
- PostgreSQL, transactions/constraints, explicit conversion/reconciliation, private scanned files and an identity-gateway deployment path exist as production candidates. They are not evidence that the running demo was migrated.

Never store or repeat real passwords, hashes, cookies, database credentials or tunnel tokens in this handover, source, reports or frontend assets.

## Settled product decisions to preserve

1. **Workflow-led projects:** an existing workflow is selected when creating a project. Its ordered parent/child objects and configured fields appear in the project workspace. Saved instances retain their versioned snapshots; template edits must not silently rewrite existing work.
2. **Preserve templates:** do not reset, rename, replace or seed workflows as part of maintenance or a UI revamp. Projects and Internal are the established defaults; project types are admin-configurable and distinct from the commercial/internal security category.
3. **Departments/default tasks:** instantiate what the chosen workflow actually configures. Do not hardcode the three organisation-chart departments into every new project. Default task roles define eligibility rather than selecting an arbitrary person. Stephan must provide/maintain the real task list, estimates and dependencies.
4. **Sign-off:** parent objects require explicit sign-off by the assigned project manager or supervisor with the required object approval access. Admin status alone does not replace the named-lead requirement. Child work/required fields must be complete; sequential/parallel progression and final closure remain server-enforced.
5. **Task completion evidence:** require positive dated time or a permitted lead-approved zero-hours reason. Preserve actor, worker, recorder/approver, reasons, revisions and correction history. Changes/reopening invalidate obsolete approval evidence where implemented.
6. **Roles versus fields:** application capabilities, workflow-object access, field rules, commercial protection, locks and named sign-off authority are intersecting checks. Field permissions cannot grant a capability or bypass object/financial restrictions. Verify direct API reads/writes and exports, not just controls on screen.
7. **Account purposes:** Asel keeps the dedicated sysadmin account; Stephan has business Admin access and needs commercial, staff-hour and reporting visibility without becoming Sysadmin. The dedicated sysadmin is administration-only and excluded from resource assignment/manhours. Working named administrators can still be resources.
8. **Role identifiers:** built-in prof-admin means System Administrator; prof-app-admin means business Admin. The names are easy to confuse. Users currently have one permission profile; do not invent additive multi-profile assignment. Admin can manage bounded business profiles; protected system access remains separate. Job titles/reporting ranks do not automatically grant capabilities.
9. **Clients/documents:** use reusable client profiles and multiple focal contacts. Owner selectors use existing database users. Project-specific named document locations link to the customer's SharePoint; the Attachments label opens the configured location. Historical file APIs/storage still need security coverage even where the main UI uses links.
10. **Linked projects:** Internal-to-Projects linking was deliberately removed; its retired API returns 410. Do not reintroduce it from older requirements.
11. **Checklists:** per-role start/end templates; own daily records in My Work; separate reviewer/template permissions. Review does not allow completing another person's checklist. Dedicated sysadmin has no automatic operational checklist.
12. **Capacity:** configured Asia/Dubai working calendar, working days/holidays and reserve are lead/admin-managed. Three-consecutive-working-day overbooking warnings stay active until an authorised lead resolves the underlying conflict and records a reason. Reading notifications or ticking a checklist must not resolve them.
13. **Presentation:** keep shared Inter typography, consistent controls, labelled status/priority colours, light/dark/device appearance preference, profile-menu account actions and independently scrolling notification content with reachable close controls.
14. **No unsolicited demo resets:** accounts, clients, real project work, history and saved configuration are user data. Previous permissions to clear a specific demo snapshot do not constitute standing permission to clear future data.

## Explicitly on hold

### Delegated Tech Pub user administration

The complex Delegated User Administrator / approval-queue implementation was cancelled for normal updates pending Stephan's review.

- Its complete implementation is retained only on codex/delegated-user-administration at the held revision above.
- It had entered react-migration and was then backed out with c297d14ad8710234379775ac4a2212375565bbf1, restoring the earlier application tree.
- Do not merge, cherry-pick, assign accounts to or recreate that feature without a new user decision.
- The later simpler proposal — allow ordinary staff creation/profile updates, protect Stephan/Sysadmin/self permissions, leave existing account role/status/password changes and field configuration to Admin — is also **not implemented or approved**.
- The preview of the complex proposal was an isolated simulation, not a live deployment. It must not be treated as the accepted design.

Also on hold: org-chart view; larger daily-work/notification redesign; automatic urgent-work interruption/rescheduling; skills/certification matching; overtime/weekend approval. Any later rescheduling proposal needs lead confirmation.

Native Excel import, conditional workflow branching, formal timesheet approvals and feedback email integration need separate scope decisions. Do not report them complete merely because CSV imports, manual checkpoints, dated time or in-app notifications exist.

## Next work, in order

### 1. Evidence-based security review

The user supplied the original 18 risks, another 20 controls, and five planning cards. They are retained in docs/SECURITY_REVIEW_PLAN.md with priorities and overlap mappings. This full new review has **not been performed**. None of those checklist rows should be marked passed solely from this handover.

Begin with a source/route/configuration inventory and isolated P0 tests:
- Authentication bypass and sensitive unauthenticated endpoints.
- Privilege escalation and mass assignment.
- Exposed credentials, session lifecycle and host code-execution paths.
- Object/field-level authorisation across projects, tasks, users, clients, checklists, files, audit, reports and exports.

Then cover P1 input/browser/file/configuration/dependency controls. Establish applicability before treating AI, webhook, public-bucket, public-client-key or RLS items as missing functionality. RLS is not a universal substitute for API authorisation; a privileged database role may bypass it. Do not add cloud/AI services just to satisfy a generic checklist.

Use sanitised evidence, exact revision/storage/auth mode and clear expected/actual results. Label results Pass-with-scope, Fail, Not applicable-with-reason or Blocked. Fix confirmed defects in focused reversible changes with meaningful regressions; surface ambiguous business-policy decisions rather than silently changing them. Do not run destructive/load tests against the live laptop or rotate credentials/rewrite Git history as an automatic scan action.

### 2. Demo consolidation

Use docs/DEMO_BACKLOG.md as the current queue:
- Standardise unsaved-state/discard protection: ordinary user-profile and task editors do not consistently expose the guard used by settings/checklists. Cancelling navigation must preserve input; saving must clear dirty state.
- Revamp Tasks & Departments into a simpler project-first journey while retaining configured workflow structure.
- Revamp activity Audit & History with clear actors/records/before-after details, filtering and bounded paging. Preserve the distinct Sysadmin-only security-event viewer.
- Simplify Reports around Stephan's actual needs; ensure displayed totals/date filters match corresponding exports and never disclose commercial fields to unauthorised roles.
- Complete role-based acceptance and effective-permission explanations.
- Measure large-list rendering/scrolling and repeated report calculations before optimising polling or indexing.
- Finish responsive/keyboard/long-table presentation and update end-user guides to match final journeys.

Tasks & Departments, Audit & History and Reports remain visibly Under construction. Existing tools remain available for demo use. A new label/layout is not acceptance evidence.

### 3. Recovery and production later

The demo stays in demo. Reliable off-device backup, restore rehearsal and repeatable release/rollback procedures remain operational work. Independent always-on hosting, deployed PostgreSQL conversion, company identity/MFA, private malware-scanned files, monitoring, independent security assessment, realistic concurrent load and owner acceptance remain production launch gates. See docs/PRODUCTION_READINESS.md.

## Backup and release precautions

Read docs/DEMO_MAINTENANCE.md and docs/RECOVERY.md before operator actions.

- npm run demo:backup requires the backend stopped; retain its environment/directory/port settings. Stop the frontend before npm ci to avoid Windows esbuild.exe file locks.
- The helper creates a private local snapshot and verifies hashes/inventory/records/referenced files. It does not encrypt the snapshot, schedule a nightly job or prove a complete business restore.
- A prior verified local backup receipt was reported by Asel in December. No fresh live backup is verified by this handover. An off-device encrypted, restore-tested copy remains unverified.
- Do not schedule the existing stopped-backend JSON helper blindly against a running app. The requested nightly schedule (around 02:00 IST, UTC+05:30) is still unconfigured; confirm the scheduler time zone and agree the safe snapshot/pause procedure, retention and alerting first.
- C: and the ASUS Shadow Drive Z: were previously found to share the same physical storage via a VHDX. Do not call Z: an independent off-device backup.
- Do not run setup:demo, demo:clear, conversion/import scripts or restoration over the active data directory during routine updates.
- Use git pull --ff-only for operator updates and stop on errors. Preserve local work. Do not use reset --hard, forced pushes or automatic history rewriting to resolve a pull.
- Rebuild/restart the existing frontend terminal with npm --prefix react run demo after a frontend release; preserve the established Cloudflare settings. A backend restart can sign out application sessions.
- Default public access should remain through the approved gateway; do not open app/database ports to the Internet to work around a tunnel or allowed-host problem.

## Security-event investigations already available

Persistent security events record login outcomes, account changes/password resets, offboarding/reactivation and backend version/instance without passwords, hashes or session tokens. System Administrator can use Audit & History > Security events; business Admin cannot read that private stream. UTC timestamps and support request IDs aid investigation. Read docs/SECURITY_EVENTS.md.

Stephan's 4 December app-login failure remains unexplained. A reset through Manage Users restored access. A later read-only password check matched both the current database and the 23 November backup; that does not prove the exact state at the failed login or establish an automatic password change. Preserve evidence and avoid another unnecessary reset.

Host checks previously showed active Defender/firewall protection, but EDR enrollment and production security approval were not established. Do not describe a quick scan or test suite as EDR, a clean bill of health or regulatory compliance.

## Development and verification

Stack: React 18/TypeScript/Vite 7 with self-hosted Inter fonts; Node.js 22.12+ or supported 24; Node API/helper modules; JSON demo mode; PostgreSQL production candidate; Playwright Chromium regression suite. Check package.json and lockfiles for exact versions.

On an isolated development checkout/machine, from repository root:

```text
npm ci
npm ci --prefix react
npm run qa:react
npx playwright install chromium
npm run test:e2e
npm run qa:performance
```

- qa:react performs frontend build/lint and the backend test suite.
- Backend tests use synthetic temporary state. PostgreSQL tests require an explicitly isolated test database via the documented ETS_TEST_DATABASE_URL configuration; never point them at client data.
- Without that database, local results may show 43 passes and three PostgreSQL skips; the validated CI baseline ran all 46 with no skips. Report skips instead of counting them as passes.
- Playwright starts its own isolated backend/frontend and refuses reuse of a service on 5174/5175. Use a separate environment/free ports; never connect a test suite to the running client backend.
- Current CI uses Node 22, a disposable PostgreSQL 17 service, Chrome, dependency audits, a Docker build and separate Windows maintenance checks.
- The performance fixture has 200 synthetic projects/2,000 tasks and checks API reads/conditional refresh. It is not browser-load testing or production capacity certification.
- Keep secrets out of failure logs/traces, screenshots, test fixtures and commit messages.
- If downloads fail because of proxy/certificate restrictions, use the approved environment/CA configuration. Do not disable TLS verification.

## Useful code map

| Area | Starting points |
|---|---|
| App shell/navigation/appearance | react/src/App.tsx; react/src/components/AppNavigation.tsx; app-navigation.css; AccountMenu.tsx; Appearance.tsx; styles.css; typography.css; appearance.css |
| Project register/workspace | react/src/pages/Projects.tsx; ProjectPopup.tsx; ProjectWorkspace.tsx; ProjectDepartments.tsx; ProjectEditor.tsx |
| Workflow/fields/register settings | WorkflowDesigner.tsx; WorkflowFieldsEditor.tsx; FieldPermissions.tsx; RegisterConfiguration.tsx; ProjectSettings.tsx; BusinessSettings.tsx |
| Users/roles | react/src/pages/Users.tsx; Roles.tsx; permissionLabels.ts; auth-profiles.js |
| Enforcement/business rules | server.js; workflow-runtime.js; workflow-fields.js; field-access.js; field-configuration.js; financial-access.js; project-signoff.js; task-completion-policy.js |
| Tasks/time/capacity | Tasks.tsx; components/TimeLog.tsx; Resources.tsx; time-corrections.js; assignment-policy.js; resource-policy.js; capacity-planning.js; capacity-warnings.js; work-date.js |
| Clients/checklists | Clients.tsx; Checklists.tsx; clients.js; shift-checklists.js |
| Audit/security/files | Audit.tsx; components/SecurityEvents.tsx; security-events.js; request-security.js; object-attachments.js; production/files.cjs |
| Production/recovery | production/config.cjs; postgres-store.cjs; migrations; scripts; deploy; scripts/backup-demo.cjs; scripts/check-windows-security.ps1 |
| Tests/docs | tests/*.test.cjs; tests/e2e; .github/workflows/react-qa.yml; docs/guides/USER_GUIDE.md; react/src/help-content.json |

Unqualified React page/component names above live under react/src/pages or react/src/components respectively; verify exact paths before editing. Legacy public/ files are not the active React frontend.

## Working style expected by Asel

- Keep communication plain and concise; explain findings and practical consequences.
- Challenge contradictions respectfully. Do not assume every requested design or a generic security checklist is automatically right for this app.
- Carry out authorised reversible maintenance/fixes and meaningful QA; do not repeatedly ask routine permission.
- Ask for missing business decisions while continuing independent work. Reserve approval for genuinely disruptive/destructive/live deployment actions.
- Keep the UI clean and consistent; do not embed implementation/backlog noise in user-facing workflows.
- Separate implementation, test evidence, actual live verification and remaining limitations. Do not claim everything is secure or production-ready because checks pass.
- Update the current backlog/guides with evidence. Keep cancelled work on hold.
