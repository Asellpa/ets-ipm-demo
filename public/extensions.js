(() => {
  const originalSetView = window.setView || setView;
  const originalRender = window.render || render;
  const titleMap = {
    commercial: 'Commercial RFQs',
    eer: 'EER Support',
    manpower: 'Manpower Plan',
    team: 'Team Roster',
    settings: 'Field Settings',
  };
  function allProjects() {
    return state.data?.projects || [];
  }
  function allTasks() {
    return state.data?.tasks || [];
  }
  function project(id) {
    return allProjects().find((p) => p.id === id);
  }
  function pill(v) {
    return `<span class="pill">${esc(v || '—')}</span>`;
  }
  function visibleProjectTable(items) {
    return `<div class="panel"><table class="data-table"><thead><tr><th>WBS</th><th>Project / RFQ</th><th>Client</th><th>Stage</th><th>Owner</th><th>Priority</th><th>EDD</th></tr></thead><tbody>${items.map((p) => `<tr class="project-row" data-project="${p.id}"><td><strong>${esc(p.wbs)}</strong></td><td>${esc(p.title)}</td><td>${esc(p.client)}</td><td>${pill(p.stage)}</td><td>${esc(p.owner)}</td><td>${esc(p.priority || 'Normal')}</td><td>${esc(p.edd || '—')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function bindProjectRows() {
    document
      .querySelectorAll('#viewRoot [data-project]')
      .forEach((el) => (el.onclick = () => openProject(el.dataset.project)));
  }
  function renderCommercial() {
    const ps = allProjects().filter((p) => p.type === 'commercial');
    $('#viewRoot').innerHTML =
      `<div class="prototype-banner"><div><strong>Commercial RFQ / Project Register</strong><small>Visible tracker fields for RFQ handover, award and delivery.</small></div><span class="coming-tag">Demo view</span></div><div class="toolbar-row">${pill(ps.length + ' commercial records')}${pill(ps.filter((p) => p.stage === 'RFQ').length + ' at RFQ')}${pill(ps.filter((p) => p.stage === 'In Progress').length + ' in progress')}<button class="ghost" onclick="document.getElementById('newProjectBtn').click()">+ Add Commercial RFQ</button></div>${visibleProjectTable(ps)}`;
    bindProjectRows();
  }
  function renderEer() {
    const ps = allProjects().filter((p) => p.type === 'internal_eer');
    $('#viewRoot').innerHTML =
      `<div class="prototype-banner"><div><strong>Engineering Enquiry Request (EER) Support</strong><small>Internal engineering requests, support activities and follow-up tasks.</small></div><span class="coming-tag">Demo view</span></div><div class="toolbar-row">${pill(ps.length + ' EER records')}<button class="ghost" onclick="document.getElementById('newProjectBtn').click()">+ New EER</button></div>${visibleProjectTable(ps)}`;
    bindProjectRows();
  }
  function renderTeam() {
    const users = state.data.users || [];
    const rows = users
      .map((u, i) => {
        const mine = allTasks().filter((t) => t.assignee === u.name);
        const open = mine.filter((t) => t.status !== 'Completed').length;
        const booked = mine.reduce((s, t) => s + Number(t.mhEstimate || 0), 0);
        return `<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.role || ['Senior Management', 'LTSE', 'TSE/JTSE', 'LTSE'][i] || 'Team')}</td><td>${i % 2 ? 'Structures' : 'Cabin / Interiors'}</td><td>${open}</td><td>${booked} MH</td><td>${pill(i === 2 ? 'Available' : 'Active')}</td></tr>`;
      })
      .join('');
    $('#viewRoot').innerHTML =
      `<div class="prototype-banner"><div><strong>Team / Staff Roster</strong><small>Engineering team availability, role, discipline and current workload.</small></div><button class="ghost">+ Add team member</button></div><div class="panel"><table class="data-table"><thead><tr><th>Name</th><th>Role</th><th>Discipline</th><th>Open Tasks</th><th>Booked MH</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function renderManpower() {
    const users = state.data.users || [];
    const rows = users
      .map((u) => {
        const booked = allTasks()
          .filter((t) => t.assignee === u.name && t.status !== 'Completed')
          .reduce((s, t) => s + Number(t.mhEstimate || 0), 0);
        const pct = Math.min(130, Math.round((booked / 40) * 100));
        return `<div class="capacity-row"><strong>${esc(u.name)}</strong><div class="capacity-track"><div class="capacity-fill ${pct > 100 ? 'over' : ''}" style="width:${Math.min(100, pct)}%"></div></div><span>${booked}/40 MH</span></div>`;
      })
      .join('');
    $('#viewRoot').innerHTML =
      `<div class="prototype-banner"><div><strong>Manpower Planning</strong><small>Planned engineering load against weekly available capacity.</small></div><div>${pill('Week view')} ${pill('40 MH baseline')}</div></div><div class="panel"><h3>Resource loading</h3><div class="capacity-bars">${rows}</div></div><div class="feature-grid" style="margin-top:14px"><div class="feature-card"><h4>Leave & availability</h4><p>Reserve leave, training and unavailable periods against individual capacity.</p><button class="ghost">Manage availability</button></div><div class="feature-card"><h4>Forward planning</h4><p>Review upcoming RFQ and awarded project demand before assignment.</p><button class="ghost">View forecast</button></div><div class="feature-card"><h4>Over-allocation</h4><p>Highlight engineers whose assigned MH exceeds planned capacity.</p><button class="ghost">Review conflicts</button></div></div>`;
  }
  function renderSettings() {
    const groups = [
      [
        'Project Information',
        [
          'WBS / Project No.',
          'Project / RFQ Name',
          'Customer',
          'Aircraft / Product',
          'Project Owner',
          'Priority',
          'EDD',
        ],
      ],
      [
        'Commercial / RFQ',
        ['ROM / Price', 'PO Status', 'RFQ Due Date', 'Award Status', 'Commercial Remarks'],
      ],
      [
        'Engineering Task',
        [
          'Work Package',
          'Task / Subtask',
          'Assignee',
          'Department',
          'Estimated MH',
          'Actual MH',
          'Due Date',
          'Dependency',
        ],
      ],
      [
        'Status & Escalation',
        ['Project Stage', 'Task Status', 'Bottleneck / Flag', 'Escalation Reason', 'Remarks'],
      ],
      [
        'Capacity & Planning',
        ['Available MH', 'Booked MH', 'Leave / Unavailable', 'Utilisation', 'Forward Load'],
      ],
      [
        'Audit & Notifications',
        [
          'Created By / Date',
          'Updated By / Date',
          'Change History',
          'Assignment Notification',
          'Escalation Notification',
        ],
      ],
    ];
    $('#viewRoot').innerHTML =
      `<div class="prototype-banner"><div><strong>Field Group Settings</strong><small>Visible configuration areas carried into the demo from the work tracker.</small></div><span class="coming-tag">Visual only</span></div><div class="field-groups">${groups.map((g) => `<div class="field-group"><h3>${g[0]}</h3>${g[1].map((x) => `<div class="field-line"><span>${x}</span><span>Visible</span></div>`).join('')}<button class="ghost" style="margin-top:10px">Configure fields</button></div>`).join('')}</div>`;
  }
  window.setView = setView = function (view) {
    state.view = view;
    $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    render();
  };
  window.render = render = function () {
    if (!state.data) return;
    if (titleMap[state.view]) $('#pageTitle').textContent = titleMap[state.view];
    if (state.view === 'commercial') return renderCommercial();
    if (state.view === 'eer') return renderEer();
    if (state.view === 'team') return renderTeam();
    if (state.view === 'manpower') return renderManpower();
    if (state.view === 'settings') return renderSettings();
    return originalRender();
  };
  document
    .querySelectorAll('#nav button')
    .forEach((btn) => (btn.onclick = () => setView(btn.dataset.view)));
  $('#myTasksQuickBtn')?.addEventListener('click', () => setView('mytasks'));
  $('#teamQuickBtn')?.addEventListener('click', () => setView('team'));
  $('#settingsQuickBtn')?.addEventListener('click', () => setView('settings'));
  $('#exportQuickBtn')?.addEventListener('click', () => {
    window.location = '/api/export.csv';
  });
  $('#importBtn')?.addEventListener('click', () =>
    toast(
      'Import workspace is included in the tracker design; file processing is not enabled in this demo yet.',
    ),
  );
})();
