# ETS Integrated Project Management

React/TypeScript application with a Node.js API for configurable project workflows, tasks, resource planning, role/field access, attachments, time records, clients and shift checklists.

## Current status

The local demo remains available. The production candidate adds PostgreSQL persistence, private scanned files and an identity-gateway integration. It is **not a deployed or independently security-approved production system**. Company identity/MFA, TLS/VPN, backup scheduling, restore acceptance, security assessment and user acceptance remain deployment gates. See [production readiness](docs/PRODUCTION_READINESS.md).

## Try changes safely

Use a separate [TEST checkout and launch instructions](docs/TEST_ENVIRONMENT.md) on the `staging` branch. The TEST launcher uses synthetic data and port 5275. Leave the existing demo running.

## Documentation

- Code navigation and conventions: [code guide](docs/CODE_GUIDE.md).
- Maintainability findings: [refactor review](docs/REFACTOR_REVIEW.md).

- Codex continuation: [engineering handover](docs/CODEX_HANDOVER.md).
- Current demo queue: [demo backlog](docs/DEMO_BACKLOG.md).
- Security assessment [plan](docs/SECURITY_REVIEW_PLAN.md) and [review results](docs/SECURITY_REVIEW_RESULTS.md).

- Users and administrators: **Help & guides** in the application, or [user guide](docs/guides/USER_GUIDE.md).
- IT/deployment: [production operations](docs/PRODUCTION_OPERATIONS.md).
- Recovery: [backup and restore](docs/RECOVERY.md).
- Windows demo backup and endpoint checks: [maintenance](docs/DEMO_MAINTENANCE.md).
- System Administrator investigations: [private security-event history](docs/SECURITY_EVENTS.md).
- Engineering scope and launch gates: [production readiness](docs/PRODUCTION_READINESS.md).
- Earlier FRD/parity/QA documents are historical evidence, not current installation instructions. Their old test counts and demo-hosting descriptions do not establish production readiness.

## Local development / existing demo

Requires Node.js 22 or 24. From the repository root:

```powershell
npm ci
npm ci --prefix react
npm run dev
```

In a second terminal, also at the repository root:

```powershell
npm --prefix react run demo
```

Open http://localhost:5175. The frontend proxies API calls to the backend on 5174. Do not add another `react` directory prefix if your terminal is already inside `react`; run `npm run demo` there.

Local development uses `data/db.json` (or `ETS_DATA_DIR`) unless DATABASE_URL is configured. Keep existing data. **Do not run setup:demo on an environment containing records you want to retain.** It is a deliberate demo reset command, not installation or upgrade.

Obtain named access from the administrator. Local sign-in requires a configured password. Existing password hashes are preserved. Before an update, confirm that an authorised administrator has a unique working credential. A previously saved demo password remains valid until deliberately changed.

For a **new disposable development directory only**, the synthetic seed has no shared sign-in. Start and stop the backend once in that empty directory using `ETS_DATA_DIR` and a copy of `data/seed.json`. Keep the same directory setting for the interactive one-time `npm run setup:demo` and subsequent startup. This command clears project work. Never use it for existing demo data or as a password recovery tool. Use the new administrator account to provision individual access. Automated tests prepare their own temporary credentials.

### Clean demo handover

Stop both demo terminals before updating or cleaning data. From the root, run:

```powershell
node scripts/clear-demo-projects.cjs --confirm-clear-projects --include-history
```

This local JSON-demo command makes an exact database backup before clearing projects/tasks, time and workflow-instance history, audit records, notifications, feedback, checklist activity, leave bookings and import history. Project numbering restarts at 1 / EER-001. Users/passwords, roles, clients/contacts, workflow and checklist templates, settings and setup markers are preserved. Without `--include-history`, the command retains audit, feedback, checklist activity and leave bookings. Add `--include-clients` alongside `--include-history` to also clear client profiles and their focal contacts for a completely fresh demo. Without that explicit flag, clients are retained. No cleanup runs automatically on pull or startup.

The backup path is printed; keep it protected until handover is accepted. SharePoint documents and old external private-file blobs are not physically deleted. The command refuses production, PostgreSQL configuration and a listener on the configured backend port (5174 by default). For a custom backend port, use the same PORT environment setting as that backend.

## Verification

```powershell
npm run qa:react
node --test react/tests/preview.test.mjs
npx playwright install chromium
npm run test:e2e
```

Browser/API tests use isolated synthetic data; stop local servers on 5174/5175 before browser QA. PostgreSQL integration tests require an explicitly configured **isolated** test database; see the [isolated validation instructions](docs/SECURITY_REVIEW_RESULTS.md#repeatable-validation). Tests do not authorise deployment or prove regulatory compliance.

## Production

Do not use Vite development/preview servers or a development tunnel for production. Build the React frontend and run the supervised backend behind company-managed HTTPS and an MFA identity gateway. PostgreSQL and file/scanner services must remain private. Start with the operations runbook; do not point migration commands at existing production data.
