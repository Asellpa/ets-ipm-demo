# Code guide

Updated 25 December 2026. Work on `react-migration`; preserve the current security fixes, workflow snapshots and client data. This guide describes the readability refactor, not a replacement architecture or a production deployment.

## Where to start

| Location | Responsibility |
|---|---|
| `react/src/App.tsx` | Application shell, session refresh and selected page. |
| `react/src/app/` | Navigation catalogue and page identifiers. Navigation visibility is not API authorisation. |
| `react/src/pages/` | One main screen/component per TSX file. Feature subfolders contain its dialogs, editors and object/task views. |
| `react/src/components/` | Reusable UI such as navigation, account menu, semantic controls, time logging and contacts. |
| `react/src/hooks/` | React lifecycle hooks, currently appearance/device-theme handling. |
| `react/src/lib/` | Small helpers without React rendering: CSV parsing, task ownership/UI access and semantic colours. |
| `react/src/types/` | Shared API and domain shapes, independent of page components. Types do not validate incoming JSON. |
| `react/src/api.ts` | Same-origin requests, errors, support references and conditional bootstrap caching. |
| `react/src/app.css` | Explicit global stylesheet order. Keep this cascade in one place when organising TypeScript imports. |
| `react/src/project-utils.ts`, `calendar.ts` | Existing shared progress/status and local-date helpers. Date-policy consolidation is still a follow-up. |
| Root policy modules | Server business rules for workflow progression, fields, commercial access, ownership, time, clients and checklists. |
| `server.js` | HTTP entry point, authentication, transport, response masking and remaining inline routes. It is still a large orchestration file. |
| `production/` | PostgreSQL/configuration/private-file production candidates and explicit migration/recovery tooling. |
| `scripts/` | Operator maintenance and development utilities. Formatting tools deliberately exclude live data and backups. |
| `tests/` | Isolated backend/browser scenarios and synthetic fixtures. Never target operator data. |
| `public/` | Retained legacy frontend, separate from the active React interface. |

## Component ownership

- Project settings forms now live in `pages/settings/`: ProjectTypes, ProfileFields, WorkCalendar and TaskCompletionRules. The former multi-component BusinessSettings file was removed and callers import the relevant form/type directly.
- Feedback has separate NewFeedback, FeedbackButton and FeedbackDetails files under `pages/feedback/`.
- The checklist run form lives under `pages/checklists/`; its snapshots/catalogue types live under `types/`.
- Resource leave and allocation editors live under `pages/resources/`, beside their date helpers.
- Project object details and task rows live under `pages/project-workspace/`; the parent page loads the instance and manages object selection.
- Workflow dialogs, summaries and non-rendering catalogue/field helpers live under `pages/workflows/`.
- Application capability editing lives in `pages/roles/ProfileEditor.tsx`; it does not edit object/field policy.
- Time-entry correction has its own component under `components/time/`.
- Login and Overview are separate pages. EmptyState and ToneBadge are reusable components. Appearance lifecycle logic is a hook rather than another export of the preferences component.

There is one React component per TSX file. Small prop types may remain with their component; shared domain types belong in `types/`. Keep declarations and pure helpers out of a component module when other screens need to import them.

## Follow one operation through the system

1. A page/component displays only the actions permitted by its returned session/object state. This improves the user experience but grants no authority.
2. `api.ts` sends the JSON request with same-origin credentials. The bootstrap ETag cache is cleared at identity changes and rejected sessions.
3. `server.js` applies transport/origin checks, establishes the authenticated context and selects the handler.
4. The domain helper/handler validates the requested fields, capabilities, record visibility, workflow locks, named-lead authority and expected revision as applicable.
5. The configured store persists the accepted change. The PostgreSQL adapter commits before releasing the successful response; its advisory lock currently serialises whole-domain transactions.
6. Reads/exports apply record and field masks before returning data. Audit and private security events have different access and storage boundaries.

Important functions have comments explaining these boundaries. In particular, `safeAudit` redacts fields after event visibility is checked; it is not a complete access check by itself. Frontend task-access helpers decide which controls to offer; the backend repeats the real checks.

## Invariants to preserve

- Existing projects use saved workflow instances. Catalogue editing must not rewrite their structure or values.
- Parallel sibling groups and sequential prerequisites determine readiness. Parent/final sign-off still requires the configured work and an authorised named project lead.
- Task completion needs dated work or current authorised zero-hours evidence. That evidence is bound to the task scope and cannot be injected through arbitrary request properties.
- A role, field rule or register setting cannot independently bypass object/financial protection.
- Calendar and task-rule forms wait for saved state and ignore obsolete effect responses. Keep the existing race regressions.
- Checklist scopes are separated before paging; a stale response must not restore an older scope. Submitted runs retain their saved time zone/version.
- Dedicated sysadmin is not an operational resource. Credential creation must remain explicit; account deactivation must revoke old sessions.
- The delegated Tech Pub account-administration proposal stays on hold.

## Formatting and comments

Run these from the repository root after both dependency installs:

```text
npm run format:check
npm run format
```

The first command reports differences; the second applies the existing Prettier standard. The utility checks owned application JS/CJS, React TS/TSX/CSS/JSON and retained public JS/CSS. It never walks operator data, backups, private files, node_modules or generated builds. Tests, documentation, migration SQL, licenses and lockfiles are not rewritten by this command. CI enforces the same check.

Comments should explain a business invariant, security boundary, non-obvious transformation or lifecycle constraint. Prefer clear names and focused modules over narrating every assignment. Change the explanation when changing the rule; never label a control secure solely because its comment says so.

## Verification

Use `npm run qa:react`, `node --test react/tests/preview.test.mjs` and `npm run test:e2e` in an isolated environment. The PostgreSQL tests require the disposable test service described in CI; report skipped checks honestly. Preserve the existing production/browser/security-header tests. See [the refactor review](REFACTOR_REVIEW.md) for weak points and evidence scope, and [the security results](SECURITY_REVIEW_RESULTS.md) for the separate security assessment.
