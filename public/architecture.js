// Project register and configuration layer for the ETS IPM demo.
(() => {
  const CFG_KEY = 'ets_ipm_architecture_v1';
  const DEFAULT_CFG = {
    projectTypes: [
      {
        id: 'commercial',
        name: 'Commercial RFQ',
        workflowId: 'wf-commercial',
        description: 'External/customer commercial project and RFQ lifecycle',
      },
      {
        id: 'internal_eer',
        name: 'Internal EER',
        workflowId: 'wf-eer',
        description: 'Internal engineering request and delivery lifecycle',
      },
    ],
    workflows: [
      {
        id: 'wf-commercial',
        name: 'Commercial RFQ Workflow',
        description: 'RFQ through award, delivery and closure',
        stages: ['RFQ', 'Awarded', 'In Progress', 'Escalated', 'Completed'],
        objects: [
          {
            id: 'obj-commercial-details',
            name: 'Commercial Details',
            stage: 'RFQ',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'hidden',
              'TSE/JTSE': 'hidden',
            },
          },
          {
            id: 'obj-eng-planning',
            name: 'Engineering Planning',
            stage: 'RFQ',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'edit',
              'TSE/JTSE': 'hidden',
            },
          },
          {
            id: 'obj-signoff',
            name: 'Sign-off',
            stage: 'Awarded',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'view',
              'TSE/JTSE': 'view',
            },
          },
        ],
      },
      {
        id: 'wf-eer',
        name: 'Internal EER Workflow',
        description: 'Internal request, planning, execution, sign-off and closure',
        stages: ['Raised', 'Review', 'Planning', 'In Progress', 'Sign-off', 'Completed'],
        objects: [
          {
            id: 'obj-request',
            name: 'Request Details',
            stage: 'Raised',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'edit',
              'TSE/JTSE': 'edit',
            },
          },
          {
            id: 'obj-planning',
            name: 'Planning',
            stage: 'Planning',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'edit',
              'TSE/JTSE': 'view',
            },
          },
          {
            id: 'obj-project-info',
            name: 'Project Information',
            stage: 'Planning',
            parent: 'obj-planning',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'edit',
              'TSE/JTSE': 'view',
            },
          },
          {
            id: 'obj-members',
            name: 'Project Members',
            stage: 'Planning',
            parent: 'obj-project-info',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'edit',
              'TSE/JTSE': 'view',
            },
          },
          {
            id: 'obj-eer-signoff',
            name: 'Sign-off',
            stage: 'Sign-off',
            parent: '',
            permissions: {
              'System Administrator': 'edit',
              'Senior Management': 'edit',
              LTSE: 'view',
              'TSE/JTSE': 'view',
            },
          },
        ],
      },
    ],
    register: {
      columns: ['wbs', 'type', 'client', 'title', 'owner', 'priority', 'stage', 'status', 'edd'],
    },
    resource: { standardHoursPerDay: 8, workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  };
  const PROFILES = ['System Administrator', 'Senior Management', 'LTSE', 'TSE/JTSE'];
  const COLUMN_LABELS = {
    wbs: 'WBS / ID',
    type: 'Type',
    client: 'Client',
    title: 'Project',
    aircraft: 'Aircraft',
    registration: 'A/C Reg',
    owner: 'Owner / PM',
    priority: 'Priority',
    stage: 'Stage',
    status: 'Status',
    startDate: 'Start Date',
    edd: 'EDD',
    sector: 'Sector',
  };
  let registerTab = 'all';
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function config() {
    try {
      const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
      return c && c.workflows ? c : clone(DEFAULT_CFG);
    } catch {
      return clone(DEFAULT_CFG);
    }
  }
  function saveConfig(c) {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
    api('/api/workflow-config', { method: 'PUT', body: JSON.stringify({ config: c }) })
      .then(() => toast('Configuration saved'))
      .catch((err) => toast('Save failed: ' + err.message));
  }
  function isAdmin() {
    return !!(S.data?.permissions?.manageSettings || S.data?.permissions?.manageRoles);
  }
  function navButton(view, label) {
    return `<button data-view="${view}" ${S.view === view ? 'class="active"' : ''}>${label}</button>`;
  }
  function rebuildNav() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const admin = !!(
      S.data?.permissions?.manageUsers ||
      S.data?.permissions?.manageRoles ||
      S.data?.permissions?.manageSettings
    );
    nav.innerHTML = `
      <div class="nav-section"><span>WORKSPACE</span>${navButton('overview', 'Overview')}${navButton('mytasks', 'My Work')}${navButton('projectregister', 'Project Register')}</div>
      <div class="nav-section"><span>RESOURCES</span>${navButton('resourceplanning', 'Resource Planning')}${navButton('team', 'Team')}</div>
      <div class="nav-section"><span>REPORTING</span>${navButton('reports', 'Reports')}<button id="auditNav" data-view="audit" class="${S.view === 'audit' ? 'active' : ''} ${S.data?.permissions?.viewAudit ? '' : 'hidden'}">Audit & History</button></div>
      ${admin ? `<div id="usersNav" class="nav-section"><span>ADMINISTRATION</span>${S.data?.permissions?.manageUsers ? navButton('manageusers', 'Manage Users') : ''}${S.data?.permissions?.manageRoles ? navButton('roles', 'Role Management') : ''}${S.data?.permissions?.manageSettings ? navButton('settingshub', 'Project Configuration') : ''}</div>` : '<div id="usersNav" class="hidden"></div>'}
      ${S.data?.permissions?.importData ? `<div class="nav-section"><span>DATA</span>${navButton('trackerdata', 'Tracker Data')}</div>` : ''}`;
    nav
      .querySelectorAll('button[data-view]')
      .forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  }
  function typeLabel(p) {
    return p.type === 'internal_eer' ? 'Internal EER' : 'Commercial RFQ';
  }
  function registerProjects() {
    return S.data.projects.filter(
      (p) =>
        registerTab === 'all' ||
        (registerTab === 'commercial' && p.type === 'commercial') ||
        (registerTab === 'eer' && p.type === 'internal_eer'),
    );
  }
  function renderProjectRegister() {
    document.getElementById('title').textContent = 'Project Register';
    const cfg = config(),
      ps = registerProjects(),
      cols = cfg.register.columns;
    const tabs = [
      ['all', 'All Projects'],
      ['commercial', 'Commercial RFQ'],
      ['eer', 'Internal EER'],
    ];
    const value = (p, k) =>
      k === 'type'
        ? typeLabel(p)
        : k === 'edd'
          ? fmtDate(p.edd)
          : k === 'startDate'
            ? fmtDate(p.startDate)
            : (p[k] ?? '—');
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Project Register</h3><p class="muted">Single register for all external and internal projects. Project types use their assigned workflow and permissions.</p></div><div class="tabs">${tabs.map(([k, l]) => `<button data-regtab="${k}" class="${registerTab === k ? 'active' : ''}">${l}</button>`).join('')}</div></div><div class="stats compact-stats">${stat('All projects', S.data.projects.length)}${stat('Commercial RFQ', S.data.projects.filter((p) => p.type === 'commercial').length)}${stat('Internal EER', S.data.projects.filter((p) => p.type === 'internal_eer').length)}${stat('Escalated', S.data.projects.filter((p) => p.stage === 'Escalated' || p.status === 'Escalated').length)}</div><div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => `<th>${esc(COLUMN_LABELS[c] || c)}</th>`).join('')}</tr></thead><tbody>${ps.map((p) => `<tr data-project="${p.id}" class="click-row">${cols.map((c) => `<td>${c === 'title' ? `<b>${esc(value(p, c))}</b>` : esc(value(p, c))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}">No projects in this view.</td></tr>`}</tbody></table></div>${ps.length === 0 ? `<div class="empty-state"><h4>No projects in this view</h4><p class="muted">${registerTab === 'all' ? 'Create your first Commercial RFQ or Internal EER project using + New project.' : 'No projects of this type yet. Create a project to populate this register.'}</p>${S.data.permissions.createCommercial || S.data.permissions.createEER ? '<button class="primary" id="registerCreateProject">+ New project</button>' : ''}</div>` : ''}</div>`;
    document
      .getElementById('registerCreateProject')
      ?.addEventListener('click', () => document.getElementById('newProject')?.click());
    document.querySelectorAll('[data-regtab]').forEach(
      (b) =>
        (b.onclick = () => {
          registerTab = b.dataset.regtab;
          renderProjectRegister();
        }),
    );
    bindRows();
  }
  function renderResourcePlanning() {
    document.getElementById('title').textContent = 'Resource Planning';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Resource Planning</h3><p class="muted">Capacity, manpower, leave and team planning in one area.</p></div></div><div class="feature-grid"><div class="feature"><h4>Capacity</h4><p class="muted">Daily booked/free hours and availability.</p><button class="primary" data-go="capacity">Open Capacity</button></div><div class="feature"><h4>Manpower Plan</h4><p class="muted">Planned MH and utilisation across active work.</p><button class="primary" data-go="manpower">Open Manpower Plan</button></div><div class="feature"><h4>Team & Availability</h4><p class="muted">Roster and operational staffing.</p><button class="primary" data-go="team">Open Team</button></div></div></div>`;
    document
      .querySelectorAll('[data-go]')
      .forEach((b) => (b.onclick = () => setView(b.dataset.go)));
  }
  function settingsCard(view, title, desc) {
    return `<div class="feature"><h4>${title}</h4><p class="muted">${desc}</p><button class="ghost" data-go="${view}">Configure</button></div>`;
  }
  function renderSettingsHub() {
    if (!isAdmin()) return setView('overview');
    document.getElementById('title').textContent = 'Project Configuration';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Project Configuration</h3><p class="muted">Configure the project framework without changing the core application code.</p></div></div><div class="feature-grid">${settingsCard('projecttypes', 'Project Types', 'Define Commercial RFQ, Internal EER and future project categories.')}${settingsCard('workflowconfig', 'Workflows', 'Configure lifecycle stages and the objects used within each stage.')}${settingsCard('registerconfig', 'Register Configuration', 'Choose the columns shown in the Project Register.')}${settingsCard('objectconfig', 'Object Configuration', 'Manage workflow objects, sub-objects and profile-level access.')}${settingsCard('resourceconfig', 'Resource Configuration', 'Working hours, capacity assumptions and planning settings.')}${settingsCard('systemsettings', 'System Settings', 'Existing field/system settings, import/export and application configuration.')}</div></div>`;
    document
      .querySelectorAll('[data-go]')
      .forEach((b) => (b.onclick = () => setView(b.dataset.go)));
  }
  function renderProjectTypes() {
    const c = config();
    document.getElementById('title').textContent = 'Project Types';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Project Types</h3><p class="muted">A project type defines what the project is; the assigned workflow defines how it moves through the application.</p></div><button id="addType" class="primary">+ Project Type</button></div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Description</th><th>Workflow</th><th></th></tr></thead><tbody>${c.projectTypes.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${esc(t.description || '')}</td><td>${esc(c.workflows.find((w) => w.id === t.workflowId)?.name || 'Unassigned')}</td><td><button class="ghost edit-type" data-id="${t.id}">Edit</button></td></tr>`).join('')}</tbody></table></div></div>`;
    document.getElementById('addType').onclick = () => openType(null);
    document
      .querySelectorAll('.edit-type')
      .forEach((b) => (b.onclick = () => openType(b.dataset.id)));
  }
  function openType(id) {
    const c = config(),
      t = c.projectTypes.find((x) => x.id === id);
    modalSmall(
      `<h2>${t ? 'Edit' : 'Create'} Project Type</h2><div class="field"><label>Name</label><input id="ptName" value="${esc(t?.name || '')}"></div><div class="field"><label>Description</label><input id="ptDesc" value="${esc(t?.description || '')}"></div><div class="field"><label>Workflow</label><select id="ptWorkflow">${c.workflows.map((w) => `<option value="${w.id}" ${w.id === t?.workflowId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveType" class="primary">Save</button></div>`,
    );
    document.getElementById('saveType').onclick = () => {
      const name = document.getElementById('ptName').value.trim();
      if (!name) return toast('Name is required');
      if (t) {
        t.name = name;
        t.description = document.getElementById('ptDesc').value;
        t.workflowId = document.getElementById('ptWorkflow').value;
      } else
        c.projectTypes.push({
          id: 'type-' + Date.now(),
          name,
          description: document.getElementById('ptDesc').value,
          workflowId: document.getElementById('ptWorkflow').value,
        });
      saveConfig(c);
      closeOverlay();
      renderProjectTypes();
    };
  }
  function renderWorkflowConfig() {
    const c = config();
    document.getElementById('title').textContent = 'Workflows';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Project Workflows</h3><p class="muted">Workflows contain lifecycle stages. Objects can then be attached to stages with independent permissions.</p></div><button id="addWorkflow" class="primary">+ Workflow</button></div><div class="feature-grid">${c.workflows.map((w) => `<div class="feature"><h4>${esc(w.name)}</h4><p class="muted">${esc(w.description || '')}</p><div class="workflow-chain">${w.stages.map((s) => `<span>${esc(s)}</span>`).join('<i>→</i>')}</div><p><b>${w.objects.length}</b> configured objects</p><button class="ghost edit-workflow" data-id="${w.id}">Edit Workflow</button></div>`).join('')}</div></div>`;
    document.getElementById('addWorkflow').onclick = () => openWorkflow(null);
    document
      .querySelectorAll('.edit-workflow')
      .forEach((b) => (b.onclick = () => openWorkflow(b.dataset.id)));
  }
  function openWorkflow(id) {
    const c = config(),
      w = c.workflows.find((x) => x.id === id);
    modalSmall(
      `<h2>${w ? 'Edit' : 'Create'} Workflow</h2><div class="field"><label>Name</label><input id="wfName" value="${esc(w?.name || '')}"></div><div class="field"><label>Description</label><input id="wfDesc" value="${esc(w?.description || '')}"></div><div class="field"><label>Stages</label><textarea id="wfStages" placeholder="RFQ, Awarded, In Progress, Completed">${esc((w?.stages || []).join(', '))}</textarea><small>Enter stages separated by commas.</small></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveWorkflow" class="primary">Save Workflow</button></div>`,
    );
    document.getElementById('saveWorkflow').onclick = () => {
      const name = document.getElementById('wfName').value.trim(),
        stages = document
          .getElementById('wfStages')
          .value.split(',')
          .map((x) => x.trim())
          .filter(Boolean);
      if (!name || !stages.length) return toast('Name and at least one stage are required');
      if (w) {
        w.name = name;
        w.description = document.getElementById('wfDesc').value;
        w.stages = stages;
      } else
        c.workflows.push({
          id: 'wf-' + Date.now(),
          name,
          description: document.getElementById('wfDesc').value,
          stages,
          objects: [],
        });
      saveConfig(c);
      closeOverlay();
      renderWorkflowConfig();
    };
  }
  function renderRegisterConfig() {
    const c = config();
    document.getElementById('title').textContent = 'Register Configuration';
    document.getElementById('root').innerHTML =
      `<div class="panel"><h3>Project Register Columns</h3><p class="muted">Select the fields displayed in the common Project Register.</p><div class="permission-grid">${Object.entries(
        COLUMN_LABELS,
      )
        .map(
          ([k, l]) =>
            `<label class="permission-item"><input type="checkbox" data-col="${k}" ${c.register.columns.includes(k) ? 'checked' : ''}><span><b>${esc(l)}</b></span></label>`,
        )
        .join(
          '',
        )}</div><div class="modal-actions"><button id="saveRegister" class="primary">Save Register Configuration</button></div></div>`;
    document.getElementById('saveRegister').onclick = () => {
      const cols = [...document.querySelectorAll('[data-col]:checked')].map((x) => x.dataset.col);
      if (!cols.length) return toast('Select at least one register column');
      c.register.columns = cols;
      saveConfig(c);
    };
  }
  function allObjects(c) {
    return c.workflows.flatMap((w) =>
      w.objects.map((o) => ({ ...o, workflowId: w.id, workflowName: w.name })),
    );
  }
  function renderObjectConfig() {
    const c = config(),
      objs = allObjects(c);
    document.getElementById('title').textContent = 'Object Configuration';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Workflow Objects & Sub-objects</h3><p class="muted">Objects represent configurable sections such as Planning, Project Information, Members and Sign-off.</p></div><button id="addObject" class="primary">+ Object</button></div><div class="table-wrap"><table class="table"><thead><tr><th>Workflow</th><th>Stage</th><th>Object</th><th>Parent</th><th>Permissions</th><th></th></tr></thead><tbody>${objs.map((o) => `<tr><td>${esc(o.workflowName)}</td><td>${esc(o.stage)}</td><td><b>${esc(o.name)}</b></td><td>${esc(objs.find((x) => x.id === o.parent)?.name || '—')}</td><td>${PROFILES.map((p) => `<span class="pill">${esc(p.replace(' Management', ' Mgmt'))}: ${esc(o.permissions?.[p] || 'hidden')}</span>`).join(' ')}</td><td><button class="ghost edit-object" data-id="${o.id}">Edit</button></td></tr>`).join('')}</tbody></table></div></div>`;
    document.getElementById('addObject').onclick = () => openObject(null);
    document
      .querySelectorAll('.edit-object')
      .forEach((b) => (b.onclick = () => openObject(b.dataset.id)));
  }
  function openObject(id) {
    const c = config(),
      all = allObjects(c),
      existing = all.find((x) => x.id === id);
    const firstWf = c.workflows.find((w) => w.id === (existing?.workflowId || c.workflows[0]?.id));
    if (!firstWf) return toast('Create a workflow first');
    const defaultPermission = (profile, w) =>
      profile === 'System Administrator' || profile === 'Senior Management'
        ? 'edit'
        : w.id === 'wf-commercial'
          ? 'hidden'
          : 'view';
    modalSmall(`<h2>${existing ? 'Edit' : 'Create'} Workflow Object</h2>
      <div class="field"><label>Workflow</label><select id="objWf">${c.workflows.map((w) => `<option value="${esc(w.id)}" ${w.id === firstWf.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Name</label><input id="objName" maxlength="120" value="${esc(existing?.name || '')}" placeholder="e.g. Engineering Planning"></div>
      <div class="field"><label>Stage</label><select id="objStage"></select></div>
      <div class="field"><label>Parent object</label><select id="objParent"></select><small>Only objects in the selected workflow can be parents.</small></div>
      <h3>Profile permissions</h3><div class="permission-grid">${PROFILES.map(
        (p) => `<label class="field"><span>${esc(p)}</span><select data-objperm="${esc(p)}">
      ${['hidden', 'view', 'edit'].map((v) => `<option value="${v}" ${(existing?.permissions?.[p] || defaultPermission(p, firstWf)) === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></label>`,
      ).join('')}</div>
      <div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveObject" class="primary">Save Object</button></div>`);
    const wfSelect = document.getElementById('objWf'),
      stageSelect = document.getElementById('objStage'),
      parentSelect = document.getElementById('objParent');
    const descendants = (workflow, objectId) => {
      const seen = new Set([objectId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const o of workflow.objects || []) {
          if (o.parent && seen.has(o.parent) && !seen.has(o.id)) {
            seen.add(o.id);
            changed = true;
          }
        }
      }
      return seen;
    };
    function refresh() {
      const w = c.workflows.find((x) => x.id === wfSelect.value);
      if (!w) return;
      const previousStage = stageSelect.value,
        previousParent = parentSelect.value;
      stageSelect.innerHTML = (w.stages || [])
        .map((st) => `<option value="${esc(st)}">${esc(st)}</option>`)
        .join('');
      stageSelect.value = [...stageSelect.options].some(
        (o) => o.value === (existing?.stage || previousStage),
      )
        ? existing?.stage || previousStage
        : stageSelect.options[0]?.value || '';
      const blocked = existing
        ? descendants(c.workflows.find((x) => x.id === existing.workflowId) || w, existing.id)
        : new Set();
      const choices = (w.objects || []).filter((o) => !blocked.has(o.id));
      parentSelect.innerHTML =
        '<option value="">None (root object)</option>' +
        choices.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');
      const wanted = existing?.parent || previousParent;
      parentSelect.value = choices.some((o) => o.id === wanted) ? wanted : '';
    }
    wfSelect.onchange = () => {
      refresh();
      const w = c.workflows.find((x) => x.id === wfSelect.value);
      document.querySelectorAll('[data-objperm]').forEach((el) => {
        el.value = defaultPermission(el.dataset.objperm, w);
      });
    };
    refresh();
    document.getElementById('saveObject').onclick = () => {
      const target = c.workflows.find((x) => x.id === wfSelect.value),
        name = document.getElementById('objName').value.trim(),
        parent = parentSelect.value;
      if (!target || !stageSelect.value) return toast('Select a workflow with a stage');
      if (!name) return toast('Object name is required');
      if (
        (target.objects || []).some(
          (o) =>
            o.id !== id &&
            o.name.toLowerCase() === name.toLowerCase() &&
            o.stage === stageSelect.value,
        )
      )
        return toast('An object with this name already exists in this stage');
      if (parent && !target.objects.some((o) => o.id === parent))
        return toast('Parent must belong to the same workflow');
      if (existing && parent && descendants(target, existing.id).has(parent))
        return toast('Circular parent relationships are not allowed');
      if (
        existing &&
        existing.workflowId !== target.id &&
        (c.workflows.find((w) => w.id === existing.workflowId)?.objects || []).some(
          (o) => o.parent === existing.id,
        )
      )
        return toast('Move or remove child objects before changing workflow');
      const permissions = {};
      document
        .querySelectorAll('[data-objperm]')
        .forEach((el) => (permissions[el.dataset.objperm] = el.value));
      const record = {
        id: existing?.id || 'obj-' + Date.now(),
        name,
        stage: stageSelect.value,
        parent,
        permissions,
      };
      if (existing) {
        const old = c.workflows.find((w) => w.id === existing.workflowId);
        old.objects = old.objects.filter((o) => o.id !== existing.id);
      }
      target.objects ||= [];
      target.objects.push(record);
      saveConfig(c);
      closeOverlay();
      renderObjectConfig();
    };
  }
  function renderResourceConfig() {
    const c = config();
    document.getElementById('title').textContent = 'Resource Configuration';
    document.getElementById('root').innerHTML =
      `<div class="panel"><h3>Resource & Capacity Settings</h3><div class="form-grid"><div class="field"><label>Standard hours per day</label><input id="rcHours" type="number" value="${c.resource.standardHoursPerDay}"></div><div class="field"><label>Working days</label><input id="rcDays" value="${esc(c.resource.workingDays.join(', '))}"></div></div><div class="modal-actions"><button id="saveResource" class="primary">Save Resource Configuration</button></div></div>`;
    document.getElementById('saveResource').onclick = () => {
      c.resource.standardHoursPerDay = Number(document.getElementById('rcHours').value || 8);
      c.resource.workingDays = document
        .getElementById('rcDays')
        .value.split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      saveConfig(c);
    };
  }
  function renderSystemSettings() {
    document.getElementById('title').textContent = 'System Settings';
    document.getElementById('root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>System Settings</h3><p class="muted">Open the existing field/system settings or manage source data.</p></div></div><div class="feature-grid"><div class="feature"><h4>Field Settings</h4><p class="muted">Departments, standard hours and existing application settings.</p><button class="primary" data-go="settings">Open Field Settings</button></div><div class="feature"><h4>Tracker Import</h4><p class="muted">Import CSV/XLSX/XLSM tracker data into the demo.</p><button class="primary" id="sysImport">Import Tracker</button></div><div class="feature"><h4>Source Data</h4><p class="muted">Inspect the imported workbook field set and source rows.</p><button class="primary" data-go="trackerdata">Open Tracker Data</button></div></div></div>`;
    document
      .querySelectorAll('[data-go]')
      .forEach((b) => (b.onclick = () => setView(b.dataset.go)));
    document.getElementById('sysImport').onclick = () =>
      document.getElementById('fileInput').click();
    const area = document.createElement('div');
    area.className = 'panel';
    area.style.marginTop = '16px';
    area.innerHTML =
      '<h3>Demo Data Cleanup</h3><p class="muted">Clear existing projects, work packages, tasks, comments, notifications, leave and activity history. User accounts and workflow configuration are preserved.</p><button id="clearDemoRecords" class="danger">Clear Old Demo Records</button>';
    document.getElementById('root').appendChild(area);
    document.getElementById('clearDemoRecords').onclick = async () => {
      if (
        !confirm(
          'Permanently remove ALL project and task records and activity history? User accounts and workflow configuration will remain.',
        )
      )
        return;
      if (!confirm('Confirm again: clear all existing demo records?')) return;
      try {
        await api('/api/demo/clear-records', { method: 'POST', body: '{}' });
        await load();
        toast('Old demo records cleared');
        setView('projectregister');
      } catch (err) {
        toast(err.message);
      }
    };
  }
  const architectureRender = render;
  render = function () {
    if (!S.data) return;
    const routes = {
      projectregister: renderProjectRegister,
      resourceplanning: renderResourcePlanning,
      settingshub: renderSettingsHub,
      projecttypes: renderProjectTypes,
      workflowconfig: renderWorkflowConfig,
      registerconfig: renderRegisterConfig,
      objectconfig: renderObjectConfig,
      resourceconfig: renderResourceConfig,
      systemsettings: renderSystemSettings,
    };
    if (routes[S.view]) {
      routes[S.view]();
      rebuildNav();
      return;
    }
    architectureRender();
    rebuildNav();
  };
  const architectureLoad = load;
  load = async function () {
    await architectureLoad();
    if (S.data?.permissions?.manageSettings) {
      try {
        const remote = await api('/api/workflow-config');
        if (remote.config) localStorage.setItem(CFG_KEY, JSON.stringify(remote.config));
        else
          await api('/api/workflow-config', {
            method: 'PUT',
            body: JSON.stringify({ config: config() }),
          });
      } catch (err) {
        console.warn('Workflow configuration sync failed', err);
      }
    }
    rebuildNav();
  };
})();
