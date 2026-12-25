import { optionTone, palette } from '../lib/tones';
import type { Kind } from '../types/tones';

/**
 * Display the status/priority label using the same semantic palette as editable controls.
 */
export function ToneBadge({ value, kind = 'status' }: { value: string; kind?: Kind }) {
  return (
    <span
      className="tone-badge"
      data-tone={optionTone(value, kind)}
      style={palette[optionTone(value, kind)]}
    >
      {value || '—'}
    </span>
  );
}
