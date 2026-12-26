# ETS IPM user guide

This guide describes the current demo. Actions depend on your assigned application and project permissions.

## Find your way around

Choose the area for the work you need to do.

1. Sign in using the method provided by your administrator. Company sign-in uses your organisation’s identity account; local environments use a username, user ID and password.
2. Use My Work for your assigned tasks and daily shift checklists. Use Project Register to find and open projects; Grid and Kanban show the same records.
3. Open a project by selecting its title in Grid or anywhere on its Kanban card. Use Expand in the project window for more space.
4. Use the notification bell for unread notices. The list scrolls independently; Close notifications and the read controls stay visible. Escape also closes the dialog. Use Send feedback to report a problem, including the steps and expected result. Never include passwords or confidential documents in feedback screenshots.
5. Open Account menu using the profile icon in the header, then choose Preferences and select Light, Dark or Device appearance. The choice is saved to your account; Device follows your operating system. Changing appearance does not change permissions or project data. Your name, role and Sign out are also in Account menu.
6. If an area or action is missing, ask your administrator to check your role and the project’s access rules. Team membership alone does not grant access.

## Complete your daily checklist

Readiness and handover checks belong to you and the displayed work date.

1. Open My Work. Daily shift checklists appears beside tasks on a wide screen and below them on smaller screens. Only templates assigned to your role appear. Use Open checklists and Refresh for the full checklist area or to reload your daily records.
2. Check the displayed date and time zone, then select Start checklist for the relevant start-of-shift or end-of-day template.
3. Tick completed items, add handover notes if needed, and choose Save draft before leaving. A tick is not saved until you save or submit.
4. Finish all required items, then choose Submit checklist. Optional items may remain unchecked. Submitted records become read-only.
5. Use Shift Checklists → My history to review previous records. Reopening today’s submitted record requires a reason; it retains history. Template edits do not change existing records.
6. Checklist completion does not log hours, complete project tasks or sign off a project. Reviewers can review staff records but cannot submit on their behalf.
7. My history shows only your records. Use its date/status filters and Previous records / Next records to browse older entries. A record’s saved time zone controls whether it can still be edited or reopened.
8. Archiving a template or changing its role assignment stops new starts; already-started snapshots remain in the owner’s dated records and follow the normal read-only/submission rules.

## Update assigned tasks

Keep execution status and actual work current.

1. Open My Work, find your task and choose Details. Confirm the project, workflow object and assignee before changing it.
2. Update task status using an available task control or Edit, according to your permissions. Save the change and confirm it appears after refresh.
3. Execution may be blocked until preceding workflow objects are complete. Future work can be planned by an authorised lead, but it cannot be executed early.
4. Complete the task only when its work is finished. Task completion is separate from object completion and project sign-off.
5. Flag an escalation or bottleneck with a clear reason when work is blocked. Ask the project manager or supervisor if a locked object needs reopening.

## Log and correct working hours

Record dated time against your own assigned task.

1. Open task Details → Time log, or the linked task’s time log inside a project object.
2. Enter the work date, hours and a useful description, then choose Log time. Only the assignee with Update Actual MH access can log dated time against active work.
3. Future dates and combined totals above 24 hours per person/day are rejected. Logging above the task estimate requires an overrun reason.
4. To correct an entry, select Correct entry and provide a reason. Original values remain in history. Setting hours to zero voids the entry. Completed work must be reopened by an authorised lead first.
5. Reports → Time entries shows dated records and permitted exports. Historical opening balances are separate from dated entries. A formal timesheet approval process is not provided.
6. A named project manager/supervisor with Record and approve staff time, or a staff administrator with that permission, can record work for the assigned worker. Enter an approval reason. The time belongs to the worker; your identity and approval reason are retained. Review & closure also lists project tasks with their time logs, subject to task permissions and locks.

## Create and link clients

Use a reusable client profile instead of repeatedly typing names.

1. With Manage Clients permission, open Clients and create the client profile and contact information. Check for an existing profile before adding another.
2. In the project’s configured client field or editable register column, select the client from the list and save.
3. Client summaries show projects for that client and permitted task-hour totals. They respect project, object, field and financial access; totals can differ between roles.
4. With Manage Client Profiles permission, use Delete client to remove an unused profile and its focal contacts after confirmation. Clients linked to any project, including older matching text-only records, cannot be deleted. Use Edit client and clear Active client to archive them; existing project links and history remain. A deletion is recorded in the audit.
5. Within a client profile, add or edit several focal contacts if you have Manage client contacts permission. In a project, select its client first, expand Attachments & client focal contacts, tick the relevant people and Save focal contacts. Contacts can also be added there; archived contacts remain in existing selections until removed.

