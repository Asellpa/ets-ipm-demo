const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const S = {
  data: null,
  role: 'Senior Management',
  view: 'overview',
  query: '',
  workspaceMode: 'list',
  activeProject: null,
};
const statuses = [
  'To Do',
  'Assigned',
  'In Progress',
  'DOA - Review',
  'TL - Review',
  'On Hold (DOA)',
  'On Hold (Client)',
  'RFQ',
  'Awarded',
  'Escalated',
  'Completed',
  'Lost/Cancelled',
];
const priorities = ['High', 'Normal', 'Low'];
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );

async function api(url, o = {}) {
  o.headers = {
    ...(o.headers || {}),
    'Content-Type': 'application/json',
    'x-role': S.role,
  };
  const r = await fetch(url, o);
  const ct = r.headers.get('content-type') || '';
  const d = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(d.error || d || 'Request failed');
  return d;
}

function toast(t) {
  $('#toast').textContent = t;
  $('#toast').classList.remove('hidden');
  setTimeout(() => $('#toast').classList.add('hidden'), 2200);
}

function showApp() {
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
}

function showLogin() {
  $('#login').classList.remove('hidden');
  $('#app').classList.add('hidden');
}

function pTasks(pid) {
  return S.data.tasks
    .filter((t) => t.projectId === pid)
    .sort((a, b) => String(a.wbs).localeCompare(String(b.wbs), undefined, { numeric: true }));
}

function leafTasks() {
  return S.data.tasks.filter((t) => Number(t.level || 3) >= 3);
}

function pFor(t) {
  return S.data.projects.find((p) => p.id === t.projectId);
}

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v.length === 10 ? v + 'T00:00:00' : v);
  return isNaN(d) ? v : d.toLocaleDateString();
}

function canSeeAudit() {
  return S.data?.permissions?.canAudit;
}

async function load() {
  S.data = await api('/api/bootstrap');
  $('#who').textContent = S.data.user;
  $('#auditNav').classList.toggle('hidden', !canSeeAudit());
  render();
}

function setView(v) {
  S.view = v;
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  render();
}

function filteredProjects(type) {
  const q = S.query.toLowerCase();
  return S.data.projects.filter(
    (p) =>
      (!type || p.type === type) &&
      (!q || `${p.wbs} ${p.title} ${p.client} ${p.owner} ${p.stage}`.toLowerCase().includes(q)),
  );
}

function filteredTasks() {
  const q = S.query.toLowerCase();
  return S.data.tasks.filter(
    (t) =>
      !q ||
      `${t.wbs} ${t.title} ${t.assignee} ${t.status} ${t.department || ''}`
        .toLowerCase()
        .includes(q),
  );
}

function stat(label, value) {
  return `<div class="stat"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;
}

function pills(items) {
  return `<div class="meta">${items
    .filter(Boolean)
    .map((x) => `<span class="pill">${esc(x)}</span>`)
    .join('')}</div>`;
}

function projectRow(p) {
  const tasks = pTasks(p.id).filter((t) => Number(t.level || 3) >= 3),
    done = tasks.filter((t) => t.status === 'Completed').length;
  return `<div class="row" data-project="${p.id}"><div><b>${esc(p.wbs)} · ${esc(
    p.title,
  )}</b>${pills([p.client, p.stage, p.owner, p.priority])}</div><small>${done}/${
    tasks.length
  } complete</small></div>`;
}

function taskRow(t) {
  return `<div class="row" data-task="${t.id}"><div><b>${esc(t.wbs)} · ${esc(t.title)}</b>${pills([
    t.assignee,
    t.status,
    t.department,
    t.flag,
  ])}</div><small>${fmtDate(t.dueDate)}</small></div>`;
}

function render() {
  if (!S.data) return;
  const titles = {
    overview: 'Overview',
    commercial: 'Commercial RFQs',
    eer: 'EER Support',
    projects: 'Projects',
    mytasks: 'My Tasks',
    capacity: 'Capacity',
    manpower: 'Manpower Plan',
    reports: 'Reports',
    team: 'Team Roster',
    settings: 'Field Settings',
    audit: 'Audit & History',
  };
  $('#title').textContent = titles[S.view] || 'Overview';
  const unread = S.data.notifications.filter((n) => !(n.readBy || []).includes(S.data.user)).length;
  $('#notifCount').textContent = unread ? `(${unread})` : '';
  (
    ({
      overview: renderOverview,
      commercial: () => renderWorkspace('commercial'),
      eer: () => renderWorkspace('internal_eer'),
      projects: renderProjects,
      mytasks: renderMyTasks,
      capacity: renderCapacity,
      manpower: renderManpower,
      reports: renderReports,
      team: renderTeam,
      settings: renderSettings,
      audit: renderAudit,
    })[S.view] || renderOverview
  )();
  bindRows();
}

function renderOverview() {
  const ps = filteredProjects(),
    ts = leafTasks(),
    open = ts.filter((t) => t.status !== 'Completed').length,
    flagged = ts.filter((t) => t.flag).length,
    over = ts.filter(
      (t) =>
        t.dueDate && new Date(t.dueDate + 'T23:59:59') < new Date() && t.status !== 'Completed',
    ).length;
  $('#root').innerHTML = `<div class="stats">${stat(
    'Active projects',
    ps.filter((p) => !['Completed', 'Lost/Cancelled'].includes(p.stage)).length,
  )}${stat('Open tasks', open)}${stat('Escalations', flagged)}${stat(
    'Overdue',
    over,
  )}</div><div class="grid2"><div class="panel"><div class="panel-head"><div><h3>Project portfolio</h3><p class="muted">Commercial and Internal EER work from one source of truth.</p></div></div><div class="list">${
    ps.slice(0, 10).map(projectRow).join('') ||
    '<div class="empty-state"><h4>No projects yet</h4><p class="muted">Create your first Commercial RFQ or Internal EER project to get started.</p></div>'
  }</div></div><div class="panel"><h3>Needs attention</h3><div class="list">${
    ts
      .filter((t) => t.flag || t.status.includes('Hold') || t.status === 'Escalated')
      .slice(0, 8)
      .map(taskRow)
      .join('') || '<p class="muted">No flagged tasks.</p>'
  }</div></div></div>`;
}

function renderWorkspace(type) {
  const ps = filteredProjects(type),
    label = type === 'commercial' ? 'Commercial RFQs' : 'EER Support',
    desc =
      type === 'commercial'
        ? 'RFQ through delivery, with commercial fields protected server-side.'
        : 'Internal Engineering Clarification Requests with oversight notifications.';
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>${label}</h3><p class="muted">${desc}</p></div><div class="tabs"><button class="${
      S.workspaceMode === 'list' ? 'active' : ''
    }" data-mode="list">Grid</button><button class="${
      S.workspaceMode === 'kanban' ? 'active' : ''
    }" data-mode="kanban">Kanban</button></div></div><div id="workspace">${
      S.workspaceMode === 'kanban' ? kanbanHtml(ps) : projectTable(ps)
    }</div></div>`;
  $$('[data-mode]').forEach(
    (b) =>
      (b.onclick = () => {
        S.workspaceMode = b.dataset.mode;
        render();
      }),
  );
}

