import type { Project } from '../../types/api';

export type ProjectQuote = { amount: number | null; source: string; entered: string };

/**
 * Read a quote as AED. Text that could mean something else (another currency, a range, "10k")
 * is left uncalculated rather than guessed.
 */
export function quoteAmount(value: unknown): number | null {
  const text = String(value ?? '')
    .trim()
    .replace(/^AED\s*|\s*AED$/i, '');
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text) ? Number(text.replaceAll(',', '')) : null;
}

/**
 * Choose the amount to compare with recorded labour: the external quote, then the internal quote,
 * then estimated hours at the BU-BU rate, as in the original tracker. ROM covers older projects,
 * where it held an amount instead of a status.
 */
export function projectQuote(project: Project, estimatedHours: number): ProjectQuote {
  const pricing = project.pricing || {};
  for (const [key, source] of [
    ['externalQuoteValue', 'External quote'],
    ['internalQuote', 'Internal quote'],
  ]) {
    const entered = String(pricing[key] ?? '').trim();
    // An entered quote that cannot be read must be corrected, not silently replaced by another figure.
    if (entered) return { amount: quoteAmount(entered), source, entered };
  }
  const rate = quoteAmount(pricing.mhRate);
  if (rate !== null && estimatedHours > 0)
    return { amount: estimatedHours * rate, source: 'Estimated hours × BU-BU rate', entered: '' };
  const rom = String(pricing.rom ?? '').trim();
  const amount = quoteAmount(rom);
  return amount === null
    ? { amount, source: '', entered: '' }
    : { amount, source: 'ROM', entered: rom };
}