## Create a project

Start with the saved workflow for your project type.

1. In Project Register, select the type’s tab and choose + New project. The form selects its default workflow. From All projects, choose the type in the form.
2. In the preview, expand a stage to see its child objects. Check the work and estimated hours. Switch workflows before saving if needed. Only steps visible to your role appear here.
3. Enter an optional record name. Check the project manager and supervisor. At least one eligible person must be named for sign-off. If only the supervisor should sign, set the manager to Unassigned.
4. Choose Save project. In the project window, open the first available stage. Its fields start blank. Choose Use record name beside an empty, editable project name to copy it, then choose Save object fields.
5. Senior Management: when a commercial project is awarded, open it and choose Hand over as Awarded. Until then, engineers cannot see its tasks or hours. Use Project stage to correct a mistake.
6. Assign recurring tasks to eligible people. A task’s default role limits who can be assigned. Project ownership alone gives no sign-off authority.

## Add departments and tasks

Departments group tasks; workflow objects control progression.

1. Open the object configured with the Departments & tasks workspace. New projects receive only the departments and default tasks saved in their selected workflow. A blank workflow department list stays blank.
2. Choose Add department, select a standard option or enter a custom name, and save. Then add the department’s tasks with an active resource assignee, estimate and dates.
3. Use the available Add control to choose the relevant record type. A department/work package groups work; a task records executable work and dated time.
4. When removing a department, choose where its tasks should move: another department or Ungrouped tasks. Task IDs, recorded time and history are retained.
5. Tasks & Departments provides a cross-project view and is currently under construction. Ensure each task is linked to the intended saved workflow object.
6. In the workflow designer, select the object with a Departments & tasks workspace. Configure default departments, task titles, estimates and default roles. New projects copy this configuration; existing project snapshots stay unchanged. Default roles leave tasks unassigned until an eligible named person is chosen.

## Attach and protect documents

Open the project’s SharePoint document locations.

1. Open a project and expand Attachments & client focal contacts. Choose Attachments to open the first configured document location in a new browser tab.
2. With project editing permission, choose Configure document links. Add one or more names and HTTPS links to the company’s SharePoint locations, then Save document links.
3. These are project-specific links. SharePoint controls access to the actual files; application roles do not grant SharePoint access. Ask your administrator if access is denied.
4. Existing uploaded files are retained by the backend; the current project interface uses document links. Ask your administrator about historical files before clearing demo records.

## Complete objects and sign off a project

Project completion requires an explicit decision by a named project lead.

1. Open a parent stage. Choose Open child for an active step or select an indented child in the workflow list. Save object fields and finish its linked tasks. Completing a task leaves the child open.
2. The assigned manager or supervisor with Complete access chooses Mark complete for an ordinary child. For an approval, use Approve access, enter a comment and choose Approve and complete.
3. Choose Parent to return one level. Counts show completed direct children visible to you. Check Before completing this object for remaining work. The named lead with Approve access saves the parent fields, enters a comment and chooses Sign off parent. Repeat for each parent.
4. When all required workflow objects and applicable tasks are complete, open Project Action, enter a project sign-off comment and choose Sign off project.
5. The application records the signatory, time and comment and marks the project Completed. These are recorded application decisions, not cryptographic digital signatures.
6. Reopening requires a reason and appropriate access. It can reopen dependent workflow objects and withdraw final project sign-off; historical task/time records remain.

## Plan resources and read progress

Compare scheduled work with available capacity.

1. Open Resource Planning → Workload to review assigned, unassigned and future tasks. Task leads can set the assignee, estimate, start and due dates.
2. Default allocations follow the working days and holidays saved in Working calendar. The daily reserve reduces available capacity. Custom daily allocations must total the estimate and remain within its dates.
3. Recorded leave and weekend bookings appear as conflicts. The application does not automatically reschedule work around leave.
4. Project task progress counts completed applicable tasks divided by all applicable tasks. Cancelled, No-Go and Not Required tasks are excluded. No applicable tasks shows 0%, not automatic completion.
5. Estimated/actual hours are separate from count-based progress; workflow sign-off is also separate. The dedicated Sysadmin account has no resource capacity or time allocation.

## Use reports and exports

Reports follow the access available to your account.

1. Open Reports and choose the relevant report and filters. Time entries shows dated work records; undated opening balances are excluded from that report.
2. View Reports grants report access. Export Data is additionally required for report CSV downloads.
3. Commercial estimate compares each quote with recorded labour. It uses the external quote, then the internal quote, then estimated hours at the BU-BU rate. Enter quotes as AED amounts.
4. Exports retain project/object/field and financial restrictions. Never treat an ordinary JSON export as a full operational backup: it is permission-filtered and does not contain all system configuration.
5. CSV tracker import provides preview and row validation. Native Excel import is not supported; prepare and check a CSV copy instead. Ask an administrator before importing operational records.

