import {useRef} from 'react';
export type ObjectField = {
  permissions?:Record<string,string>;
  canEdit?:boolean;
  section?: string;
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'number' | 'select' | 'checkbox' | 'user' | 'users';
  required: boolean;
  dataGroup?: 'general' | 'commercial';
  options?: string[];
  projectField?: string;
  min?: number;
};
const financialLabel=(text:string)=>/\b(budgets?|costs?|pricing|prices?|rom|quotes?|quotations?|negotiations?|offers?|agreements?|purchase orders?|po status|hourly rate|labour rate|labor rate|mh rate)\b/i.test(text);
const presets: Omit<ObjectField, 'id'>[] = [
  { label: 'Project name', type: 'text', required: true, projectField: 'title' },
  { label: 'Start date', type: 'date', required: true, projectField: 'startDate' },
  { label: 'Scope', type: 'textarea', required: true, projectField: 'scope' },
  { label: 'Client / department', type: 'text', required: false, projectField: 'client' },
  { label: 'Expected delivery date', type: 'date', required: false, projectField: 'edd' },
  { label: 'Owner', type:'text',required:false,projectField:'owner' },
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
  { label: 'Object owner', type:'user',required:false },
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
export default function WorkflowFieldsEditor({
  name,
  fields,
  parent,
  onChange,
}: {
  name: string;
  fields: ObjectField[];
  parent: boolean;
  onChange: (fields: ObjectField[]) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  function focusField(index:number) {
    const input = list.current?.children[index]?.querySelector('input');
    input?.focus({preventScroll:true});
    input?.select();
    input?.closest('article')?.scrollIntoView({block:'start'});
  }
  function move(from:number,to:number) {
    const next = [...fields];
    [next[from],next[to]]=[next[to],next[from]];
    onChange(next);
  }
  function update(id: string, change: Partial<ObjectField>) {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...change } : f)));
  }
  return (
    <section className="workflow-field-builder" aria-label="Object form designer">
      <div className="toolbar">
        <div>
          <h3>{name} — object form</h3>
          <p className="muted">
            These fields open blank in new projects. Budget and pricing fields require commercial access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange([
              ...fields,
              {
                id: crypto.randomUUID(),
                label: 'New field',
                type: 'text',
                required: false,
                dataGroup: 'general',
              },
            ]);
            requestAnimationFrame(()=>focusField(fields.length));
          }}
        >
          + Custom field
        </button>
      </div>
      {parent && (
        <p className="permission-note">
          Parent sign-off is compulsory. Only this project's assigned manager or supervisor can sign
          it off after its required fields, tasks and children are complete.
        </p>
      )}
      <label>
        Add a standard field
        <select
          aria-label="Add a standard field"
          value=""
          onChange={(e) => {
            const preset = presets[Number(e.target.value)];
            if (preset)
              onChange([
                ...fields,
                { ...preset, id: crypto.randomUUID(), dataGroup: preset.dataGroup || 'general' },
              ]);
          }}
        >
          <option value="">Choose a field…</option>
          {presets.map((f, i) => (
            <option
              key={i}
              value={i}
              disabled={
                !!f.projectField &&
                fields.some((current) => current.projectField === f.projectField)
              }
            >
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {fields.length>5 && <label>Jump to field
        <select value="" onChange={e=>{if(e.target.value)focusField(Number(e.target.value))}}>
          <option value="">Find a field by name or section…</option>
          {fields.map((f,i)=><option key={f.id} value={i}>{i+1}. {f.section && f.section+' · '}{f.label}</option>)}
        </select>
      </label>}
      <div className="field-builder-layout">
        <div ref={list}>
          {!fields.length && <p>No fields configured. Add standard fields or create your own.</p>}
          {fields.map((f, index) => (
            <article className="field-definition" key={f.id}>
              <div className="field-definition-grid">
                <label>
                  Field label
                  <input
                    aria-label={'Field label ' + (index + 1)}
                    maxLength={120}
                    value={f.label}
                    onChange={(e) => update(f.id, { label: e.target.value,...(financialLabel(e.target.value)?{dataGroup:'commercial' as const}:{}) })}
                  />
                </label>
                <label>Section<input aria-label={'Field section '+(index+1)} value={f.section||''} maxLength={120} onChange={e=>update(f.id,{section:e.target.value,...(financialLabel(e.target.value)?{dataGroup:'commercial' as const}:{})})}/></label>
                <label>
                  Field type
                  <select
                    aria-label={'Field type ' + (index + 1)}
                    value={f.type}
                    disabled={f.projectField==='owner'}
                    onChange={(e) => {
                      const type = e.target.value as ObjectField['type'];
                      update(f.id, {
                        type,
                        options:
                          type === 'select' ? f.options || ['Option 1', 'Option 2'] : undefined,
                        min: type === 'number' ? f.min : undefined,
                      });
                    }}
                  >
                    {f.projectField==='owner'?<option value={f.type}>User dropdown (database)</option>:['text', 'textarea', 'date', 'number', 'select', 'checkbox','user','users'].map((type) => (
                      <option key={type} value={type}>
                        {
                          {
                            text: 'Text',
                            textarea: 'Long text',
                            date: 'Date',
                            number: 'Number',
                            select: 'Choice list',
                            checkbox: 'Checkbox',user:'Team member (database)',users:'Team members (database)',
                          }[type]
                        }
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-required">
                  <input
                    type="checkbox"
                    aria-label={'Required field ' + (index + 1)}
                    checked={f.required}
                    onChange={(e) => update(f.id, { required: e.target.checked })}
                  />
                  Required
                </label>
              </div>
              {f.type === 'select' && f.projectField!=='owner' && (
                <label>
                  Choices (one per line)
                  <textarea
                    key={f.id + 'options'}
                    aria-label="Choices (one per line)"
                    value={(f.options || []).join('\n')}
                    onChange={e=>update(f.id,{options:e.target.value.split('\n')})}
                    onBlur={(e) =>
                      update(f.id, {
                        options: e.target.value
                          .split('\n')
                          .map((v) => v.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </label>
              )}
              {f.type === 'number' && (
                <label>
                  Minimum (optional)
                  <input
                    type="number"
                    value={f.min ?? ''}
                    onChange={(e) =>
                      update(f.id, {
                        min: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                  />
                </label>
              )}
              <p className="field-help">
                {f.projectField
                  ? 'Also updates ' +
                    (presets.find((p) => p.projectField === f.projectField)?.label ||
                      f.projectField) +
                    ' in the project register.'
                  : 'Saved on this object only.'}
              </p>
              <div className="button-group">
                <button
                  type="button"
                  aria-label={'Move field ' + (index + 1) + ' up'}
                  disabled={!index}
                  onClick={() => move(index,index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={'Move field ' + (index + 1) + ' down'}
                  disabled={index === fields.length - 1}
                  onClick={() => move(index,index + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => onChange(fields.filter((field) => field.id !== f.id))}
                >
                  Remove field
                </button>
              </div>
            </article>
          ))}
        </div>
        <div className="object-form-preview" aria-hidden="true">
          <h4>Blank page preview</h4>
          {fields.map((f) => (
            <label key={f.id}>
              {f.label}
              {f.required ? ' *' : ''}
              {['user','users'].includes(f.type)?<select disabled multiple={f.type==='users'}><option>Existing active team members</option></select>:f.projectField==='owner'?<select disabled><option>Select an existing active user…</option></select>:f.type === 'textarea' ? (
                <textarea disabled placeholder="Fill in after project creation" />
              ) : f.type === 'select' ? (
                <select disabled>
                  <option>Select…</option>
                  {f.options?.map((option,index) => (
                    <option key={index}>{option}</option>
                  ))}
                </select>
              ) : (
                <input
                  disabled
                  type={
                    f.type === 'checkbox'
                      ? 'checkbox'
                      : f.type === 'date'
                        ? 'date'
                        : f.type === 'number'
                          ? 'number'
                          : 'text'
                  }
                  placeholder="Fill in after project creation"
                />
              )}
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
