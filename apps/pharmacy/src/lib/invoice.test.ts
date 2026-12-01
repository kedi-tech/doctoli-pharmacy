import { describe, expect, it } from 'vitest';
import { OrderKind, publicOrderId } from '@doctoli/domain/dto';
import { bps, gnf, NOT_COVERED } from '@doctoli/domain/money';
import { totalQuote, type Quote } from '@doctoli/domain/quote';

import { buildInvoice, toSettledClaim, type InvoiceSource } from './invoice';

const at = new Date('2026-11-20T10:00:00Z');

const quote: Quote = {
  lines: [
    { id: 'l1', label: 'Amoxicilline 500mg — boîte de 12', quantity: 1, unitPrice: gnf(45_000), coverageRate: bps(8000) },
    { id: 'l2', label: 'Paracétamol 500mg — boîte de 20', quantity: 2, unitPrice: gnf(12_000), coverageRate: bps(8000) },
    // Not covered: it stays on the invoice lines but adds nothing to the insurer's share.
    { id: 'l3', label: 'Vitamine C 500mg — boîte de 20', quantity: 1, unitPrice: gnf(8_000), coverageRate: NOT_COVERED },
  ],
  deliveryFee: gnf(0),
  expiresAt: at,
  lockedAt: at,
};

const insured: InvoiceSource = {
  id: publicOrderId('DOC-4421'),
  kind: OrderKind.ORDONNANCE,
  coverageRate: bps(8000),
  insurerId: 'ins-mdc',
  insurerName: 'Mutuelle Démo Conakry',
  memberNumber: 'MDC-2026-00417',
  quote,
  remainingCeiling: gnf(2_000_000),
  handover: { kind: 'otp', at, by: 'Diaby Ibrahim' },
};

describe('buildInvoice', () => {
  it('bills the insurer exactly the quote split', () => {
    const invoice = buildInvoice(insured, at)!;
    const totals = totalQuote(quote, { remaining: gnf(2_000_000) });
    expect(invoice.insurerShare).toBe(totals.insurerShare);
    expect(invoice.patientShare).toBe(totals.patientShare);
    expect(invoice.insurerShare).toBe(55_200);
    expect(invoice.patientShare).toBe(21_800);
    expect(invoice.lines).toEqual(quote.lines);
  });

  it('never bills past the remaining annual ceiling snapshotted on the order', () => {
    // 45 000 × 80 % = 36 000, capped at the 40 000 left: then 24 000 × 80 % =
    // 19 200, capped at the 4 000 still left. The patient carries the rest.
    const capped = buildInvoice({ ...insured, remainingCeiling: gnf(40_000) }, at)!;
    expect(capped.insurerShare).toBe(40_000);
    expect(capped.patientShare).toBe(77_000 - 40_000);
    expect(capped.insurerShare).toBe(totalQuote(quote, { remaining: gnf(40_000) }).insurerShare);
  });

  it('produces no invoice once the ceiling is used up', () => {
    expect(buildInvoice({ ...insured, remainingCeiling: gnf(0) }, at)).toBeNull();
  });

  it('is addressed to the insurer, for the member, submitted without paper', () => {
    const invoice = buildInvoice(insured, at)!;
    expect(invoice.id).toBe('FAC-DOC-4421');
    expect(invoice.orderId).toBe('DOC-4421');
    expect(invoice.insurerId).toBe('ins-mdc');
    expect(invoice.memberNumber).toBe('MDC-2026-00417');
    expect(invoice.status).toBe('soumise');
    expect(invoice.createdAt).toEqual(at);
    expect(invoice.submittedAt).toEqual(at);
  });

  it('carries the handover proof', () => {
    expect(buildInvoice(insured, at)!.proof).toEqual({ kind: 'otp', at, by: 'Diaby Ibrahim' });
    const byQr = buildInvoice({ ...insured, handover: { kind: 'qr', at, by: 'Sekou Keita' } }, at)!;
    expect(byQr.proof.kind).toBe('qr');
  });

  it('produces no invoice for a direct order', () => {
    expect(buildInvoice({ ...insured, kind: OrderKind.DIRECT }, at)).toBeNull();
  });

  it('produces no invoice for an uninsured order', () => {
    expect(buildInvoice({ ...insured, coverageRate: bps(0) }, at)).toBeNull();
    expect(buildInvoice({ ...insured, insurerId: undefined }, at)).toBeNull();
  });

  it('produces no invoice without a proof of handover or a quote', () => {
    expect(buildInvoice({ ...insured, handover: undefined }, at)).toBeNull();
    expect(buildInvoice({ ...insured, quote: undefined }, at)).toBeNull();
  });
});

describe('toSettledClaim', () => {
  it('feeds the insurer score with the invoice dates and its rejection', () => {
    const invoice = buildInvoice(insured, at)!;
    const decidedAt = new Date('2026-11-25T10:00:00Z');
    expect(toSettledClaim({ ...invoice, status: 'rejetee', decidedAt })).toEqual({
      insurerId: 'ins-mdc',
      submittedAt: at,
      decidedAt,
      paidAt: undefined,
      rejected: true,
    });
  });
});
