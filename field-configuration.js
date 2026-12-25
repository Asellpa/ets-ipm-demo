const crypto = require('node:crypto'),
  F = require('./workflow-fields'),
  Finance = require('./financial-access');
/**
 * Fingerprint the policy snapshot so a stale matrix cannot overwrite a newer administration change.
 */
const version = (db) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify({ workflows: db.workflowConfig.workflows, profiles: db.profiles }))
    .digest('hex');
const lock = (nodes, node, field) =>
  Finance.financialNode(nodes, node) ||
  Finance.financialName(field.label) ||
  Finance.financialName(field.section) ||
  [
    'rom',
    'poStatus',
    'negotiationNotes',
    'offerDetails',
    'agreementDetails',
    'mhRate',
    'internalQuote',
    'purchaseRequest',
    'internalQuoteStatus',
    'internalPoStatus',
    'externalQuoteValue',
  ].includes(field.projectField);
function catalog(db, WF) {
  return {
    version: version(db),
    profiles: db.profiles.map((p) => ({
      id: p.id,
      name: p.name,
      financialAccess: !!p.permissions.viewCommercialFields,
    })),
    workflows: db.workflowConfig.workflows.map((w) => {
      const nodes = WF.nodesFor(w);
      function label(node) {
        const parts = [node.name],
          seen = new Set([node.id]);
        let parent = nodes.find((n) => n.id === node.parent);
        while (parent && !seen.has(parent.id)) {
          parts.unshift(parent.name);
          seen.add(parent.id);
          parent = nodes.find((n) => n.id === parent.parent);
        }
        return parts.join(' / ');
      }
      return {
        id: w.id,
        name: w.archived ? w.name + ' (archived)' : w.name,
        nodes: nodes.map((n) => ({
          id: n.id,
          name: n.name,
          path: label(n),
          parent: n.parent,
          permissions: n.permissions || {},
          fields: F.fieldsFor(n).map((f) => ({
            id: f.id,
            label: f.label,
            section: f.section || '',
            dataGroup: f.dataGroup || 'general',
            permissions: f.permissions || {},
            financialLocked: lock(nodes, n, f),
            publicMapping: !!f.projectField && !F.isPricingField(f.projectField),
            projectField: f.projectField,
          })),
        })),
      };
    }),
  };
}
/**
 * Apply validated field/object policy edits; updating matching existing instances is explicit and preserves their work.
 */