function projectTable(ps) {
  return `<div class="table-wrap"><table class="table"><thead><tr><th>WBS</th><th>Project</th><th>Client</th><th>Owner</th><th>Priority</th><th>Status</th><th>Stage</th><th>EDD</th><th>Tasks</th></tr></thead><tbody>${ps
    .map((p) => {
      const ts = pTasks(p.id).filter((t) => Number(t.level || 3) >= 3);
      return `<tr data-project="${p.id}" style="cursor:pointer"><td>${esc(p.wbs)}</td><td><b>${esc(
        p.title,
      )}</b></td><td>${esc(p.client)}</td><td>${esc(p.owner)}</td><td>${esc(
        p.priority,
      )}</td><td>${esc(p.status)}</td><td>${esc(p.stage)}</td><td>${fmtDate(p.edd)}</td><td>${
        ts.filter((t) => t.status === 'Completed').length
      }/${ts.length}</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}

function kanbanHtml(ps) {
  const cols = ['RFQ', 'Awarded', 'In Progress', 'Escalated', 'Completed'];
  return `<div class="kanban">${cols
    .map(
      (s) =>
        `<div class="kan-col"><h4>${s}</h4>${
          ps
            .filter((p) => (p.stage || p.status) === s)
            .map(
              (p) =>
                `<div class="kan-card" data-project="${p.id}"><b>${esc(p.wbs)} · ${esc(p.title)}</b><small>${esc(p.client)} · ${esc(p.owner)}</small></div>`,
            )
            .join('') || '<small>No projects</small>'
        }</div>`,
    )
    .join('')}</div>`;
}

function renderProjects() {
  const ps = filteredProjects();
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>All projects</h3><p class="muted">Open a project for full details, WBS hierarchy, comments and history.</p></div></div><div class="list">${ps
      .map(projectRow)
      .join('')}</div></div>`;
}

function renderMyTasks() {
  $('#title').textContent = 'My Work';
  const ts = leafTasks().filter((t) => t.assignee === S.data.user),
    done = ts.filter((t) => t.status === 'Completed').length;
  $('#root').innerHTML = `<div class="stats">${stat('My tasks', ts.length)}${stat(
    'Completed',
    done,
  )}${stat('In progress', ts.filter((t) => t.status === 'In Progress').length)}${stat(
    'Flagged',
    ts.filter((t) => t.flag).length,
  )}</div><div class="panel"><h3>Assigned to ${esc(S.data.user)}</h3><div class="list">${
    ts.map(taskRow).join('') ||
    '<div class="empty-state"><h4>No tasks assigned yet</h4><p class="muted">Tasks assigned to you will appear here when a project manager creates and assigns work.</p></div>'
  }</div></div>`;
}

function spread(start, total, max) {
  const out = {};
  if (!start || !Number(total)) return out;
  let d = new Date(start + 'T00:00:00'),
    left = Number(total),
    g = 0;
  while (left > 0 && g++ < 300) {
    if (![0, 6].includes(d.getDay())) {
      const h = Math.min(max, left);
      out[d.toISOString().slice(0, 10)] = h;
      left -= h;
    }
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function renderCapacity() {
  const users = S.data.users,
    days = [],
    today = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    days.push(d.toISOString().slice(0, 10));
  }
  const std = Number(S.data.settings.standardHoursPerDay || 8),
    cells = (u, date) => {
      const leave = S.data.leave.find((l) => l.user === u.name && l.date === date);
      if (leave)
        return `<div class="cap-cell leave" title="${esc(leave.note)}">${esc(leave.type)}</div>`;
      let hrs = 0;
      for (const t of leafTasks().filter(
        (t) => t.assignee === u.name && t.status !== 'Completed',
      )) {
        const map = spread(t.startDate, t.mhEstimate, std);
        hrs += map[date] || 0;
      }
      const cls = hrs > std ? 'over' : hrs >= std * 0.75 ? 'near' : '';
      return `<div class="cap-cell ${cls}"><b>${hrs || 0}h</b><br><small>${Math.max(0, (u.capacity || std) - hrs)}h free</small></div>`;
    };
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>Manpower / Resource Availability</h3><p class="muted">Booked hours, free capacity and leave for the next 7 days.</p></div>${
      S.data.permissions.canAssign
        ? '<button id="markLeave" class="ghost">+ Mark leave</button>'
        : ''
    }</div><div class="capacity"><div class="cap-row"><b>Team member</b>${days
      .map(
        (d) =>
          `<div class="cap-cell"><b>${new Date(d + 'T00:00:00').toLocaleDateString([], { weekday: 'short', day: 'numeric' })}</b></div>`,
      )
      .join('')}</div>${users
      .map(
        (u) =>
          `<div class="cap-row"><div class="cap-cell"><b>${esc(u.name)}</b><br><small>${esc(u.position || u.role)}</small></div>${days.map((d) => cells(u, d)).join('')}</div>`,
      )
      .join('')}</div></div>`;
  $('#markLeave')?.addEventListener('click', openLeave);
}