## Configure workflows and forms

Set up recurring work once for future projects.

1. Open Project Settings → Workflows. Choose Duplicate on the closest workflow to reuse its stages, fields, access rules and recurring work. Use + Add workflow for a blank stage or the standard six stages.
2. Give the workflow a distinct name. Use When to use it to help people choose. For an existing workflow, choose Open Designer.
3. Select a stage, then add child items with +. Use Move earlier / Move later to change sibling order. Parallel items can start together. The next group waits for the whole group to finish.
4. Choose the workspace for each item. Use Edit fields to add standard or custom fields and Jump to field to find a field in a long form. Standard register mappings reduce repeat entry.
5. For recurring work, choose Departments & tasks → Edit default departments & tasks. Add departments, task titles, estimated hours and eligible roles. Leave people unassigned until the project team is known.
6. Choose Save workflows. Check Field permissions, then open Project types to set the default workflow for a type. Verify the preview in + New project. Existing projects keep their saved workflow.
7. To remove a saved workflow from new projects, choose Archive and Save workflows. If it is a default, use Change default, save a replacement in Project types, then return to archive it. To reverse this, choose Archived → Restore → Save workflows. Remove draft drops an unsaved workflow.

## Manage access and register fields

Application capabilities, workflow object access and field restrictions work together.

1. Assign existing role profiles under Manage Users with the appropriate user-administration permission. System Administrator and authorised business-role administrators, including Admin, can manage business profiles within their own access. Protected administrator delegation remains reserved for System Administrator.
2. Role Management controls application capabilities such as creating projects, assigning tasks, reports and commercial-data access. Edit Projects controls register-level editing; editing a workflow form is controlled separately by object and field access.
3. Project Settings → Field permissions → Objects & sign-off controls Hidden, View, Edit, Complete and Approve. Unspecified access inherits from the ancestor; a hidden ancestor hides descendants.
4. The Fields matrix controls Inherit, Hidden, View and Edit. A field rule cannot expand object access, bypass workflow locks, grant financial access or replace a named lead.
5. Saving template policies applies to new projects. The explicit existing-project option updates matching access rules without replacing structure, values or sign-offs. Review the affected records before choosing it.
6. Register configuration controls column visibility/editability and project-type tab order. Showing a column does not grant access to its data.
7. Financial protection remains separate. Team/owner fields do not grant extra access, pricing visibility or sign-off authority. Test sensitive changes with representative accounts.
8. Admin can manage business role profiles, including TL, deputy and coordinator capabilities. Manage client contacts is separate from client company administration. System Administrator and administrator delegation stay protected. A job title alone never grants access.
9. Copy application permissions copies the selected profile's application checkboxes only. New and copied profiles inherit workflow defaults; they do not copy the source profile's object or field restrictions. Review the new profile in both permission matrices before assigning users, and explicitly apply policies to existing projects where needed.
10. When no object rule is configured, an assigned project manager/supervisor with Assign Tasks defaults to Approve, another role with Assign Tasks defaults to Edit, and other users default to View. A field set to Edit cannot raise a View object; a hidden ancestor hides its descendants. Approve still requires the named lead, task-assignment capability, prerequisites and an unlocked object before sign-off.

## Manage users and checklist templates

Maintain named accounts and role-specific daily checks.

1. Use Manage Users to create named accounts and assign the least-privileged suitable profile. In company sign-in environments, each active account needs a unique email matching the identity provider.
2. Offboard users when they leave. Company identity administrators must also revoke their identity sessions/access. Retain historical work attribution.
3. Keep the dedicated Sysadmin account for administration. Named working administrators can have resource capacity; the dedicated account cannot receive tasks or log time.
4. Open Shift Checklists → Templates to create/edit a template, choose Start of shift or End of day, select assigned roles and add individual items.
5. Mark required items, remove unwanted rows and save the active template. Paste item list is available for bulk entry; “? ” marks an optional item.
6. Template changes affect future runs. Assign System Administrator explicitly if that account should receive a checklist; it has no default operational template. Staff review is read-only and does not permit submitting for another user.
7. System Administrator and Admin receive template management and staff review by default. Senior Management and staff do not. System Administrator may explicitly delegate either permission. Template management does not grant access to staff notes; staff review reads all staff, not only a project team, and never permits completing another person’s checklist.
8. Use distinct display names, such as Alex Smith (1309), when people share a name. Ambiguous name-based task selections are rejected; changing a name does not transfer existing task ownership.

