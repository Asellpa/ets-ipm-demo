import { statusTone } from '../project-utils';
import type { Kind } from '../types/tones';

export const palette: Record<string, { backgroundColor: string; color: string }> =
  Object.fromEntries(
    ['red', 'yellow', 'green', 'teal', 'purple', 'blue', 'neutral'].map((tone) => [
      tone,
      { backgroundColor: `var(--tone-${tone}-bg)`, color: `var(--tone-${tone}-fg)` },
    ]),
  );

export function optionTone(value: string, kind: Kind = 'status') {
  if (kind === 'priority')
    return /^high$/i.test(value)
      ? 'red'
      : /^low$/i.test(value)
        ? 'green'
        : /^normal$/i.test(value)
          ? 'blue'
          : 'neutral';
  return !value || ['all', 'Not Required', 'Draft', 'TBD'].includes(value)
    ? 'neutral'
    : statusTone(value);
}