function renderManpower() {
  const month = new Date(),
    m = month.getMonth(),
    std = Number(S.data.settings.standardHoursPerDay || 8),
    rows = S.data.users.map((u) => ({
      u,
      ts: leafTasks().filter((t) => t.assignee === u.name && t.status !== 'Completed'),
    }));
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>Manpower Plan — ${month.toLocaleDateString(
      [],
      { month: 'long', year: 'numeric' },
    )}</h3><p class="muted">Daily planning across all Commercial and EER tasks. Hours are spread over working days from each task start date.</p></div><button id="capacityLink" class="ghost">Open Capacity</button></div><div class="table-wrap"><table class="table"><thead><tr><th>Employee</th><th>Projects</th><th>Total planned MH</th><th>Peak day</th><th>Over-capacity days</th></tr></thead><tbody>${rows
      .map(({ u, ts }) => {
        const dayLoads = {};
        ts.forEach((t) => {
          const mp = spread(t.startDate, t.mhEstimate, std);
          Object.entries(mp).forEach(([d, h]) => {
            if (new Date(d + 'T00:00:00').getMonth() === m) dayLoads[d] = (dayLoads[d] || 0) + h;
          });
        });
        const vals = Object.values(dayLoads);
        return `<tr><td><b>${esc(u.name)}</b><br><small>${esc(
          u.position || u.role,
        )}</small></td><td>${
          new Set(ts.map((t) => pFor(t)?.title).filter(Boolean)).size
        }</td><td>${ts.reduce((n, t) => n + Number(t.mhEstimate || 0), 0)}h</td><td>${
          vals.length ? Math.max(...vals) : 0
        }h</td><td>${vals.filter((v) => v > Number(u.capacity || std)).length}</td></tr>`;
      })
      .join('')}</tbody></table></div></div>`;
  $('#capacityLink').onclick = () => setView('capacity');
}

function renderReports() {
  if (!S.data.permissions.management) {
    $('#root').innerHTML =
      '<div class="panel"><h3>Management reporting</h3><p class="muted">Restricted to Senior Management.</p></div>';
    return;
  }
  const ts = leafTasks(),
    estimate = ts.reduce((n, t) => n + Number(t.mhEstimate || 0), 0),
    actual = ts.reduce((n, t) => n + Number(t.mhActual || 0), 0);
  $('#root').innerHTML = `<div class="stats">${stat('Estimated MH', estimate)}${stat(
    'Actual MH',
    actual,
  )}${stat('Variance', actual - estimate)}${stat(
    'Escalations',
    ts.filter((t) => t.flag).length,
  )}</div><div class="feature-grid"><div class="feature"><h4>Workload / Status</h4><p class="muted">Task counts grouped by current status.</p><button data-report="workload" class="primary">Export CSV</button></div><div class="feature"><h4>Escalation / Bottleneck</h4><p class="muted">Timestamped escalation history with reasons.</p><button data-report="escalations" class="primary">Export CSV</button></div><div class="feature"><h4>MH Variance</h4><p class="muted">Estimated vs actual man-hours by task.</p><button data-report="mh" class="primary">Export CSV</button></div></div><div class="panel" style="margin-top:14px"><h3>Status breakdown</h3><div class="table-wrap"><table class="table"><thead><tr><th>Status</th><th>Tasks</th></tr></thead><tbody>${Object.entries(
    ts.reduce((a, t) => ((a[t.status] = (a[t.status] || 0) + 1), a), {}),
  )
    .map(([s, c]) => `<tr><td>${esc(s)}</td><td>${c}</td></tr>`)
    .join('')}</tbody></table></div></div>`;
  $$('[data-report]').forEach(
    (b) => (b.onclick = () => download(`/api/reports/${b.dataset.report}.csv`)),
  );
}

function renderTeam() {
  const can = S.data.permissions.canManageTeam;
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>Team Roster</h3><p class="muted">People available in task assignment and project focal dropdowns.</p></div>${
      can ? '<button id="addUser" class="primary">+ Add team member</button>' : ''
    }</div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Role</th><th>Position</th><th>Daily capacity</th><th></th></tr></thead><tbody>${S.data.users
      .map(
        (u) =>
          `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.role)}</td><td>${esc(
            u.position || '—',
          )}</td><td>${esc(u.capacity || 8)}h</td><td>${
            can
              ? `<button class="ghost user-edit" data-user="${esc(
                  u.id || u.name,
                )}">Edit</button> <button class="danger user-del" data-user="${esc(
                  u.id || u.name,
                )}">Remove</button>`
              : ''
          }</td></tr>`,
      )
      .join('')}</tbody></table></div></div>`;
  $('#addUser')?.addEventListener('click', () => openUser());
  $$('.user-edit').forEach((b) => (b.onclick = () => openUser(b.dataset.user)));
  $$('.user-del').forEach((b) => (b.onclick = () => deleteUser(b.dataset.user)));
}