async function handle({
  req,
  res,
  url,
  db,
  user,
  ps,
  WF,
  body,
  send,
  audit,
  write,
  normalizeWorkflowPermissions,
}) {
  if (url.pathname !== '/api/field-config') return false;
  if (!ps.manageSettings) {
    send(res, 403, { error: 'Manage Settings permission required' });
    return true;
  }
  if (req.method === 'GET') {
    send(res, 200, catalog(db, WF));
    return true;
  }
  if (req.method !== 'PUT') {
    send(res, 405, { error: 'Use GET or PUT' });
    return true;
  }
  const b = await body(req);
  if (b.expectedVersion !== version(db)) {
    send(res, 409, { error: 'Project settings changed. Reload permissions before saving.' });
    return true;
  }
  const current = db.workflowConfig.workflows.find((w) => w.id === b.workflowId);
  if (!current) {
    send(res, 404, { error: 'Workflow not found' });
    return true;
  }
  if (
    !Array.isArray(b.changes) ||
    !b.changes.length ||
    b.changes.length > 8200 ||
    typeof b.applyExisting !== 'boolean'
  ) {
    send(res, 422, {
      error: 'Provide valid permission changes and an explicit existing-project choice',
    });
    return true;
  }
  const config = structuredClone(db.workflowConfig),
    workflow = config.workflows.find((w) => w.id === b.workflowId);
  workflow.nodes = WF.nodesFor(workflow);
  workflow.objects = [];
  const seen = new Set(),
    deltas = new Map();
  for (const change of b.changes) {
    const node = workflow.nodes.find((n) => n.id === change.nodeId),
      key = JSON.stringify([change.nodeId, change.fieldId ?? null]);
    if (!node || seen.has(key)) {
      send(res, 422, { error: 'Unknown or duplicate object / field' });
      return true;
    }
    seen.add(key);
    let target = node;
    if (change.fieldId !== undefined) {
      node.fields = F.fieldsFor(node);
      target = node.fields.find((f) => f.id === change.fieldId);
      if (!target) {
        send(res, 422, { error: 'Field no longer exists' });
        return true;
      }
      if (change.dataGroup !== undefined) {
        if (
          !['general', 'commercial'].includes(change.dataGroup) ||
          (change.dataGroup === 'general' && lock(workflow.nodes, node, target))
        ) {
          send(res, 422, { error: 'Financial fields cannot have commercial protection removed' });
          return true;
        }
        target.dataGroup = change.dataGroup;
      }
    }
    if (
      !change.permissions ||
      typeof change.permissions !== 'object' ||
      Array.isArray(change.permissions) ||
      Object.keys(change).some(
        (k) => !['nodeId', 'fieldId', 'permissions', 'dataGroup'].includes(k),
      )
    ) {
      send(res, 422, {
        error: 'Only object/field role access and field protection can be changed here',
      });
      return true;
    }
    const maximum = change.fieldId === undefined ? 'approve' : 'edit';
    if (change.permissions['prof-admin'] && change.permissions['prof-admin'] !== maximum) {
      send(res, 422, { error: 'System Administrator access is protected' });
      return true;
    }
    const originalNode = WF.nodesFor(current).find((n) => n.id === change.nodeId),
      originalTarget =
        change.fieldId === undefined
          ? originalNode
          : F.fieldsFor(originalNode).find((f) => f.id === change.fieldId);
    const roles = [
      ...new Set([
        ...Object.keys(originalTarget.permissions || {}),
        ...Object.keys(change.permissions),
      ]),
    ].filter((role) => originalTarget.permissions?.[role] !== change.permissions[role]);
    deltas.set(key, {
      roles,
      classification:
        change.fieldId !== undefined &&
        change.dataGroup !== undefined &&
        (originalTarget.dataGroup || 'general') !== change.dataGroup,
    });
    target.permissions = change.permissions;
  }
  let validated;
  try {
    validated = normalizeWorkflowPermissions(config, db.profiles);
  } catch (e) {
    send(res, 422, { error: e.message });
    return true;
  }
  const err = WF.validate(validated.workflows.find((w) => w.id === b.workflowId));
  if (err) {
    send(res, 422, { error: err });
    return true;
  }
  // Scope existing-record updates to explicitly requested policy targets; never replace structure or values.
  let affectedProjects = 0,
    updatedTargets = 0,
    skippedTargets = 0;
  const next = validated.workflows.find((w) => w.id === b.workflowId);
  if (b.applyExisting)
    for (const instance of Object.values(db.projectWorkflows || {})) {
      if (instance.workflowId !== b.workflowId) continue;
      let changed = false;
      for (const change of b.changes) {
        const sourceNode = next.nodes.find((n) => n.id === change.nodeId),
          node = instance.nodes.find((n) => n.id === change.nodeId);
        if (!node) {
          skippedTargets++;
          continue;
        }
        let source = sourceNode,
          target = node;
        if (change.fieldId !== undefined) {
          source = sourceNode.fields.find((f) => f.id === change.fieldId);
          const existing = F.fieldsFor(node);
          target = existing.find((f) => f.id === change.fieldId);
          if (!target) {
            skippedTargets++;
            continue;
          }
          if (node.fields === undefined) node.fields = existing;
        }
        const delta = deltas.get(JSON.stringify([change.nodeId, change.fieldId ?? null]));
        target.permissions ||= {};
        for (const role of delta.roles) {
          if (source.permissions[role] === undefined) delete target.permissions[role];
          else target.permissions[role] = source.permissions[role];
        }
        if (delta.classification) target.dataGroup = source.dataGroup;
        changed = true;
        updatedTargets++;
      }
      if (changed) {
        instance.revision++;
        instance.accessUpdatedAt = new Date().toISOString();
        instance.accessUpdatedBy = user.id;
        affectedProjects++;
      }
    }
  db.workflowConfig = validated;
  audit(db, user, 'Updated workflow role access', {
    entityType: 'settings',
    workflowId: b.workflowId,
    policyChanges: b.changes,
    changes: b.changes.map((c) => {
      const previousNode = WF.nodesFor(current).find((n) => n.id === c.nodeId),
        newNode = next.nodes.find((n) => n.id === c.nodeId),
        previous =
          c.fieldId === undefined
            ? previousNode
            : F.fieldsFor(previousNode).find((f) => f.id === c.fieldId),
        updated =
          c.fieldId === undefined ? newNode : F.fieldsFor(newNode).find((f) => f.id === c.fieldId);
      return {
        field:
          previousNode.name +
          (c.fieldId === undefined ? ' / object access' : ' / ' + previous.label + ' access'),
        from: {
          permissions: previous.permissions || {},
          ...(c.fieldId === undefined ? {} : { dataGroup: previous.dataGroup || 'general' }),
        },
        to: {
          permissions: updated.permissions || {},
          ...(c.fieldId === undefined ? {} : { dataGroup: updated.dataGroup || 'general' }),
        },
      };
    }),
    applyExisting: b.applyExisting,
    affectedProjects,
    updatedTargets,
    skippedTargets,
  });
  write(db);
  send(res, 200, { ...catalog(db, WF), affectedProjects, updatedTargets, skippedTargets });
  return true;
}
module.exports = { handle, catalog, version };
