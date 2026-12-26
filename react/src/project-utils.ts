import type { Task } from './types/api';
export const departments = ['Method & Industrialization', 'Projects & Support', 'Certification'];
export const taskStatuses = [
  'Not Started',
  'To Do',
  'Assigned',
  'Ongoing',
  'In Progress',
  'On Hold (Client)',
  'On Hold (DOA)',
  'On Hold (UAD)',
  'TL - Review',
  'DOA - Review',
  'Anticipating',
  'No-Go (Client)',
  'No-Go (DOA)',
  'Lost (DOA)',
  'Lost/Cancelled',
  'Completed',
  'Not Required',
];
export const projectStages = ['RFQ', 'Awarded', 'In Progress', 'Escalated', 'Completed'];
export const projectStatuses = [
  'Not Started',
  'Ongoing',
  'On Hold (Client)',
  'On Hold (DOA)',
  'On Hold (UAD)',
  'TL - Review',
  'DOA - Review',
  'Anticipating',
  'Lost/Cancelled',
  'Completed',
  'Not Required',
];
export const excludedTaskStatuses = [
  'Lost/Cancelled',
  'Not Required',
  'No-Go (Client)',
  'No-Go (DOA)',
  'Lost (DOA)',
];
export const isApplicable = (t: Task) =>
  Number(t.level || 3) >= 3 && !excludedTaskStatuses.includes(t.status || '');
export const isOpenTask = (t: Task) => isApplicable(t) && t.status !== 'Completed';
/**
 * Count applicable leaf tasks once. Department totals and cancelled/inapplicable work are excluded.
 */
export function progress(tasks: Task[]) {
  const applicable = tasks.filter(isApplicable);
  const done = applicable.filter((t) => t.status === 'Completed').length;
  return {
    done,
    total: applicable.length,
    percent: applicable.length ? Math.round((done / applicable.length) * 100) : 0,
  };
}
/**
 * Recognise historical department aliases without changing the saved workflow structure.
 */
export function departmentName(s: string) {
  return /^(M&I|Method|Methods)/i.test(s)
    ? departments[0]
    : /^(P&S|Projects.*Support)/i.test(s)
      ? departments[1]
      : /^Cert/i.test(s)
        ? departments[2]
        : s;
}

/**
 * Supplement each visible status label with a consistent colour; colour never replaces the label.
 */
export function statusTone(status: string) {
  const s = status.toLowerCase();
  if (/lost|cancel|no-go/.test(s)) return 'red';
  if (/on hold|blocked|bottleneck/.test(s)) return 'yellow';
  if (/completed|signed off|submitted|approved/.test(s)) return 'teal';
  if (/progress|ongoing|implementation/.test(s)) return 'green';
  if (/review|approval/.test(s)) return 'purple';
  return 'blue';
}
