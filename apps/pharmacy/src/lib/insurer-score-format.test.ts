import { describe, expect, it } from 'vitest';

import { formatDaysToPay, formatRejectionRate, formatSample } from './insurer-score-format';

const NBSP = ' ';
const NNBSP = ' ';

describe('insurer score formatting', () => {
  it('writes the payment delay with a French decimal comma', () => {
    expect(formatDaysToPay(12.5)).toBe(`12,5${NBSP}j`);
    expect(formatDaysToPay(14)).toBe(`14${NBSP}j`);
  });

  it('shows a dash when nothing has been paid yet', () => {
    expect(formatDaysToPay(null)).toBe('—');
  });

  it('writes the rejection rate with a narrow no-break space', () => {
    expect(formatRejectionRate(8)).toBe(`8${NNBSP}%`);
    expect(formatRejectionRate(0)).toBe(`0${NNBSP}%`);
  });

  it('says how many invoices the score rests on', () => {
    expect(formatSample(6)).toBe('Sur 6 factures');
    expect(formatSample(1)).toBe('Sur 1 facture');
    expect(formatSample(0)).toBe('Aucune facture');
  });
});
