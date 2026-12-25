# Demo consolidation — 15 December 2026

Keep the app in demo until Stephan accepts the existing journeys. This is the current consolidated queue; older entries in PENDING_WORK.md are dated engineering history. This review uses the repository and isolated synthetic data, not the current records on Asel's laptop.

## Current change

The [workflow and project creation review](WORKFLOW_REVIEW.md) covers copying and retiring templates, setting type defaults and checking recurring work before saving a project. Real task lists, role eligibility, estimates and dependencies still need Stephan’s confirmation.

Navigation remains in view on desktop, with its own scroll area for short screens and long menus. Small screens have a sticky Menu disclosure instead of a tall navigation block above the page. Selecting a page resets document scroll and focuses its heading. Existing permission filtering and unsaved-change confirmations remain in place; empty navigation sections are omitted. Keyboard users can skip navigation, and close the mobile menu with Escape. This does not add delegated account administration, change roles or rewrite workflows.

The completion-policy API test now supplies Asia/Dubai with its Dubai work date for both entry creation and correction. The rollback build's failed assertion was at the time-entry creation call; omitting the zone could make that date appear to be in the future to a UTC backend around midnight. No time validation or completion rule is relaxed.

## Demo work in priority order

| Priority | Area | Current position | Next concrete work / acceptance |
|---|---|---|---|
| 1 | Tasks & Departments | Existing tools work; still labelled Under construction. Tasks can also be managed within configured project objects. | Agree one project-first task journey, simplify the cross-project screen and remove duplicate actions. Keep workflow configuration as the source of department/object structure. Verify assignment, estimates, dates, dependencies, time, cancellation and completion end to end. |
| 1 | Audit & History | Activity has text/date filters and changed-field details. Persistent security events already have separate restricted access and bounded reads. | Redesign activity browsing with clear actor, affected record, event and before/after values, then add bounded paging and useful record/type filters. Preserve commercial/object/field privacy and the separate Sysadmin-only security viewer. |
| 1 | Reports | Filters, progress/hour summaries, time entries and permission-gated exports already exist; still labelled Under construction. | Agree the reports Stephan actually needs, reduce overlapping views and clarify each metric/date range. Verify displayed totals equal the same filtered export and financial data stays restricted. Do not rebuild existing reporting features unnecessarily. |
| 1 | Permissions and acceptance | Application capabilities, workflow-object access, field rules, commercial restrictions and named sign-off authority are separate enforced layers with regression coverage. | Present a short effective-access explanation. Run actual Admin, TL/deputy, Tech Pub and engineer acceptance journeys, including denied API writes/exports and changed-role sessions. Stephan approves intended access; do not infer it from job titles. |
| 1 | Save/discard consistency | Checklists and settings report unsaved state. Ordinary user-profile/task editors do not consistently expose the same navigation guard. | Standardise dirty-state reporting and navigation/reload warnings across editors. A cancelled navigation must retain all input; successful saves must clear the warning. This navigation change retains existing guards rather than claiming all editors are covered. |
| 1 | Performance | Conditional bootstrap refreshes and register indexing exist. Activity renders all returned rows; some report rollups repeatedly filter tasks. | Measure large-screen rendering/scrolling as well as API reads, then bound long lists and index repeated rollups. Reduce polling/render work only after checking role revocation and current-data behaviour. Synthetic API timings are not a production sizing result. |
| 1 | Backup and repeatable updates | A verified local backup helper and maintenance instructions exist. | Establish protected off-device copies, a restore rehearsal and a repeatable rollback/update procedure. Nightly scheduling is not verified; the current JSON backup helper requires a stopped backend and must not be blindly scheduled against a running app. |
| 2 | UI consistency | Shared Inter typography, control sizing, status colours, profile disclosure and independently scrolling notification content already exist. | Complete narrow-window, enlarged-text, keyboard and long-table checks. Prioritise labels, action grouping, persistent dismissal controls and meaningful empty states over cosmetic redesign. |
| 2 | Help and handover | Searchable end-user guides exist. | Match the guides to each consolidated journey, explain field-versus-role permissions and sign-off, and remove superseded steps after changes. Keep technical deployment instructions outside end-user pages. |
| 2 | Business configuration | Admin can manage roles, project types, workflow templates, register actions, profile fields, calendar and checklist templates. | Stephan supplies the actual default task list, role eligibility/estimates/dependencies, approved working calendar/holidays and intended TL/coordinator permissions. Existing saved workflows must not be rewritten automatically. |

## On hold — not part of this release

- Delegated Tech Pub account administration: the complex role/approval queue remains on its review branch. The later simpler Admin-only-sensitive-actions proposal is not implemented and still needs Stephan's agreement.
- Org chart, automatic urgent-work rescheduling, skills/certification matching, overtime/weekend approval and the larger daily-work/notification redesign.
- Native Excel import, conditional branching, formal timesheet approvals and feedback email integration need separate scope decisions; CSV import and existing recorded sign-offs remain available.

## Separate production gates

Independent always-on hosting, company identity/MFA, PostgreSQL deployment/data reconciliation, scanned private files, encrypted off-host backup/restore, monitoring, security assessment, realistic load testing and acceptance remain launch gates. Existing implementation scaffolding and passing tests do not prove the live installation meets them. See PRODUCTION_READINESS.md and DEMO_MAINTENANCE.md.

## Verification for this change

Record build/lint, isolated API results, browser navigation/regression evidence and any skipped checks in the release/PR. The new navigation coverage checks desktop document/menu scroll separation, short screens, both themes, mobile dismissal, dirty settings, existing role visibility and keyboard/enlarged-text navigation. No customer records are edited by these checks.

## Security review references — 17 December 2026

The original 18 security checks, the additional 20 controls, object-level access testing and the Security/Login/Data/Threat map/Launch reference areas are consolidated in [SECURITY_REVIEW_PLAN.md](SECURITY_REVIEW_PLAN.md). Priorities describe the review order; retaining the checklist is not a security pass or an implementation change. Conditional AI, webhook, storage and database controls require an applicability check.

[First P0 evidence and session revocation retest](P0_SECURITY_EVIDENCE.md) covers the local JSON demo. See the [follow-up review and remaining checks](SECURITY_REVIEW_RESULTS.md) for PostgreSQL, credentials, authorisation and P1 results. Live verification and business acceptance remain open.

## Readability and maintainability — 25 December 2026

The component/type/helper separation and application formatting/comment pass are documented in [CODE_GUIDE.md](CODE_GUIDE.md). See [REFACTOR_REVIEW.md](REFACTOR_REVIEW.md) for the date-policy inconsistency, remaining dirty-form gap, browser performance and backend modularisation follow-ups. These findings do not change workflow, role or sign-off behaviour; larger functional revamps remain pending.
