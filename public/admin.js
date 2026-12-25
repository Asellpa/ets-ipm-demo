// Administration extension: real accounts and reusable permission profiles.
const ADMIN_PERMISSION_LABELS = {
  viewCommercial: 'View Commercial Projects',
  createCommercial: 'Create Commercial Projects',
  viewCommercialFields: 'View Commercial / Pricing Fields',
  viewRFQEngineering: 'View RFQ Engineering / MH Fields',
  createEER: 'Create Internal EER',
  editProjects: 'Edit Projects',
  deleteProjects: 'Delete Projects',
  createTasks: 'Create Tasks / Work Packages',
  assignTasks: 'Assign Tasks & Estimates',
  updateActualMH: 'Update Actual MH',
  raiseEscalations: 'Raise Escalations / Bottlenecks',
  viewCapacity: 'View Capacity',
  manageLeave: 'Manage Leave / Availability',
  viewReports: 'View Management Reports',
  exportData: 'Export Data',
  importData: 'Import Data',
  viewAudit: 'View Audit Trail',
  manageTeam: 'Manage Team Roster',
  manageSettings: 'Manage System Settings',
  manageUsers: 'Manage Users',
  manageRoles: 'Manage Roles',
};
const originalLoad = load;
load = async function () {
  await originalLoad();
  $('#profileName').textContent = S.data.profile || '';
  $('#usersNav').classList.toggle(
    'hidden',
    !(S.data.permissions.manageUsers || S.data.permissions.manageRoles),
  );
  $('#auditNav').classList.toggle('hidden', !S.data.permissions.viewAudit);
  $('#import').classList.toggle('hidden', !S.data.permissions.importData);
  $('#export').classList.toggle('hidden', !S.data.permissions.exportData);
  $('#newProject').classList.toggle(
    'hidden',
    !(S.data.permissions.createCommercial || S.data.permissions.createEER),
  );
};
canSeeAudit = function () {
  return !!S.data?.permissions?.viewAudit;
};
const originalRender = render;
render = function () {
  if (S.view === 'manageusers') {
    renderManageUsers();
    return;
  }
  if (S.view === 'roles') {
    renderRoleManagement();
    return;
  }
  originalRender();
};
let userRegisterTab = 'active';
async function renderManageUsers() {
  if (!S.data.permissions.manageUsers) {
    setView('overview');
    return;
  }
  $('#title').textContent = 'Manage Users';
  try {
    const d = await api('/api/admin/users');
    const pmap = Object.fromEntries(d.profiles.map((p) => [p.id, p.name]));
    const activeUsers = d.users.filter((u) => u.active),
      offboardedUsers = d.users.filter((u) => !u.active);
    const shown = userRegisterTab === 'offboarded' ? offboardedUsers : activeUsers;
    $('#root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>User Accounts</h3><p class="muted">Create accounts, assign profiles, reset passwords, activate/deactivate and offboard users. Historical records are preserved.</p></div><button id="createAccount" class="primary">+ Create User</button></div><div class="tabs" style="margin:0 0 18px;display:flex;gap:8px"><button type="button" data-user-tab="active" class="${userRegisterTab === 'active' ? 'active' : ''}">Active Users (${activeUsers.length})</button><button type="button" data-user-tab="offboarded" class="${userRegisterTab === 'offboarded' ? 'active' : ''}">Offboarded / Inactive (${offboardedUsers.length})</button></div><div class="table-wrap"><table class="table"><thead><tr><th>User</th><th>Username / ID</th><th>Position</th><th>Profile</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead><tbody>${shown.map((u) => `<tr><td><b>${esc(u.name)}</b><br><small>${esc(u.email || '')}</small></td><td>${esc(u.username)}<br><small>${esc(u.userId)}</small></td><td>${esc(u.position || '—')}</td><td>${esc(pmap[u.profileId] || 'Unassigned')}</td><td><span class="pill ${u.active ? 'good' : 'alert'}">${u.active ? 'Active' : 'Inactive'}</span>${u.offboardedAt ? '<br><small>Offboarded ' + fmtDate(u.offboardedAt) + '</small>' : ''}</td><td>${fmtDate(u.lastLoginAt)}</td><td><button class="ghost acct-edit" data-id="${u.id}">Edit</button> <button class="ghost acct-pass" data-id="${u.id}">Reset Password</button> ${u.active ? `<button class="danger acct-off" data-id="${u.id}">Offboard</button>` : `<button class="ghost acct-active" data-id="${u.id}">Activate</button>`}</td></tr>`).join('')}</tbody></table></div>${shown.length ? '' : `<div class="empty-state"><h4>${userRegisterTab === 'active' ? 'No active users' : 'No offboarded users'}</h4><p class="muted">${userRegisterTab === 'active' ? 'Create or reactivate a user to populate this register.' : 'Offboarded and inactive accounts will appear here and can be reactivated.'}</p></div>`}</div>`;
    document.querySelectorAll('[data-user-tab]').forEach(
      (b) =>
        (b.onclick = () => {
          userRegisterTab = b.dataset.userTab;
          renderManageUsers();
        }),
    );
    $('#createAccount').onclick = () => openAccount(null, d);
    $$('.acct-edit').forEach(
      (b) =>
        (b.onclick = () =>
          openAccount(
            d.users.find((u) => u.id === b.dataset.id),
            d,
          )),
    );
    $$('.acct-pass').forEach(
      (b) => (b.onclick = () => openPassword(d.users.find((u) => u.id === b.dataset.id))),
    );
    $$('.acct-off').forEach(
      (b) => (b.onclick = () => openOffboard(d.users.find((u) => u.id === b.dataset.id))),
    );
    $$('.acct-active').forEach(
      (b) =>
        (b.onclick = async () => {
          await api(`/api/admin/users/${b.dataset.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ active: true }),
          });
          toast('User activated');
          renderManageUsers();
        }),
    );
  } catch (e) {
    toast(e.message);
  }
}
function openAccount(u, d) {
  modalSmall(
    `<h2>${u ? 'Edit User' : 'Create User'}</h2><div class="form-grid"><div class="field"><label>Full name</label><input id="auName" value="${esc(u?.name || '')}"></div><div class="field"><label>Email</label><input id="auEmail" type="email" value="${esc(u?.email || '')}"></div><div class="field"><label>Username</label><input id="auUsername" value="${esc(u?.username || '')}"></div><div class="field"><label>User ID</label><input id="auId" value="${esc(u?.userId || '')}"></div><div class="field"><label>Position / Job Title</label><input id="auPosition" value="${esc(u?.position || '')}"></div><div class="field"><label>Assigned Profile</label><select id="auProfile">${d.profiles.map((p) => `<option value="${p.id}" ${u?.profileId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div><div class="field"><label>Daily Capacity (hours)</label><input id="auCapacity" type="number" value="${esc(u?.capacity || 8)}"></div><div class="field"><label>Status</label><select id="auActive"><option value="true" ${u?.active !== false ? 'selected' : ''}>Active</option><option value="false" ${u?.active === false ? 'selected' : ''}>Inactive</option></select></div>${u ? '' : `<div class="field"><label>Initial Password</label><input id="auPassword" type="password" minlength="6"><small>Minimum 6 characters. Password is stored as a secure hash.</small></div>`}</div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveAccount" class="primary">${u ? 'Save User' : 'Create User'}</button></div>`,
  );
  $('#saveAccount').onclick = async () => {
    try {
      const payload = {
        name: $('#auName').value,
        email: $('#auEmail').value,
        username: $('#auUsername').value,
        userId: $('#auId').value,
        position: $('#auPosition').value,
        profileId: $('#auProfile').value,
        capacity: Number($('#auCapacity').value || 8),
        active: $('#auActive').value === 'true',
      };
      if (!u) payload.password = $('#auPassword').value;
      await api(u ? `/api/admin/users/${u.id}` : '/api/admin/users', {
        method: u ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      closeOverlay();
      toast(u ? 'User updated' : 'User created');
      renderManageUsers();
    } catch (e) {
      toast(e.message);
    }
  };
}
function openPassword(u) {
  modalSmall(
    `<h2>Reset Password</h2><p>Set a new password for <b>${esc(u.name)}</b>. Existing login sessions for this user will be revoked.</p><div class="field"><label>New password</label><input id="newPassword" type="password" minlength="6"></div><div class="field"><label>Confirm password</label><input id="confirmPassword" type="password" minlength="6"></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="resetPassword" class="primary">Reset Password</button></div>`,
  );
  $('#resetPassword').onclick = async () => {
    const a = $('#newPassword').value,
      b = $('#confirmPassword').value;
    if (a !== b) return toast('Passwords do not match');
    try {
      await api(`/api/admin/users/${u.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ password: a }),
      });
      closeOverlay();
      toast('Password reset');
    } catch (e) {
      toast(e.message);
    }
  };
}
function openOffboard(u) {
  modalSmall(
    `<h2>Offboard User</h2><p><b>${esc(u.name)}</b> will be made inactive immediately and all current login sessions will be revoked. Their historical project, task and audit records will remain.</p><div class="field"><label>Offboarding reason</label><textarea id="offReason" placeholder="Resigned, transferred, contract ended…"></textarea></div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="confirmOff" class="danger">Offboard User</button></div>`,
  );
  $('#confirmOff').onclick = async () => {
    try {
      await api(`/api/admin/users/${u.id}/offboard`, {
        method: 'POST',
        body: JSON.stringify({ reason: $('#offReason').value }),
      });
      closeOverlay();
      toast('User offboarded');
      renderManageUsers();
    } catch (e) {
      toast(e.message);
    }
  };
}
async function renderRoleManagement() {
  if (!S.data.permissions.manageRoles) {
    setView('overview');
    return;
  }
  $('#title').textContent = 'Role Management';
  try {
    const d = await api('/api/admin/profiles');
    $('#root').innerHTML =
      `<div class="panel"><div class="panel-head"><div><h3>Permission Profiles</h3><p class="muted">Profiles are reusable permission sets. Assign a profile to a user under Manage Users.</p></div><button id="newProfile" class="primary">+ Create Profile</button></div><div class="feature-grid">${d.profiles.map((p) => `<div class="feature"><h4>${esc(p.name)}</h4><p class="muted">${esc(p.description || 'No description')}</p><p><b>${Object.values(p.permissions || {}).filter(Boolean).length}</b> permissions enabled</p><button class="ghost profile-edit" data-id="${p.id}">Manage Permissions</button>${p.id.startsWith('prof-') && !['prof-admin', 'prof-senior', 'prof-ltse', 'prof-tse'].includes(p.id) ? ` <button class="danger profile-del" data-id="${p.id}">Delete</button>` : ''}</div>`).join('')}</div></div>`;
    $('#newProfile').onclick = () => openProfile(null, d);
    $$('.profile-edit').forEach(
      (b) =>
        (b.onclick = () =>
          openProfile(
            d.profiles.find((p) => p.id === b.dataset.id),
            d,
          )),
    );
    $$('.profile-del').forEach(
      (b) =>
        (b.onclick = async () => {
          if (!confirm('Delete this profile?')) return;
          try {
            await api(`/api/admin/profiles/${b.dataset.id}`, { method: 'DELETE' });
            toast('Profile deleted');
            renderRoleManagement();
          } catch (e) {
            toast(e.message);
          }
        }),
    );
  } catch (e) {
    toast(e.message);
  }
}
function openProfile(p, d) {
  modalSmall(
    `<h2>${p ? 'Manage Role Profile' : 'Create Role Profile'}</h2><div class="field"><label>Profile Name</label><input id="rpName" value="${esc(p?.name || '')}"></div><div class="field"><label>Description</label><input id="rpDesc" value="${esc(p?.description || '')}"></div><h3>Application Permissions</h3><div class="permission-grid">${d.permissions.map((k) => `<label class="permission-item"><input type="checkbox" data-perm="${k}" ${p?.permissions?.[k] ? 'checked' : ''}><span><b>${esc(ADMIN_PERMISSION_LABELS[k] || k)}</b><small>${permissionHelp(k)}</small></span></label>`).join('')}</div><div class="modal-actions"><button class="ghost cancel">Cancel</button><button id="saveProfile" class="primary">Save Profile</button></div>`,
  );
  $('#saveProfile').onclick = async () => {
    const permissions = {};
    $$('[data-perm]').forEach((x) => (permissions[x.dataset.perm] = x.checked));
    try {
      await api(p ? `/api/admin/profiles/${p.id}` : '/api/admin/profiles', {
        method: p ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: $('#rpName').value,
          description: $('#rpDesc').value,
          permissions,
        }),
      });
      closeOverlay();
      toast('Role profile saved');
      await load();
      setView('roles');
    } catch (e) {
      toast(e.message);
    }
  };
}
function permissionHelp(k) {
  return (
    {
      viewCommercial: 'See Commercial project cards and RFQs.',
      createCommercial: 'Create new Commercial projects.',
      viewCommercialFields:
        'Access restricted pricing, ROM, negotiation, offer and agreement data.',
      viewRFQEngineering:
        'Access task breakdown and MH/engineering fields on Commercial RFQs before handover. This is deliberately separate from pricing access.',
      createEER: 'Create Internal EER project cards.',
      editProjects: 'Change project details and lifecycle.',
      deleteProjects: 'Delete projects and child records.',
      createTasks: 'Create and delete work packages/tasks.',
      assignTasks: 'Assign users and maintain estimates/dates.',
      updateActualMH: 'Enter actual man-hours.',
      raiseEscalations: 'Set escalation/bottleneck flags and reasons.',
      viewCapacity: 'Access capacity/manpower information.',
      manageLeave: 'Add leave, OOO and training.',
      viewReports: 'Access management reporting.',
      exportData: 'Download tracker exports.',
      importData: 'Import tracker data.',
      viewAudit: 'Read audit/history records.',
      manageTeam: 'Maintain operational team roster.',
      manageSettings: 'Change application/field settings.',
      manageUsers: 'Create, activate, reset and offboard accounts.',
      manageRoles: 'Create and edit permission profiles.',
    }[k] || ''
  );
}
// Existing UI compatibility now derives from the authenticated profile rather than a browser role selector.
const mapCompatibility = () => {
  if (!S.data) return;
  const p = S.data.permissions;
  p.management = !!(p.viewReports || p.viewCommercialFields);
  p.canAssign = !!p.assignTasks;
  p.canCreateCommercial = !!p.createCommercial;
  p.canCreateEER = !!p.createEER;
  p.canSeeRFQEngineering = !!p.viewRFQEngineering;
  p.canAudit = !!p.viewAudit;
  p.canManageTeam = !!p.manageTeam;
  p.canConfigure = !!p.manageSettings;
};
const adminLoad = load;
load = async function () {
  await adminLoad();
  mapCompatibility();
  $('#profileName').textContent = S.data.profile || '';
  render();
};
// Rebind nav after this script adds admin behavior.
$$('#nav button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
