# Security review plan — ETS IPM

Updated: 17 December 2026. This combines the original 18-item security list, the additional 20 controls, and the five reference-card areas supplied by Asel.

This is a retained review plan, not a vulnerability report or evidence that controls have passed. The application baseline when this plan was recorded is `a90ece66fef297f35137c48e5929222673e4e742`. Functional regression results do not replace security assessment or verification of the Windows/Cloudflare deployment.

See the [findings register](SECURITY_REVIEW_RESULTS.md) for scoped results and outstanding work. The priorities here remain the original checklist.

## Priorities and evidence

- **P0:** first review batch: identity, authorisation, secrets and compromise of the host or sensitive records.
- **P1:** next review batch: browser, input, file and platform hardening.
- **Conditional:** establish whether the feature exists; use the stated priority if applicable. Not applicable is a documented conclusion, not an assumed pass.
- These are review priorities, not CVSS scores. Confirmed exploitability, exposure and business impact determine remediation severity.
- All entries begin **Not assessed in this review**. Existing tests may supply evidence only after checking their exact coverage and the current revision/configuration.
- Record each result as Not assessed, Pass (with scope), Fail, Not applicable (with reason), or Blocked. Capture the revision, storage/authentication mode, role, reproducible steps, expected/actual result and sanitised evidence. Keep passwords, hashes, tokens and customer records out of repository evidence.

## Original risks — retained with their screenshot numbers

| ID | Risk | Review priority | Assessment target |
|---|---|---|---|
| O01 | SQL injection | P1 | Query parameterisation and safe handling of dynamic identifiers in the PostgreSQL path; establish the actual active storage mode. |
| O02 | Cross-site scripting | P1 | Stored/reflected/DOM content, comments, names, workflow fields, imports, feedback, rendering and link schemes. |
| O03 | Cross-site request forgery | P1 | Cross-origin and origin-less state-changing requests, cookies and the deployed proxy/origin configuration. |
| O04 | Server-side request forgery | Conditional / P1 | Inventory backend URL-fetching features before testing network targets. A browser opening a SharePoint link is not itself server-side fetching. |
| O05 | Misconfigured CORS | P1 | Intended origin allowlist, credential handling and proxy behaviour. CORS is not an authentication or CSRF replacement. |
| O06 | Remote code execution | P0 | Shell execution, dynamic evaluation, unsafe parsers and uploaded executable content reaching the host. |
| O07 | Prompt injection | Conditional / P1 | Relevant if a runtime AI feature consumes untrusted text, files or external content. AI-assisted development alone does not make the deployed app an LLM application. |
| O08 | Session hijacking | P0 | Cookie flags, fixation, expiry, logout and revocation after password, account or role changes. Distinguish Cloudflare Access sessions from application sessions. |
| O09 | Exposed API keys | P0 | Frontend bundles, repository/history, configuration and logs; include tunnel and database secrets. |
| O10 | Unauthenticated endpoints | P0 | Sensitive reads/writes, legacy paths, exports, attachments and administration. Public login/health routes must be explicitly justified. |
| O11 | Mass assignment | P0 | Unexpected request properties cannot change protected roles, owners, approval state or commercial classification. |
| O12 | Unverified webhooks | Conditional / P1 | If receivers exist, verify signatures, timestamp/replay handling and permitted actions. |
| O13 | Public storage buckets | Conditional / P0 | If storage services exist, private files, database backups and configuration cannot be read anonymously. |
| O14 | Missing input validation | P1 | Server-side shapes/types, identifiers, lengths, status/date/hour rules, null requests and unexpected properties. |
| O15 | Missing file-upload validation | P1 | Content/type, limits/quotas, filenames, path safety, storage/download authorisation and scanning where configured; include feedback screenshots and historical attachment routes. |
| O16 | Excessive AI permissions | Conditional / P0 | If AI can call tools, constrain identities, actions and record scope; independently authorise high-impact operations. |
| O17 | Privilege escalation | P0 | Ordinary staff cannot promote themselves, alter protected accounts, change access rules or approve restricted work. |
| O18 | Authentication bypass | P0 | Alternate routes, identity-header spoofing, stale credentials and proxy/backend access paths cannot bypass the intended login boundary. |
| O19 | Object-level access control — added to original list | P0 | Changing a project, task, account, client, checklist or attachment identifier cannot expose or mutate an unauthorised record. Include audit, reports, exports and commercial/field masks. |

## Additional 20 controls — retained and mapped to the same review

