# Workflow setup and project creation in the demo

Reviewed on `react-migration` from `8b32a0b`, using isolated synthetic projects. This describes the proposed demo changes. The hosting laptop and its workflows were left alone.

## Recommended setup for Stephan

1. **Start with one recurring job.** Choose the closest workflow in Project Settings → Workflows and select Duplicate. Keep a separate workflow when the required fields, work or approval sequence actually differ. Several project types can share a compatible workflow.
2. **Describe when to use it.** Use a short name and a one-line description a project creator can recognise. Check which access category the template supports. A copy retains the source category and permissions.
3. **Enter recurring details once.** Pick a stage and use Edit fields. Choose a mapped standard field when the same value belongs in the register. Use custom fields for information local to that page. Add work with estimates and eligible roles under Departments & tasks. Use tasks without a department for simple unassigned items.
4. **Check the order and approval rules.** In the list, + joins stages that may run together and → starts the next group. The next group waits for all earlier work. Parent sign-off still requires an authorised, named manager or supervisor. Review the copy in Field permissions before use.
5. **Save and check the default.** Save workflows, then set the default in Project types if this is the usual choice. In Project Register, start on that type’s tab. Check the preview, confirm the lead and choose Save project. The workflow opens with blank fields. Use record name copies the optional name into an editable, mapped project-name field on request.

Choosing a default saves a selection on every new project of that type. A recurring task needs its title, estimate and eligible role configured only once. The lead still selects a person for each assignment.

## What the review found

| Observed in the demo | Change | Effect for users |
| --- | --- | --- |
| The list could report zero objects for four stage pages. | Count the actual pages and show stage order, task and department totals and type defaults. | Compare templates before opening the designer. |
| Edit Workflow and Open Designer split the name, stage list and actual structure across two editors. The stage list could disagree with the saved nodes. | Put name, description, item order and forms in one designer. Add a child with + or choose a component type. | One place to maintain a workflow. |
| Long forms and recurring tasks were hard to reach. | Keep save and discard reachable, link to fields and department tasks from the selected item and provide Jump to field on long forms. | Go directly to the relevant part of a long workflow. |
| There was no removal action for a saved workflow in the list. | Archive, then Save workflows. A default first needs a replacement in Project types. Archived → Restore → Save workflows makes it available again. | Retire a template without affecting ongoing work. Only an unsaved draft can be dropped from the list. |
| A valid project form still suggested configuring workflows. A creator could not see the work about to be created. | Show type and workflow together, with an access-filtered preview. Show configuration help only if setup is missing. | Confirm the stages, departments and estimated work before saving. |
| Choosing only a supervisor could also appoint the creator as manager. | Respect the supervisor-only selection on the server. | The named sign-off responsibility matches the submitted form. |

## Demo acceptance still needed

- Stephan should confirm one real recurring example with its departments, task titles, typical hours, eligible roles, parallel work, dependencies and sign-off owners. No organisation-wide list was assumed.
- Try that example with a business Admin, a project lead and an assignee. Confirm the creator can choose the right template from its description, each task appears once and the right person can sign off. Compare time and corrections against the current process before claiming time savings.
- Template edits apply to new project snapshots. Archive keeps existing projects and their access controls in place. Restoring a template does not change the selected type default. A role on a task constrains assignment and grants no access by itself.
- Automatic branching and new task dependency rules remain outside this change. Delegated Tech Pub user administration is still on hold.

## Evidence

- [Browser scenarios](../tests/e2e/workflow-library.spec.cjs) exercise the business Admin journey. One synthetic example copies Projects, adds a department and one 3.5-hour task, checks type filtering and preview, saves a project, reuses its record name and archives and restores the copy. The other scenarios remove an unsaved draft and verify that a custom type opens with the correct default both before and after replacement and archive.
- [API scenarios](../tests/workflow-library.test.cjs) cover stale edits, permissions, default replacement, direct creation and legacy attachment, preview visibility, unassigned tasks, snapshot preservation and supervisor-only sign-off.
- [User guide](guides/USER_GUIDE.md#configure-workflows-and-forms) and the in-app Help & guides describe the same steps.

### Validation record

React build and lint passed. All 53 backend tests passed with zero skips, including three tests using a disposable PostgreSQL 17 database. The built-page protection test passed. The Chromium suite passed all 81 cases present at the time of the full run. After the final layout and legacy-project label adjustments, six focused browser cases passed, including the additional custom-type scenario. Desktop and 390-pixel checks covered the workflow list, designer and project form. The local demo database checksum matched before and after testing. These checks do not establish live Windows or Cloudflare settings or business acceptance.

## TEST follow-up on project creation and child objects

The project preview included work from child objects in its totals but only named the top-level stages. After saving, indentation was the main clue connecting each child to its parent. A user opening a child had to find the parent again to sign it off.

- Before saving, expand a stage to check its visible children and parallel work. If both lead selectors are empty, the form explains how to enable Save project.
- After saving, expand or collapse branches, check progress for visible direct children and use Open child to reach the first active child. For another parallel child, choose its name in the list. Parent returns one level. A child with children of its own still needs parent sign-off.
- The list counts only visible children. The server still checks all prerequisites. A full count alone cannot authorise completion. The preview uses the current template and the open project uses its saved workflow.

[The browser check](../tests/e2e/child-objects.spec.cjs) uses a synthetic drawing review. It covers three levels, cancelling navigation with a draft, saving required fields, completing a child, signing off its parent and reaching parallel work at 390 pixels. [The API check](../tests/workflow-library.test.cjs) covers hidden branches, commercial restrictions, sibling order and the preview response fields. The focused run passed 9 browser cases and 12 backend and typography checks. The React build and lint passed.

For user acceptance, ask a project lead to predict the work before saving, complete the drawing check, return to its parent and explain why Delivery is still pending. Record any prompts they need. Confirm the sequence with Stephan before promotion. Automated checks do not establish that the team can do this unaided.
