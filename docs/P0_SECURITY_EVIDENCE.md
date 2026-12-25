# P0 review · first demo pass

For the subsequent PostgreSQL, identity, field, frontend and dependency results, see [Security review results](SECURITY_REVIEW_RESULTS.md). The test counts below describe the earlier run.

Base `8b32a0ba7f0e8372fc273c5c2e09e8853728ebd2` matched remote react-migration. Retest includes the accompanying server and test changes. Node 24.22.3, local application authentication, JSON, temporary synthetic fixtures and ephemeral ports. No requests to the installed demo. Review IDs follow [the plan](SECURITY_REVIEW_PLAN.md).

## Boundary inventory (source inspection)

- React/Vite forwards API traffic to Node. In server.js the public liveness/readiness probes return service status for monitoring. Auth configuration provides the sign-in mode and redirect paths before login. Local login establishes a session and logout clears it. Proxy mode delegates identity instead.
- The shared API authentication check precedes bootstrap, account, workflow, checklist, file and export handlers. Individual handlers still need permission and record filtering. JSON sessions use the in-memory map from production/postgres-store.cjs. PostgreSQL uses separate transaction state.
- Local credentials use salted scrypt. request-security.js selects Secure according to runtime and transport. These observations do not validate password parameters, reset flows, delivered cookie attributes or public HTTPS.

## O08 / C09 · account deactivation — Fail on base, Pass with scope after fix

**Moderate, local sessions.** A previously signed-in device could regain access after an administrator reactivated the account within the original session lifetime. No access while inactive was observed. This requires a previously valid session and an account status change.

Run `node --test tests/admin-setup.test.cjs` with database and proxy settings unset. The two new cases use a synthetic system administrator and a separate staff account per edit route. For each, create two sessions, confirm normal access, disable the account, check one session while disabled, then re-enable it. On the base server the inactive check returned 401 as expected but the first old session returned 200 after reactivation instead of 401 on both routes.

Both account and team edits now discard the user's sessions on disable using the same operation as offboarding, password reset and team removal. Retest on both routes returned 401 for both prior sessions, including the one unused while disabled. Fresh sign-in and bootstrap succeeded. No role or workflow rules changed.

## Other results · Pass with scope

Run `npm run qa:react` after both lockfile installs in isolated development settings.

| Plan | Evidence | Expected and observed |
|---|---|---|
| O10/O18/C06 | api-smoke, security-events | Anonymous bootstrap and private security history returned 401. Business Admin and worker received 403 for security history. |
| O17/C08 | admin-setup | Business Admin attempts to assign protected system access or disable Sysadmin were denied with 403. |
| O19/C07/C17 | checklist-access, role-field-combinations | Staff export excluded another worker's checklist and related audit data. A role without pricing visibility did not receive the budget field despite field edit rights. |

## Outstanding

Not assessed in full: alternate authentication paths, expiry and role transitions, O11 mass assignment, O06 host execution, O09 secrets/history, conditional storage and AI applicability, and the wider object/field matrix including attachment and report parity. These remain review items, not confirmed defects. Live C19, Cloudflare identity and Windows settings are blocked pending separate host verification. This is demo evidence only.

Validation on the patched tree: React build and lint passed. Backend 45 passed, 0 failed, 3 PostgreSQL cases skipped (no isolated test database configured). Browser QA was not run because an existing service occupied 5174. The existing local db.json checksum was unchanged.

## O08 / C09 · cookie headers and logout — Pass with scope

The additional admin-setup regression runs the temporary JSON backend with SESSION_COOKIE_SECURE=true. Sign in twice as the synthetic system administrator and sign out of one session. The two sessions were distinct. Both the issued and clearing cookies carried Secure, HttpOnly, SameSite=Lax and Path=/, with Max-Age 28800 and 0 respectively. Bootstrap returned 401 for the signed-out session and 200 for the other session, as expected. This checks server headers and local revocation through an HTTP test client. Browser cookie enforcement, elapsed idle/absolute timeouts and the gateway remain unverified.

Updated backend run via `npm run test:api` including this case: 46 passed, 0 failed, 3 PostgreSQL skips.

Browser follow-up superseding the initial port limitation: all 77 Playwright tests passed using system Chromium 156. A temporary copy of the patched application used ports 15174/15175 in the test harness, frontend proxy and test URLs, with the suite's isolated synthetic seed. The existing cloud listener on 5174 was left alone. The local demo database checksum remained unchanged.
