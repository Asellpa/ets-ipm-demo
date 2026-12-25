import type { ObjectField } from '../../types/workflow-fields';

export const financialLabel = (text: string) =>
  /\b(budgets?|costs?|pricing|prices?|rom|quotes?|quotations?|negotiations?|offers?|agreements?|purchase orders?|po status|hourly rate|labour rate|labor rate|mh rate)\b/i.test(
    text,
  );

export const presets: Omit<ObjectField, 'id'>[] = [
  { label: 'Project name', type: 'text', required: true, projectField: 'title' },
  { label: 'Start date', type: 'date', required: true, projectField: 'startDate' },
  { label: 'Scope', type: 'textarea', required: true, projectField: 'scope' },
  { label: 'Client / department', type: 'text', required: false, projectField: 'client' },
  { label: 'Expected delivery date', type: 'date', required: false, projectField: 'edd' },
  { label: 'Owner', type: 'text', required: false, projectField: 'owner' },
  { label: 'Aircraft', type: 'text', required: false, projectField: 'aircraft' },
  { label: 'Registration', type: 'text', required: false, projectField: 'registration' },
  {
    label: 'Release type',
    type: 'select',
    required: false,
    projectField: 'releaseType',
    options: ['EASA', 'GCAA', 'CoC'],
  },
  {
    label: 'Sector',
    type: 'select',
    required: false,
    projectField: 'sector',
    options: ['21J', '21G', '145'],
  },
  { label: 'Required inputs', type: 'textarea', required: false, projectField: 'requiredInputs' },
  { label: 'Deliverables', type: 'textarea', required: false, projectField: 'deliverables' },
  { label: 'Object owner', type: 'user', required: false },
  { label: 'Team members', type: 'users', required: true },
  { label: 'Supervision and responsibilities', type: 'textarea', required: true },
  { label: 'Estimated hours', type: 'number', required: false, min: 0 },
  { label: 'Budget estimate', type: 'number', required: false, min: 0, dataGroup: 'commercial' },
  {
    label: 'ROM / pricing',
    type: 'textarea',
    required: false,
    dataGroup: 'commercial',
    projectField: 'rom',
  },
  {
    label: 'PO status',
    type: 'text',
    required: false,
    dataGroup: 'commercial',
    projectField: 'poStatus',
  },
  {
    label: 'Negotiation notes',
    type: 'textarea',
    required: false,
    dataGroup: 'commercial',
    projectField: 'negotiationNotes',
  },
  {
    label: 'Offer details',
    type: 'textarea',
    required: false,
    dataGroup: 'commercial',
    projectField: 'offerDetails',
  },
  {
    label: 'Agreement details',
    type: 'textarea',
    required: false,
    dataGroup: 'commercial',
    projectField: 'agreementDetails',
  },
  { label: 'Remarks', type: 'textarea', required: false, projectField: 'remarks' },
];

/**
 * Read explicit field definitions or adapt the supported legacy required-field representation for editing.
 */
export function fieldsForNode(node: {
  fields?: ObjectField[];
  requiredFields?: string[];
}): ObjectField[] {
  return (
    node.fields ??
    (node.requiredFields || []).map((label) => ({
      id: label,
      label,
      type: 'textarea',
      required: true,
      dataGroup: 'general',
    }))
  );
}
