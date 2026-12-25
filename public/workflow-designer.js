// Visual workflow designer extension for ETS IPM demo.
(() => {
  const KEY = 'ets_ipm_architecture_v1';
  const TYPES = [
    ['stage', 'Stage'],
    ['object', 'Object'],
    ['taskgroup', 'Task Group'],
    ['approval', 'Approval'],
    ['signoff', 'Sign-off'],
    ['decision', 'Decision'],
    ['milestone', 'Milestone'],
    ['notification', 'Notification'],
  ];
  const PROFILES = ['System Administrator', 'Senior Management', 'LTSE', 'TSE/JTSE'];
  const fallback = {
    projectTypes: [
      { id: 'commercial', name: 'Commercial RFQ', workflowId: 'wf-commercial' },
      { id: 'internal_eer', name: 'Internal EER', workflowId: 'wf-eer' },
    ],
    workflows: [
      {
        id: 'wf-commercial',
        name: 'Commercial RFQ Workflow',
        description: 'RFQ through award, delivery and closure',
        stages: ['RFQ', 'Awarded', 'In Progress', 'Escalated', 'Completed'],
        objects: [],
      },
      {
        id: 'wf-eer',
        name: 'Internal EER Workflow',
        description: 'Internal request, planning, execution, sign-off and closure',
        stages: ['Raised', 'Review', 'Planning', 'In Progress', 'Sign-off', 'Completed'],
        objects: [],
      },
    ],
    register: {
      columns: ['wbs', 'type', 'client', 'title', 'owner', 'priority', 'stage', 'status', 'edd'],
    },
    resource: { standardHoursPerDay: 8, workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  };
  let activeWorkflow = null,
    selectedNode = null;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const c = JSON.parse(raw);
        if (c?.workflows?.length) return c;
      }
    } catch {}
    const c = clone(fallback);
    localStorage.setItem(KEY, JSON.stringify(c));
    return c;
  }
  const write = (c) => {
    const w = c.workflows.find((x) => x.id === activeWorkflow);
    if (w) {
      const objectNodes = w.nodes.filter((n) => n.type === 'object');
      const ids = new Set(objectNodes.map((n) => n.id));
      const legacy = (w.objects || []).filter((o) => !ids.has(o.id));
      w.objects = [
        ...legacy,
        ...objectNodes.map((n) => ({
          id: n.id,
          name: n.name,
          stage:
            w.nodes.find((x) => x.id === n.parent && x.type === 'stage')?.name ||
            n.stage ||
            w.stages[0],
          parent: ids.has(n.parent) ? n.parent : '',
          permissions: n.permissions || {},
        })),
      ];
    }
    localStorage.setItem(KEY, JSON.stringify(c));
    api('/api/workflow-config', { method: 'PUT', body: JSON.stringify({ config: c }) })
      .then(() => toast('Workflow saved'))
      .catch((err) => toast('Save failed: ' + err.message));
  };
  const e = (s) => esc(s ?? '');
  function ensure(w) {
    if (!w) throw new Error('Workflow not found');
    w.nodes = w.nodes || [];
    if (!w.nodes.length) {
      let y = 70;
      for (const s of w.stages || []) {
        w.nodes.push({
          id: 'node-' + Math.random().toString(36).slice(2),
          type: 'stage',
          name: s,
          parent: '',
          x: 300,
          y,
          completion: 'manual',
          permissions: {
            'System Administrator': 'edit',
            'Senior Management': 'edit',
            LTSE: 'view',
            'TSE/JTSE': 'view',
          },
        });
        y += 125;
      }
    }
    return w;
  }
  function importObjects(w) {
    const known = new Set(w.nodes.map((n) => n.id));
    for (const o of w.objects || []) {
      if (known.has(o.id)) continue;
      const stage = w.nodes.find((n) => n.type === 'stage' && n.name === o.stage);
      const parent = known.has(o.parent) ? o.parent : stage?.id || '';
      w.nodes.push({
        id: o.id,
        type: 'object',
        name: o.name,
        parent,
        stage: o.stage,
        x: 550,
        y: 80 + w.nodes.length * 105,
        completion: 'manual',
        permissions: o.permissions || {},
      });
      known.add(o.id);
    }
  }
  function workflow(id) {
    const c = read(),
      w = ensure(c.workflows.find((x) => x.id === id));
    importObjects(w);
    writeSilent(c);
    return { c, w };
  }
  function writeSilent(c) {
    localStorage.setItem(KEY, JSON.stringify(c));
  }
  function children(w, id) {
    return w.nodes.filter((n) => n.parent === id);
  }
  function icon(t) {
    return (
      {
        stage: '◆',
        object: '▣',
        taskgroup: '☷',
        approval: '✓',
        signoff: '✎',
        decision: '◇',
        milestone: '●',
        notification: '◉',
      }[t] || '□'
    );
  }
  function nodeCard(n) {
    const child = n.parent ? '<span class="node-child">Child</span>' : '';
    return `<article class="flow-node type-${n.type} ${selectedNode === n.id ? 'selected' : ''}" data-node="${n.id}" style="left:${n.x || 300}px;top:${n.y || 60}px"><div class="node-kind">${icon(n.type)} ${e(n.type)} ${child}</div><b>${e(n.name)}</b><small>${e(n.completion || 'manual')} completion</small><button class="node-plus" data-child="${n.id}" title="Add child object">+</button></article>`;
  }
  function lines(w) {
    return `<svg class="flow-lines">${w.nodes
      .filter((n) => n.parent)
      .map((n) => {
        const p = w.nodes.find((x) => x.id === n.parent);
        if (!p) return '';
        const x1 = (p.x || 300) + 85,
          y1 = (p.y || 60) + 72,
          x2 = (n.x || 300) + 85,
          y2 = n.y || 60;
        return `<path d="M ${x1} ${y1} C ${x1} ${y1 + 35}, ${x2} ${y2 - 35}, ${x2} ${y2}"/>`;
      })
      .join('')}</svg>`;
  }
  function properties(w) {
    const n = w.nodes.find((x) => x.id === selectedNode);
    if (!n)
      return `<h4>Properties</h4><p class="muted">Select a workflow node to configure its name, hierarchy, permissions and completion rule.</p>`;
    const parents = w.nodes.filter((x) => x.id !== n.id);
    return `<h4>Properties</h4><div class="field"><label>Name</label><input id="nodeName" value="${e(n.name)}"></div><div class="field"><label>Component type</label><select id="nodeType">${TYPES.map(([t, l]) => `<option value="${t}" ${n.type === t ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div class="field"><label>Parent / child of</label><select id="nodeParent"><option value="">Root level</option>${parents.map((p) => `<option value="${p.id}" ${n.parent === p.id ? 'selected' : ''}>${e(p.name)}</option>`).join('')}</select></div><div class="field"><label>Completion rule</label><select id="nodeCompletion"><option value="manual" ${n.completion === 'manual' ? 'selected' : ''}>Manual completion</option><option value="fields" ${n.completion === 'fields' ? 'selected' : ''}>Mandatory fields completed</option><option value="children" ${n.completion === 'children' ? 'selected' : ''}>All child objects completed</option><option value="tasks" ${n.completion === 'tasks' ? 'selected' : ''}>All tasks completed</option><option value="approval" ${n.completion === 'approval' ? 'selected' : ''}>Approval received</option><option value="signoff" ${n.completion === 'signoff' ? 'selected' : ''}>Sign-off received</option></select></div><h5>Profile permissions</h5>${PROFILES.map((p) => `<div class="perm-row"><span>${e(p)}</span><select data-node-perm="${e(p)}"><option value="hidden" ${n.permissions?.[p] === 'hidden' ? 'selected' : ''}>Hidden</option><option value="view" ${n.permissions?.[p] === 'view' ? 'selected' : ''}>View</option><option value="edit" ${n.permissions?.[p] === 'edit' ? 'selected' : ''}>Edit</option><option value="complete" ${n.permissions?.[p] === 'complete' ? 'selected' : ''}>Complete</option><option value="approve" ${n.permissions?.[p] === 'approve' ? 'selected' : ''}>Approve</option></select></div>`).join('')}<div class="property-actions tile-actions"><button class="primary" id="applyNode">Apply</button><button class="danger" id="deleteNode">Delete</button></div><button class="ghost full" id="addChild">+ Add Child Object</button>`;
  }
  function renderDesigner(id) {
    try {
      activeWorkflow = id;
      const { c, w } = workflow(id);
      selectedNode =
        selectedNode && w.nodes.some((n) => n.id === selectedNode)
          ? selectedNode
          : w.nodes[0]?.id || null;
      document.getElementById('title').textContent = 'Workflow Designer';
      document.getElementById('root').innerHTML =
        `<div class="designer-shell"><div class="designer-top"><div><button class="ghost" id="backWorkflows">← Workflows</button><h3>${e(w.name)}</h3><p class="muted">Build stages, objects and child objects visually. Select a node to configure it.</p></div><div class="tile-actions"><span class="draft-chip">Draft</span><button class="primary" id="saveDesigner">Save</button></div></div><div class="designer-grid"><aside class="component-palette"><b>COMPONENTS</b><small>Click to add to the workspace</small>${TYPES.map(([t, l]) => `<button data-add-node="${t}"><span>${icon(t)}</span>${l}</button>`).join('')}</aside><section class="workflow-canvas" id="workflowCanvas"><div class="canvas-hint">Select a node, then add a component to create it as a child. With nothing selected it becomes a root node.</div>${lines(w)}${w.nodes.map(nodeCard).join('')}</section><aside class="properties-panel" id="nodeProperties">${properties(w)}</aside></div></div>`;
      bind(c, w);
    } catch (err) {
      console.error(err);
      toast(err.message || 'Unable to open workflow designer');
    }
  }
  function addNode(c, w, type, parent = '') {
    const siblings = w.nodes.filter((n) => n.parent === parent),
      p = parent ? w.nodes.find((n) => n.id === parent) : null;
    const n = {
      id: 'node-' + Date.now() + Math.random().toString(36).slice(2, 5),
      type,
      name: TYPES.find((x) => x[0] === type)?.[1] || 'Object',
      parent,
      x: p ? (p.x || 300) + 220 : 300,
      y: p
        ? (p.y || 60) + siblings.length * 105
        : 60 + w.nodes.filter((n) => !n.parent).length * 125,
      completion: type === 'signoff' ? 'signoff' : type === 'approval' ? 'approval' : 'manual',
      permissions: {
        'System Administrator': 'edit',
        'Senior Management': 'edit',
        LTSE: 'view',
        'TSE/JTSE': 'view',
      },
    };
    w.nodes.push(n);
    selectedNode = n.id;
    write(c);
    renderDesigner(w.id);
  }
  function bind(c, w) {
    document.getElementById('backWorkflows').onclick = () => setView('workflowconfig');
    document.getElementById('saveDesigner').onclick = () => write(c);
    document.querySelectorAll('[data-node]').forEach(
      (el) =>
        (el.onclick = (ev) => {
          if (ev.target.closest('.node-plus')) return;
          selectedNode = el.dataset.node;
          renderDesigner(w.id);
        }),
    );
    document
      .querySelectorAll('[data-add-node]')
      .forEach((b) => (b.onclick = () => addNode(c, w, b.dataset.addNode, selectedNode || '')));
    document.querySelectorAll('[data-child]').forEach(
      (b) =>
        (b.onclick = (ev) => {
          ev.stopPropagation();
          addNode(c, w, 'object', b.dataset.child);
        }),
    );
    document
      .getElementById('addChild')
      ?.addEventListener('click', () => addNode(c, w, 'object', selectedNode));
    document.getElementById('applyNode')?.addEventListener('click', () => {
      const n = w.nodes.find((x) => x.id === selectedNode);
      n.name = document.getElementById('nodeName').value.trim() || n.name;
      n.type = document.getElementById('nodeType').value;
      const nextParent = document.getElementById('nodeParent').value;
      let ancestor = nextParent;
      const visited = new Set([n.id]);
      while (ancestor) {
        if (visited.has(ancestor)) return toast('Circular hierarchy is not allowed');
        visited.add(ancestor);
        ancestor = w.nodes.find((x) => x.id === ancestor)?.parent || '';
      }
      n.parent = nextParent;
      n.completion = document.getElementById('nodeCompletion').value;
      n.permissions = n.permissions || {};
      document
        .querySelectorAll('[data-node-perm]')
        .forEach((s) => (n.permissions[s.dataset.nodePerm] = s.value));
      write(c);
      renderDesigner(w.id);
    });
    document.getElementById('deleteNode')?.addEventListener('click', () => {
      if (children(w, selectedNode).length) return toast('Delete or re-parent child objects first');
      w.nodes = w.nodes.filter((x) => x.id !== selectedNode);
      w.objects = (w.objects || []).filter((x) => x.id !== selectedNode);
      selectedNode = null;
      write(c);
      renderDesigner(w.id);
    });
  }
  window.openWorkflowDesigner = (id) => {
    S.view = 'workflowdesigner';
    renderDesigner(id);
  };
  document.addEventListener(
    'click',
    (ev) => {
      const b = ev.target.closest('[data-designer]');
      if (!b) return;
      ev.preventDefault();
      ev.stopPropagation();
      window.openWorkflowDesigner(b.dataset.designer);
    },
    true,
  );
})();