function renderSettings() {
  const can = S.data.permissions.canConfigure,
    st = S.data.settings;
  $('#root').innerHTML =
    `<div class="panel"><h3>Field & System Settings</h3><p class="muted">Configuration used by the tracker and resource planning.</p><div class="form-grid"><div class="field"><label>Standard hours per day</label><input id="stdHours" type="number" value="${esc(
      st.standardHoursPerDay || 8,
    )}" ${
      can ? '' : 'disabled'
    }></div><div class="field"><label>Departments (comma-separated)</label><input id="departments" value="${esc(
      (st.departments || []).join(', '),
    )}" ${
      can ? '' : 'disabled'
    }></div></div><div class="field"><label>Commercial / pricing field group</label><textarea id="commercialFields" ${
      can ? '' : 'disabled'
    }>${esc(
      (st.commercialFields || []).join(', '),
    )}</textarea><small>These fields are masked from non-management API responses.</small></div>${
      can ? '<button id="saveSettings" class="primary">Save settings</button>' : ''
    }</div>`;
  $('#saveSettings')?.addEventListener('click', async () => {
    await api('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        standardHoursPerDay: Number($('#stdHours').value || 8),
        departments: $('#departments')
          .value.split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        commercialFields: $('#commercialFields')
          .value.split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      }),
    });
    await load();
    toast('Settings saved');
  });
}

function renderAudit() {
  if (!canSeeAudit()) {
    renderSettings();
    return;
  }
  const items = S.data.audit;
  $('#root').innerHTML =
    `<div class="panel"><div class="panel-head"><div><h3>Audit & History</h3><p class="muted">Assignments, status/MH changes, escalations, project changes, comments, roster and leave updates.</p></div><input id="auditSearch" placeholder="Search audit…"></div><div id="auditList">${auditHtml(
      items,
    )}</div></div>`;
  $('#auditSearch').oninput = (e) => {
    $('#auditList').innerHTML = auditHtml(
      items.filter((a) =>
        `${a.text} ${a.user} ${JSON.stringify(a.changes || [])}`
          .toLowerCase()
          .includes(e.target.value.toLowerCase()),
      ),
    );
  };
}

function auditHtml(items) {
  return `<div class="audit">${
    items
      .map(
        (a) =>
          `<div class="audit-item"><div class="dot"></div><div><b>${esc(a.text)}</b><div><small>${esc(a.user)} · ${fmtDate(
            a.ts,
          )} ${new Date(a.ts).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}</small></div>${
            a.changes?.length
              ? `<div class="changes">${a.changes.map((c) => `<span><b>${esc(c.field)}</b>: ${esc(c.from || '—')} → ${esc(c.to || '—')}</span>`).join('')}</div>`
              : ''
          }</div></div>`,
      )
      .join('') || '<p class="muted">No audit entries.</p>'
  }</div>`;
}

function hierarchy(p) {
  const ts = pTasks(p.id),
    wps = ts.filter((t) => Number(t.level) === 2),
    leaf = ts.filter((t) => Number(t.level) >= 3);
  return `<div class="hierarchy"><div class="h1"><span class="level">L1</span><div><b>${esc(p.wbs)} · ${esc(
    p.title,
  )}</b><br><small>${esc(p.client)} · ${esc(p.stage)}</small></div></div>${wps
    .map(
      (w) =>
        `<div><div class="h2"><div><span class="level l2">L2</span> <b>${esc(w.wbs)} · ${esc(
          w.title,
        )}</b></div>${
          S.data.permissions.canAssign
            ? `<button class="ghost addTask" data-parent="${esc(w.wbs)}">+ Add task</button>`
            : ''
        }</div>${leaf
          .filter((t) => t.parentWbs === w.wbs)
          .map(
            (t) =>
              `<div class="h3" data-task="${t.id}"><span class="level l3">L3</span><div style="flex:1"><b>${esc(t.wbs)} · ${esc(
                t.title,
              )}</b>${pills([t.assignee, t.status, t.department, t.flag])}</div><small>${
                t.mhActual ?? '—'
              } / ${t.mhEstimate ?? '—'} MH</small></div>`,
          )
          .join('')}</div>`,
    )
    .join('')}</div>`;
}

