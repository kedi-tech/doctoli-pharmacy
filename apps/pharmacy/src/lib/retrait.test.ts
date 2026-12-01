import { describe, expect, it } from 'vitest';
import type { InsuredMember } from '@doctoli/domain/coverage';
import { encodeMemberQr, MEMBER_QR_TTL_MS, memberQrRejectionMessage } from '@doctoli/domain/member-qr';
import { bps, gnf } from '@doctoli/domain/money';
import { OrderStatus } from '@doctoli/domain/order';
import { retraitCode } from '@doctoli/domain/retrait-code';

import { verifyRetrait, type RetraitTarget } from './retrait';

const now = Date.parse('2026-11-25T10:00:00Z');

const members: InsuredMember[] = [
  {
    id: 'mem-MDC-2026-00417',
    insurerId: 'ins-mdc',
    insurerName: 'Mutuelle Démo Conakry',
    policyNumber: 'MDC-2026-00417',
    memberNumber: 'MDC-2026-00417',
    validUntil: new Date('2027-12-31T23:59:59Z'),
    status: 'verifie',
    annualCeiling: gnf(2_000_000),
    consumed: gnf(0),
    beneficiaries: [
      { id: 'MDC-2026-00417-0', fullName: 'Diaby Ibrahim', relation: 'titulaire', coverageRateBps: bps(8000) },
      { id: 'MDC-2026-00417-1', fullName: 'Mamadou Saliou Diallo', relation: 'conjoint', coverageRateBps: bps(8000) },
    ],
  },
  {
    id: 'mem-ADK-2026-00128',
    insurerId: 'ins-adk',
    insurerName: 'Assurance Démo Kaloum',
    policyNumber: 'ADK-2026-00128',
    memberNumber: 'ADK-2026-00128',
    validUntil: new Date('2027-12-31T23:59:59Z'),
    status: 'verifie',
    annualCeiling: gnf(2_000_000),
    consumed: gnf(0),
    beneficiaries: [
      { id: 'ADK-2026-00128-0', fullName: 'Sekou Keita', relation: 'titulaire', coverageRateBps: bps(7000) },
    ],
  },
];
const lookup = (id: string) => members.find((m) => m.id === id);

const order: RetraitTarget = {
  id: 'DOC-4421',
  fulfilment: 'retrait',
  status: OrderStatus.PREPARE,
  memberId: 'mem-MDC-2026-00417',
  beneficiaryId: 'MDC-2026-00417-0',
};

const qr = (memberId: string, beneficiaryId: string, issuedAt = now - 10_000) =>
  encodeMemberQr({ memberId, beneficiaryId, issuedAt, nonce: 'n0nce' });

describe('verifyRetrait — member QR', () => {
  it('accepts a fresh QR for the order’s beneficiary', () => {
    const raw = qr('mem-MDC-2026-00417', 'MDC-2026-00417-0');
    expect(verifyRetrait(order, { kind: 'qr', raw }, now, lookup)).toEqual({ ok: true, kind: 'qr' });
  });

  it('refuses a valid QR for another member', () => {
    const raw = qr('mem-ADK-2026-00128', 'ADK-2026-00128-0');
    expect(verifyRetrait(order, { kind: 'qr', raw }, now, lookup)).toEqual({
      ok: false,
      message: 'Ce code ne correspond pas à cette commande.',
    });
  });

  it('refuses a valid QR for another beneficiary on the same policy', () => {
    const raw = qr('mem-MDC-2026-00417', 'MDC-2026-00417-1');
    expect(verifyRetrait(order, { kind: 'qr', raw }, now, lookup)).toEqual({
      ok: false,
      message: 'Ce code ne correspond pas à cette commande.',
    });
  });

  it('refuses an expired QR with the member-QR message', () => {
    const raw = qr('mem-MDC-2026-00417', 'MDC-2026-00417-0', now - MEMBER_QR_TTL_MS - 1);
    expect(verifyRetrait(order, { kind: 'qr', raw }, now, lookup)).toEqual({
      ok: false,
      message: memberQrRejectionMessage('expired'),
    });
  });
});

describe('verifyRetrait — counter OTP', () => {
  it('accepts the order’s 6-digit code, spaces tolerated', () => {
    const code = retraitCode('DOC-4421');
    expect(verifyRetrait(order, { kind: 'otp', code }, now, lookup)).toEqual({ ok: true, kind: 'otp' });
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    expect(verifyRetrait(order, { kind: 'otp', code: spaced }, now, lookup).ok).toBe(true);
  });

  it('refuses a wrong code', () => {
    expect(verifyRetrait(order, { kind: 'otp', code: '000000' }, now, lookup)).toEqual({
      ok: false,
      message: 'Code incorrect.',
    });
  });

  it('refuses another order’s code', () => {
    const code = retraitCode('DOC-4417');
    expect(verifyRetrait(order, { kind: 'otp', code }, now, lookup).ok).toBe(false);
  });
});

describe('verifyRetrait — the order itself', () => {
  it('refuses a delivery order whatever the proof (Review Focus 5)', () => {
    const livraison = { ...order, fulfilment: 'livraison' as const };
    const code = retraitCode('DOC-4421');
    const raw = qr('mem-MDC-2026-00417', 'MDC-2026-00417-0');
    for (const attempt of [{ kind: 'otp' as const, code }, { kind: 'qr' as const, raw }]) {
      const result = verifyRetrait(livraison, attempt, now, lookup);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toMatch(/livraison/i);
    }
  });

  it('refuses an order that is not prepared yet', () => {
    const code = retraitCode('DOC-4421');
    const result = verifyRetrait({ ...order, status: OrderStatus.EN_ATTENTE }, { kind: 'otp', code }, now, lookup);
    expect(result.ok).toBe(false);
  });
});