## Resolve common problems

System Administrators can review new sign-in and account-change events under
Audit & History → Security events. Failed local sign-ins show a support reference
that can be matched to a Request ID. Give support that reference and the approximate
time, never the password. Business Admin and staff do not have access to this private
history. Security history starts when the feature is installed; earlier failures
cannot be reconstructed. Dates in the security view use UTC.

Check saved state before retrying a change.

1. If a save fails or the connection drops, reopen the record and check whether the change was saved before retrying. Include the page, approximate time and steps in feedback.
2. For a blocked sign-off, check the named manager/supervisor, Approve access, required fields, child objects and applicable tasks. Save fields before signing off.
3. For missing data/actions, ask the administrator to check your application profile and the saved project’s object/field policies. A register column setting is not an access grant.
4. If no checklist appears, confirm an active template is assigned to your current role and check the displayed date. Existing runs retain their original items.
5. If you cannot sign in or the whole application is unavailable, contact your company’s support channel. In-app feedback requires a working signed-in session.
6. Notifications are in-app; email delivery is not provided. Status/priority colours supplement labels: yellow hold, green ongoing/low priority, red lost/cancelled/high priority, teal complete, purple review and blue not started/normal priority.

## Manage project types and register actions

Customise register tabs without changing workflow templates.

1. Open Project Settings → Project types. Add a name, choose an existing compatible default workflow and choose its access category. Save project types.
2. Names appear as project-type tabs in the register. The commercial/internal access category cannot change after saving; renaming a type cannot bypass commercial protection. Archive a type to stop new projects while keeping existing records.
3. Open Register configuration to set tab order, grid fields and editable values. Project actions controls the task summary and Edit action. Open a project through its title. Hiding an action is a display preference and does not grant or revoke a role permission.

## Configure additional staff details

Maintain private profile information separately from sign-in credentials.

1. Open Manage Users → Configure profile fields. Add text or date fields such as Data package and save.
2. Return to Manage users, edit a user and fill the new fields. Only users with Manage Users can access these administrative values.
3. Archive fields to keep historical values while preventing further use in the editor. Custom profile fields never participate in authentication or permissions.

## Set working days and reserve capacity

Keep planned availability consistent with the company calendar.

1. With Manage Working Calendar permission, open Resource Planning → Working calendar or Project Settings → Working calendar.
2. Set Asia/Dubai, confirm the company’s working days, daily reserve and holiday dates, then save. No public-holiday dates are invented.
3. The capacity board excludes configured non-working days, holidays and recorded leave. The reserve reduces planned available hours; it does not create actual time entries. Existing custom daily allocations remain visible as conflicts when they exceed capacity.

## Resolve an overbooking warning

A checklist tick does not approve a capacity conflict.

1. The application checks the next 60 calendar days for three consecutive working days above planned capacity. It uses the configured calendar, holidays, reserve and leave. This is a planned-hours check, not an actual-time or overtime approval.
2. Your open warning appears beside your checklist in My Work and in Shift Checklists. Add a blocker or progress note if you cannot resolve the issue. Reading the bell notice or ticking a checklist does not close the warning.
3. Users with Review capacity warnings open Resource Planning → Capacity warnings to review staff warnings. Review allocations, assignments or availability first; the application does not reschedule work automatically.
4. Once no three-day overbooking streak remains in the current window, select Refresh warnings, enter a resolution reason and Resolve warning. The application records who approved the resolution and preserves staff blocker notes.
5. Unresolved warnings create another in-app reminder on the next day when the app is opened or refreshed. No external message or background rescheduling is performed.

## Complete a task with recorded or approved zero hours

Task completion requires recorded work or a reviewed exception.

1. Record dated time in the task’s time log before choosing Completed. Direct changes to an actual-hour total do not replace a time entry.
2. If no work was performed, ask a permitted project lead or staff administrator to open the task’s time log, enter a Zero-hours reason and choose Approve zero hours. Then mark the task Completed. Approval does not create manhours for the approver.
3. The approval retains the approver, reason and time. Changing the task’s scope, estimate, assignee or workflow object invalidates that approval. Reopening a completed task also withdraws it.
4. Project Settings → Task rules displays the company policy. Required time is enabled by default. Existing completed history is retained. Workflow locks and named parent/project sign-offs continue to apply.
5. When importing actual hours, include Work Date and Time approval reason. Completed zero-hour rows need a Zero-hours reason. The importing user must have staff-time approval authority. These records remain auditable and cannot bypass daily limits.