function openProject(pid) {
  const p = S.data.projects.find((x) => x.id === pid);
  if (!p) return;
  S.activeProject = pid;
  const history = S.data.audit.filter((a) => a.projectId === pid);
  $('#modal').className = 'modal';
  $('#modal').innerHTML =
    `<button class="close">×</button><div class="project-head"><div><p class="eyebrow">${
      p.type === 'commercial' ? 'Commercial Project' : 'Internal EER'
    }</p><h1>${esc(p.wbs)} · ${esc(p.title)}</h1>${pills([
      p.client,
      p.stage,
      `Owner: ${p.owner}`,
      `Priority: ${p.priority}`,
    ])}</div><div>${
      S.data.permissions.canAssign
        ? '<button id="addTaskTop" class="primary">+ Add task</button>'
        : ''
    } ${
      S.data.permissions.canAssign ? '<button id="addWp" class="ghost">+ Level 2</button>' : ''
    }</div></div><div class="info-grid"><div class="info"><small>Aircraft</small><b>${esc(
      p.aircraft || '—',
    )}</b></div><div class="info"><small>EDD</small><b>${fmtDate(
      p.edd,
    )}</b></div><div class="info"><small>DOA focal</small><b>${esc(
      p.doaFocal || '—',
    )}</b></div><div class="info"><small>Scope</small><b>${esc(p.scope || '—')}</b></div></div>${
      p.pricing
        ? `<div class="commercial"><b>Commercial</b><span>ROM: ${esc(
            p.pricing.rom || '—',
          )}</span><span>PO: ${esc(p.pricing.poStatus || '—')}</span><span>NRE: ${esc(
            p.nreStatus || '—',
          )}</span></div>`
        : ''
    }<div class="tabs" style="margin-top:16px"><button class="active ptab" data-tab="tasks">Hierarchy & Tasks</button><button class="ptab" data-tab="details">Project Details</button>${
      canSeeAudit() ? '<button class="ptab" data-tab="history">Project History</button>' : ''
    }</div><div id="pcontent">${hierarchy(p)}</div>`;
  openOverlay();
  bindProjectModal(p, history);
}

function bindProjectModal(p, history) {
  $('.close').onclick = closeOverlay;
  $('#addTaskTop')?.addEventListener('click', () => openTaskForm(p.id));
  $('#addWp')?.addEventListener('click', () => openWpForm(p.id));
  $$('.addTask').forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openTaskForm(p.id, b.dataset.parent);
      }),
  );
  $$('#pcontent [data-task]').forEach((x) => (x.onclick = () => openTask(x.dataset.task)));
  $$('.ptab').forEach(
    (b) =>
      (b.onclick = () => {
        $$('.ptab').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        if (b.dataset.tab === 'tasks') {
          $('#pcontent').innerHTML = hierarchy(p);
          bindProjectModal(p, history);
        }
        if (b.dataset.tab === 'details') renderProjectDetails(p);
        if (b.dataset.tab === 'history') $('#pcontent').innerHTML = auditHtml(history);
      }),
  );
}

function renderProjectDetails(p) {
  $('#pcontent').innerHTML =
    `<div class="form-grid"><div class="field"><label>Client</label><input id="pdClient" value="${esc(
      p.client,
    )}"></div><div class="field"><label>Project title</label><input id="pdTitle" value="${esc(
      p.title,
    )}"></div><div class="field"><label>Release type</label><input id="pdRelease" value="${esc(
      p.releaseType || '',
    )}"></div><div class="field"><label>Sector</label><input id="pdSector" value="${esc(
      p.sector || '',
    )}"></div><div class="field"><label>Owner</label><select id="pdOwner">${S.data.users
      .map((u) => `<option ${u.name === p.owner ? 'selected' : ''}>${esc(u.name)}</option>`)
      .join('')}</select></div><div class="field"><label>Stage</label><select id="pdStage">${[
      'RFQ',
      'Awarded',
      'In Progress',
      'Escalated',
      'Completed',
    ]
      .map((s) => `<option ${s === p.stage ? 'selected' : ''}>${s}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>EDD</label><input id="pdEdd" type="date" value="${esc(
      p.edd || '',
    )}"></div><div class="field"><label>Client focal</label><input id="pdClientFocal" value="${esc(
      p.clientFocal || '',
    )}"></div></div><div class="field"><label>Scope</label><textarea id="pdScope">${esc(
      p.scope || '',
    )}</textarea></div><div class="field"><label>Required input data</label><textarea id="pdInputs">${esc(
      p.requiredInputs || '',
    )}</textarea></div><div class="field"><label>Deliverables</label><textarea id="pdDeliverables">${esc(
      p.deliverables || '',
    )}</textarea></div>${
      p.pricing
        ? `<h3>Commercial fields</h3><div class="form-grid"><div class="field"><label>ROM</label><input id="pdRom" value="${esc(
            p.pricing.rom || '',
          )}"></div><div class="field"><label>PO Status</label><input id="pdPo" value="${esc(
            p.pricing.poStatus || '',
          )}"></div></div><div class="field"><label>Negotiation notes</label><textarea id="pdNeg">${esc(
            p.pricing.negotiationNotes || '',
          )}</textarea></div>`
        : ''
    }<div class="modal-actions">${
      S.data.permissions.management
        ? '<button id="deleteProject" class="danger">Delete project</button>'
        : ''
    }<button id="saveProject" class="primary">Save changes</button></div>`;
  $('#saveProject').onclick = async () => {
    const b = {
      client: $('#pdClient').value,
      title: $('#pdTitle').value,
      releaseType: $('#pdRelease').value,
      sector: $('#pdSector').value,
      owner: $('#pdOwner').value,
      stage: $('#pdStage').value,
      status: $('#pdStage').value,
      edd: $('#pdEdd').value,
      clientFocal: $('#pdClientFocal').value,
      scope: $('#pdScope').value,
      requiredInputs: $('#pdInputs').value,
      deliverables: $('#pdDeliverables').value,
    };
    if (p.pricing)
      Object.assign(b, {
        rom: $('#pdRom').value,
        poStatus: $('#pdPo').value,
        negotiationNotes: $('#pdNeg').value,
      });
    await api(`/api/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify(b) });
    await load();
    toast('Project updated');
    openProject(p.id);
  };
  $('#deleteProject')?.addEventListener('click', async () => {
    if (confirm('Delete this project and all child tasks?')) {
      await api(`/api/projects/${p.id}`, { method: 'DELETE' });
      closeOverlay();
      await load();
      toast('Project deleted');
    }
  });
}

