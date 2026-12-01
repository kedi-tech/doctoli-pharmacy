/**
 * French wording for an insurer's reliability score.
 *
 * Typography follows French usage: a decimal comma, a no-break space before
 * the unit "j" so "12,5 j" never wraps, and a narrow no-break space before "%".
 */

const NBSP = ' ';
const NNBSP = ' ';

/** "12,5 j", or "—" when the insurer has not paid a single invoice yet. */
export function formatDaysToPay(days: number | null): string {
  if (days === null) return '—';
  return `${String(days).replace('.', ',')}${NBSP}j`;
}

/** "8 %" */
export function formatRejectionRate(pct: number): string {
  return `${pct}${NNBSP}%`;
}

/** "Sur 6 factures" */
export function formatSample(count: number): string {
  if (count === 0) return 'Aucune facture';
  return `Sur ${count} facture${count > 1 ? 's' : ''}`;
}
