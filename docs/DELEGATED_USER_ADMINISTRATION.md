# Delegated user administration

The built-in `Delegated User Administrator` profile (`prof-user-admin`) grants `manageStaffAccounts`. It is not automatically assigned to any existing user. Admin and Sysadmin can assign it under Manage Users. Its default carries no project, commercial, report or role-configuration permissions.

Administrators can add the same capability to a custom business profile when a coordinator also has project duties. `manageUsers` is full administration and overrides the limited account workflow; leave it disabled on limited profiles. The role editor warns about this combination.

## Boundaries

- Delegated users can create active accounts using ordinary roles explicitly selected by an administrator. Initially only TSE/JTSE is allowed; administrators may choose other ordinary profiles or disable creation by clearing the list. Local account creation lets the coordinator set initial credentials; selecting an allowed role delegates provisioning at that access level. Prefer company identity when independent ownership verification is required.
- Roles granting user administration, delegated administration, business/system-role administration or settings administration are never eligible for delegated assignment. Changes to a role's permissions are checked again on every operation.
- Administrator, privileged, administration-only and the coordinator's own accounts are protected. Ordinary account names, positions and configured profile values may be updated directly. Existing login identity, roles, status, passwords and capacity cannot be changed through this form.
- Offboarding, reactivation, existing role/login changes, password resets and profile/project-field visibility changes require an independent Admin or Sysadmin decision.
- Legacy Team mutation routes cannot create or disable login accounts using Manage Team alone. Team maintenance retains position/capacity editing. Account changes require full user administration.
- No financial access, workflow completion authority, Cloudflare membership or SharePoint access is implied.

## Approval lifecycle

Requests include a reason, selected safe before/after details, requester ID, timestamps and a private fingerprint of the relevant account or configuration. They expire after seven days. Only the requester and built-in Admin/Sysadmin reviewers can read them. Requests, decisions and delegation-policy changes are audited; request/decision events also use the private persistent security-event logger.

Approval revalidates the requester's active account and delegated capability, the target's protection, current allowed roles and a current fingerprint. Changed or expired requests fail with 409 and must be rejected/replaced. Rejection changes no account or field values. Repeated/concurrent decisions cannot apply an operation twice. Local sessions are revoked for approved identity, password, role and status changes.

Password-reset requests contain no replacement password. The approving administrator supplies it at decision time; only the salted hash is written to the account. Passwords and hashes are excluded from request responses, ordinary exports, audit values and security-event payloads. Company-identity mode rejects local password operations.

Project field requests use the existing field-configuration validator and explicitly choose future-only versus matching existing-project rules. They cannot change field classification, remove financial protection, replace workflows or change object/sign-off access. Profile-field requests only toggle active/archive for an existing definition and preserve saved values.

Requests are stored as `userAdministrationRequests` in the domain database, so complete JSON/PostgreSQL backups include them. Ordinary user exports do not include them. Demo project cleanup does not remove this account-administration history. There is no new production deployment or live account assignment in this release.

## Verification

Run `npm run qa:full`. Focused API and browser suites cover role assignment by business Admin, active staff creation, protected targets, alternate API bypass attempts, independent approval/rejection, session revocation, safe password resets, policy revisions, stale/revoked requests and both field-visibility paths. Browser checks include light/dark and narrow layouts. The existing time-completion test now passes its Dubai time zone explicitly, avoiding a midnight mismatch with the API's UTC default.