function openTask(id) {
  const t = S.data.tasks.find((x) => x.id === id),
    p = pFor(t),
    comments = S.data.comments.filter((c) => c.taskId === id);
  $('#drawer').innerHTML =
    `<button class="close" id="drawerClose">×</button><p class="eyebrow">${esc(
      p?.title,
    )}</p><h2>${esc(t.wbs)} · ${esc(
      t.title,
    )}</h2><div class="field"><label>Status</label><select id="tStatus">${statuses
      .map((s) => `<option ${t.status === s ? 'selected' : ''}>${s}</option>`)
      .join('')}</select></div><div class="field"><label>Assignee</label><select id="tAssignee" ${
      S.data.permissions.canAssign ? '' : 'disabled'
    }><option>Unassigned</option>${S.data.users
      .map((u) => `<option ${t.assignee === u.name ? 'selected' : ''}>${esc(u.name)}</option>`)
      .join(
        '',
      )}</select></div><div class="form-grid"><div class="field"><label>MH Estimate</label><input id="tEst" type="number" value="${esc(
      t.mhEstimate ?? '',
    )}" ${
      S.data.permissions.canAssign ? '' : 'disabled'
    }></div><div class="field"><label>Actual MH</label><input id="tAct" type="number" value="${esc(
      t.mhActual ?? '',
    )}"></div></div><div class="field"><label>Dependency / blocked by</label><input id="tDep" value="${esc(
      t.dependency || '',
    )}"></div><div class="form-grid"><div class="field"><label>Escalation flag</label><select id="tFlag"><option value=""></option><option ${
      t.flag === 'Escalation' ? 'selected' : ''
    }>Escalation</option><option ${
      t.flag === 'Bottleneck' ? 'selected' : ''
    }>Bottleneck</option></select></div><div class="field"><label>Due date</label><input id="tDue" type="date" value="${esc(
      t.dueDate || '',
    )}" ${
      S.data.permissions.canAssign ? '' : 'disabled'
    }></div></div><div class="field"><label>Escalation reason</label><textarea id="tReason">${esc(
      t.flagReason || '',
    )}</textarea></div><div class="field"><label>Remarks</label><textarea id="tRemarks">${esc(
      t.remarks || '',
    )}</textarea></div><button id="saveTask" class="primary full">Save task</button>${
      S.data.permissions.canAssign
        ? '<button id="delTask" class="danger full" style="margin-top:8px">Delete task</button>'
        : ''
    }<hr><h3>Comments / updates</h3><div class="list">${
      comments
        .map(
          (c) =>
            `<div class="card"><b>${esc(c.user)}</b> <small>${fmtDate(c.ts)}</small><p>${esc(c.text)}</p></div>`,
        )
        .join('') || '<p class="muted">No comments yet.</p>'
    }</div><div class="field"><textarea id="newComment" placeholder="Add update/comment…"></textarea></div><button id="addComment" class="ghost full">Add comment</button>`;
  $('#drawer').classList.remove('hidden');
  $('#drawerClose').onclick = () => $('#drawer').classList.add('hidden');
  $('#saveTask').onclick = async () => {
    try {
      await api(`/api/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: $('#tStatus').value,
          assignee: $('#tAssignee').value,
          mhEstimate: $('#tEst').value,
          mhActual: $('#tAct').value,
          dependency: $('#tDep').value,
          flag: $('#tFlag').value,
          flagReason: $('#tReason').value,
          dueDate: $('#tDue').value,
          remarks: $('#tRemarks').value,
        }),
      });
      await load();
      toast('Task updated');
      $('#drawer').classList.add('hidden');
      if (S.activeProject) openProject(S.activeProject);
    } catch (e) {
      toast(e.message);
    }
  };
  $('#delTask')?.addEventListener('click', async () => {
    if (confirm('Delete this task?')) {
      await api(`/api/tasks/${id}`, { method: 'DELETE' });
      $('#drawer').classList.add('hidden');
      await load();
      if (S.activeProject) openProject(S.activeProject);
    }
  });
  $('#addComment').onclick = async () => {
    const text = $('#newComment').value.trim();
    if (!text) return;
    await api(`/api/tasks/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
    await load();
    openTask(id);
    toast('Comment added');
  };
}

function openProjectForm() {
  const canC = S.data.permissions.canCreateCommercial;
  modalSmall(
    `<h2>New project card</h2><div class="form-grid"><div class="field"><label>Card type</label><select id="pType"><option value="internal_eer">Internal (EER)</option>${
      canC ? '<option value="commercial">Commercial Project</option>' : ''
    }</select></div><div class="field"><label>Client</label><input id="pClient"></div><div class="field"><label>Project title</label><input id="pTitle"></div><div class="field"><label>Owner</label><select id="pOwner">${S.data.users
      .map((u) => `<option>${esc(u.name)}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>Release type</label><input id="pRelease" placeholder="EASA / GCAA / CoC"></div><div class="field"><label>Sector</label><input id="pSector" placeholder="21J / 21G / 145"></div><div class="field"><label>EDD</label><input id="pEdd" type="date"></div><div class="field"><label>Priority</label><select id="pPriority">${priorities
      .map((x) => `<option>${x}</option>`)
      .join(
        '',
      )}</select></div></div><div class="field"><label>Scope</label><textarea id="pScope"></textarea></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="createProject" class="primary">Create project</button></div>`,
  );
  $('#createProject').onclick = async () => {
    if (!$('#pTitle').value.trim()) return toast('Project title is required');
    const p = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        type: $('#pType').value,
        client: $('#pClient').value,
        title: $('#pTitle').value,
        owner: $('#pOwner').value,
        releaseType: $('#pRelease').value,
        sector: $('#pSector').value,
        edd: $('#pEdd').value,
        priority: $('#pPriority').value,
        scope: $('#pScope').value,
      }),
    });
    closeOverlay();
    await load();
    toast('Project created');
    openProject(p.project.id);
  };
}

function openWpForm(pid) {
  modalSmall(
    `<h2>Add Level 2 work package</h2><div class="field"><label>Work package / department</label><input id="wpTitle" placeholder="Certification"></div><div class="field"><label>Assignee</label><select id="wpAssignee"><option>Unassigned</option>${S.data.users
      .map((u) => `<option>${esc(u.name)}</option>`)
      .join(
        '',
      )}</select></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="createWp" class="primary">Create</button></div>`,
  );
  $('#createWp').onclick = async () => {
    await api('/api/work-packages', {
      method: 'POST',
      body: JSON.stringify({
        projectId: pid,
        title: $('#wpTitle').value,
        department: $('#wpTitle').value,
        assignee: $('#wpAssignee').value,
      }),
    });
    closeOverlay();
    await load();
    openProject(pid);
    toast('Work package added');
  };
}

function openTaskForm(pid, parent) {
  const p = S.data.projects.find((x) => x.id === pid),
    wps = pTasks(pid).filter((t) => Number(t.level) === 2);
  modalSmall(
    `<h2>Add task to ${esc(p.wbs)}</h2><div class="field"><label>Parent / Work Package</label><select id="nParent">${
      wps
        .map(
          (w) =>
            `<option value="${esc(w.wbs)}" ${w.wbs === parent ? 'selected' : ''}>${esc(w.wbs)} · ${esc(w.title)}</option>`,
        )
        .join('') || `<option value="${esc(p.wbs)}">${esc(p.wbs)} · Project</option>`
    }</select></div><div class="field"><label>Task title</label><input id="nTitle"></div><div class="form-grid"><div class="field"><label>Department</label><select id="nDept">${(
      S.data.settings.departments || []
    )
      .map((d) => `<option>${esc(d)}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>Assignee</label><select id="nAssignee"><option value="">Unassigned</option>${S.data.users
      .map((u) => `<option>${esc(u.name)}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>MH estimate</label><input id="nEst" type="number" value="0"></div><div class="field"><label>Priority</label><select id="nPriority">${priorities
      .map((x) => `<option>${x}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>Start date</label><input id="nStart" type="date" value="${new Date()
      .toISOString()
      .slice(
        0,
        10,
      )}"></div><div class="field"><label>Due date</label><input id="nDue" type="date"></div></div><div class="field"><label>Dependency / Blocked by</label><input id="nDep"></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="createTask" class="primary">Create task</button></div>`,
  );
  $('#createTask').onclick = async () => {
    if (!$('#nTitle').value.trim()) return toast('Task title is required');
    await api('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        projectId: pid,
        parentWbs: $('#nParent').value,
        title: $('#nTitle').value,
        department: $('#nDept').value,
        assignee: $('#nAssignee').value,
        priority: $('#nPriority').value,
        mhEstimate: $('#nEst').value,
        startDate: $('#nStart').value,
        dueDate: $('#nDue').value,
        dependency: $('#nDep').value,
      }),
    });
    closeOverlay();
    await load();
    openProject(pid);
    toast('Task added');
  };
}

function openLeave() {
  modalSmall(
    `<h2>Mark leave / availability</h2><div class="field"><label>Team member</label><select id="lUser">${S.data.users
      .map((u) => `<option>${esc(u.name)}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>Date</label><input id="lDate" type="date"></div><div class="field"><label>Type</label><select id="lType"><option>Leave</option><option>OOO</option><option>Training</option></select></div><div class="field"><label>Note</label><input id="lNote"></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveLeave" class="primary">Save</button></div>`,
  );
  $('#saveLeave').onclick = async () => {
    await api('/api/leave', {
      method: 'POST',
      body: JSON.stringify({
        user: $('#lUser').value,
        date: $('#lDate').value,
        type: $('#lType').value,
        note: $('#lNote').value,
      }),
    });
    closeOverlay();
    await load();
    toast('Availability updated');
  };
}

function openUser(key) {
  const u = key ? S.data.users.find((x) => (x.id || x.name) === key) : null;
  modalSmall(
    `<h2>${
      u ? 'Edit' : 'Add'
    } team member</h2><div class="field"><label>Name</label><input id="uName" value="${esc(
      u?.name || '',
    )}"></div><div class="form-grid"><div class="field"><label>Role</label><select id="uRole">${[
      'Senior Management',
      'LTSE',
      'TSE/JTSE',
    ]
      .map((r) => `<option ${u?.role === r ? 'selected' : ''}>${r}</option>`)
      .join(
        '',
      )}</select></div><div class="field"><label>Position</label><input id="uPos" value="${esc(
      u?.position || '',
    )}"></div><div class="field"><label>Daily capacity</label><input id="uCap" type="number" value="${esc(
      u?.capacity || 8,
    )}"></div></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveUser" class="primary">Save</button></div>`,
  );
  $('#saveUser').onclick = async () => {
    const payload = {
      name: $('#uName').value,
      role: $('#uRole').value,
      position: $('#uPos').value,
      capacity: $('#uCap').value,
    };
    await api(u ? `/api/users/${encodeURIComponent(u.id || u.name)}` : '/api/users', {
      method: u ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    closeOverlay();
    await load();
    toast('Team roster updated');
  };
}

async function deleteUser(key) {
  if (!confirm('Remove this team member from the roster? Existing task names are retained.'))
    return;
  await api(`/api/users/${encodeURIComponent(key)}`, { method: 'DELETE' });
  await load();
  toast('Team member removed');
}

function modalSmall(html) {
  $('#modal').className = 'modal small';
  $('#modal').innerHTML = `<button class="close">×</button>${html}`;
  openOverlay();
  $('.close').onclick = closeOverlay;
  $$('.cancel').forEach((b) => (b.onclick = closeOverlay));
}

function openOverlay() {
  $('#overlay').classList.remove('hidden');
}

function closeOverlay() {
  $('#overlay').classList.add('hidden');
  S.activeProject = null;
}

function bindRows() {
  $$('[data-project]').forEach((x) => (x.onclick = () => openProject(x.dataset.project)));
  $$('[data-task]').forEach((x) => (x.onclick = () => openTask(x.dataset.task)));
}

async function download(url) {
  const r = await fetch(url, { headers: { 'x-role': S.role } });
  if (!r.ok) {
    toast('Export failed');
    return;
  }
  const blob = await r.blob(),
    a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download =
    (r.headers.get('content-disposition') || '').match(/filename="?([^";]+)/)?.[1] || 'export.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

function parseCSV(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (!lines.length) return [];
  const parse = (l) => {
    const a = [];
    let s = '',
      q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') {
        if (q && l[i + 1] === '"') {
          s += '"';
          i++;
        } else q = !q;
      } else if (c === ',' && !q) {
        a.push(s);
        s = '';
      } else s += c;
    }
    a.push(s);
    return a;
  };
  const h = parse(lines[0]);
  return lines
    .slice(1)
    .map((l) => Object.fromEntries(parse(l).map((v, i) => [h[i] || `col${i}`, v])));
}

async function importFile(file) {
  const text = await file.text(),
    rows = parseCSV(text);
  if (!rows.length) return toast('No CSV rows found');
  if (!confirm(`Import ${rows.length} rows into the current demo data?`)) return;
  const d = await api('/api/import', { method: 'POST', body: JSON.stringify({ rows }) });
  await load();
  toast(`Imported ${d.projects} projects and ${d.tasks} tasks`);
}

function showNotifications() {
  const ns = S.data.notifications;
  $('#drawer').innerHTML =
    `<button class="close" id="drawerClose">×</button><h2>Notifications</h2><div class="list">${
      ns
        .map(
          (n) => `<div class="card"><b>${esc(n.text)}</b><br><small>${fmtDate(n.ts)}</small></div>`,
        )
        .join('') || '<p class="muted">No notifications.</p>'
    }</div><button id="markRead" class="ghost full">Mark all read</button>`;
  $('#drawer').classList.remove('hidden');
  $('#drawerClose').onclick = () => $('#drawer').classList.add('hidden');
  $('#markRead').onclick = async () => {
    await api('/api/notifications/read', { method: 'POST', body: '{}' });
    await load();
    $('#drawer').classList.add('hidden');
  };
}

$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  $('#loginError').textContent = '';
  try {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({
        user: $('#loginUser').value,
        id: $('#loginId').value,
        password: $('#loginPassword').value,
      }),
    });
    showApp();
    await load();
  } catch (err) {
    $('#loginError').textContent = err.message;
  }
};
$('#logout').onclick = async () => {
  await api('/api/logout', { method: 'POST', body: '{}' }).catch(() => {});
  S.data = null;
  showLogin();
};
$('#role').onchange = async (e) => {
  S.role = e.target.value;
  if (S.view === 'audit' && !['Senior Management', 'Admin'].includes(S.role)) S.view = 'overview';
  await load();
};
$$('#nav button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
$('#search').oninput = (e) => {
  S.query = e.target.value;
  render();
};
$('#newProject').onclick = openProjectForm;
$('#notif').onclick = showNotifications;
$('#export').onclick = () => download('/api/export.csv');
$('#import').onclick = () => $('#fileInput').click();
$('#fileInput').onchange = (e) => {
  if (e.target.files[0]) importFile(e.target.files[0]);
  e.target.value = '';
};
$('#myOnly').onclick = () => setView('mytasks');
$('#overlay').onclick = (e) => {
  if (e.target === $('#overlay')) closeOverlay();
};
showLogin();
api('/api/bootstrap')
  .then(() => {
    showApp();
    return load();
  })
  .catch(() => showLogin());
setInterval(() => {
  if (S.data) load().catch(() => {});
}, 30000);