| ID | Supplied control | Review priority | Application interpretation / existing risk mapping |
|---|---|---|---|
| C01 | Hide API keys | P0 | Keep privileged secrets server-side; inspect compiled assets and logs. Maps to O09. |
| C02 | Purge Git secrets | P0 | Detect and revoke/rotate exposed credentials first. Review any history cleanup separately; do not automatically rewrite shared history. Maps to O09. |
| C03 | Use public DB key | Conditional | Not a universal requirement. ETS IPM uses a backend-mediated database design; do not expose a PostgreSQL password or privileged service credential. Assess whether a deliberately public client identifier is needed at all. Maps to O09/O18. |
| C04 | Enable RLS | Conditional / P1 | Evaluate database row-level security as an additional boundary where appropriate. It does not replace API record/field authorisation and its runtime database role must actually be subject to the policy. No database migration or RLS implementation is authorised by retaining this checklist. Maps to O19. |
| C05 | Encrypt sensitive data | P1 | Verify transport, disks, backup encryption and key access/recovery. Passwords require hashing, not reversible encryption. |
| C06 | Enforce server-side auth | P0 | Enforce login at every protected API, independent of hidden UI controls. Maps to O10/O18. |
| C07 | Lock record access | P0 | Enforce project, user, task, file and checklist scope on reads and writes. Maps to O19. |
| C08 | Block field tampering | P0 | Allow only permitted mutable properties; retain financial, role and approval protections. Maps to O11/O17. |
| C09 | Secure session cookies | P0 | Check Secure, HttpOnly, SameSite, expiry and session lifecycle in the actual hosting configuration. Maps to O08/O03. |
| C10 | Hash passwords | P0 | Verify a suitable salted password hash/work factor and reset handling; never log plaintext passwords or return hashes. Company identity has a separate deployment path. Maps to O18/O09. |
| C11 | Rate limit login | P1 | Check per-account/source controls, bypasses, persistence appropriate to deployment and unintended denial of service. |
| C12 | Add bot protection | P1 | Evaluate automated abuse and appropriate challenges/rate controls; do not assume a challenge proves authorisation or automatically add one to every user journey. |
| C13 | Parameterize queries | P1 | Review bound values and allowlisted dynamic SQL components in the PostgreSQL path. Maps to O01. |
| C14 | Validate all input | P1 | Validate shape, bounds and business meaning on the server, including imports and administration. Maps to O14. |
| C15 | Escape user content | P1 | Apply output encoding for the rendering context, safe link handling and controlled HTML rendering; do not blindly double-encode stored text. Maps to O02. |
| C16 | Restrict file uploads | P1 | Apply the content, storage, authorisation and scanning checks in O15; hiding the upload UI does not retire an API. |
| C17 | Trim API responses | P0 | Return only authorised fields and records, including audit/export/error paths; never expose credentials, secret configuration or private profile values. Maps to O09/O19. |
| C18 | Add security headers | P1 | Verify CSP, framing, content-type and referrer protections and appropriate cache behaviour in the delivered responses. |
| C19 | Force HTTPS | P0 | Verify HTTPS at the public hostname and the protected route to the application. The same-machine loopback origin behind an encrypted tunnel may use HTTP; do not change its protocol without a working TLS listener. Maps to O08/O18. |
| C20 | Scan dependencies | P1 | Review runtime, build and container dependencies, lockfiles, advisories and updates. Passing a dependency audit is one check, not a complete security assessment. |

## Five reference-card areas to keep

The supplied overview image labels these five areas. Its finer text is too small for reliable verbatim transcription, so the outline below is a project-specific review structure rather than a claimed copy of unreadable instructions.

1. **Security rules:** inventory forms/imports/URLs and trust boundaries; define validation, content handling, least privilege and secret handling.
2. **Login rules:** local versus company identity, session expiry/revocation, credential reset/recovery, rate controls, MFA responsibility and role access.
3. **Data rules:** inventory project/commercial/staff/contact/checklist/file/audit data; define storage, disclosure, encryption, retention/deletion and backup/restore responsibilities.
4. **Threat map:** map user browser, Cloudflare Access/Tunnel, frontend, backend, JSON or PostgreSQL store, private files, backups and external document links. Identify hostile input and unauthorised read/write routes at each boundary.
5. **Launch checklist:** link scoped test evidence to unresolved findings, verified deployed settings, recovery, support ownership and acceptance. Require explicit disposition of every applicable P0/P1 finding before a production go/no-go.

## Review sequence and scope

1. Inventory the current source and relevant routes/configuration; verify which conditional features exist.
2. Review P0 controls and exercise negative cases with isolated synthetic users/data, including direct API calls and role/field combinations.
3. Review P1 controls and repeat the relevant functional regressions after any actual fixes.
4. Separately verify the running Windows host and Cloudflare configuration, recording the deployed revision and evidence. Do not infer live settings or endpoint protection from code tests.
5. Produce a findings register with actual severity, reproduction, fix, retest and residual limitations; retain the production launch gates separately.

Retaining these images/checklists does not authorise a live destructive scan, credential rotation, Git history rewrite, data migration, role changes or implementation of new AI/cloud services. The delegated account-management proposal remains on hold.

## Primary references

- OWASP Secure Code Review: https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html
- OWASP API object-level authorisation: https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/
- OWASP Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Excessive Agency: https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- PostgreSQL Row Security: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
