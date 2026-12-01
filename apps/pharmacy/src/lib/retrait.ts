/**
 * Checks the proof a patient presents to collect a pickup order at the counter.
 *
 * Two proofs are accepted: the member QR from the patient app (verified with
 * the shared `verifyMemberQr`, then matched against the order's own member
 * and beneficiary, since a valid card for somebody else proves nothing about
 * this bag), or the 6-digit code the patient app shows for the order.
 *
 * A delivery order is refused outright: it reaches LIVRE only through the
 * courier's checkpoints, never across the counter (Review Focus 5).
 *
 * Pure: the mock and the tests call it; the screen only relays its message.
 */

import type { InsuredMember } from '@doctoli/domain/coverage';
import { memberQrRejectionMessage, verifyMemberQr } from '@doctoli/domain/member-qr';
import { OrderStatus, type Fulfilment } from '@doctoli/domain/order';
import { retraitCode } from '@doctoli/domain/retrait-code';

export type RetraitTarget = {
  id: string;
  fulfilment: Fulfilment;
  status: OrderStatus;
  /** Present on an insured order: whose QR may collect it. */
  memberId?: string;
  beneficiaryId?: string;
};

export type RetraitAttempt = { kind: 'qr'; raw: string } | { kind: 'otp'; code: string };

export type RetraitCheck = { ok: true; kind: 'qr' | 'otp' } | { ok: false; message: string };

export const RETRAIT_MESSAGES = {
  livraison: 'Cette commande est en livraison : elle ne peut pas être retirée au comptoir.',
  notPrepared: 'Le sachet n’est pas encore marqué prêt.',
  wrongOrder: 'Ce code ne correspond pas à cette commande.',
  wrongCode: 'Code incorrect.',
} as const;

export function verifyRetrait(
  order: RetraitTarget,
  attempt: RetraitAttempt,
  now: number,
  lookup: (memberId: string) => InsuredMember | undefined,
): RetraitCheck {
  if (order.fulfilment !== 'retrait') return { ok: false, message: RETRAIT_MESSAGES.livraison };
  if (order.status !== OrderStatus.PREPARE) return { ok: false, message: RETRAIT_MESSAGES.notPrepared };

  if (attempt.kind === 'otp') {
    const typed = attempt.code.replace(/\s+/g, '');
    return typed === retraitCode(order.id)
      ? { ok: true, kind: 'otp' }
      : { ok: false, message: RETRAIT_MESSAGES.wrongCode };
  }

  const verdict = verifyMemberQr(attempt.raw.trim(), now, lookup);
  if (!verdict.ok) return { ok: false, message: memberQrRejectionMessage(verdict.reason) };
  if (verdict.member.id !== order.memberId || verdict.beneficiary.id !== order.beneficiaryId) {
    return { ok: false, message: RETRAIT_MESSAGES.wrongOrder };
  }
  return { ok: true, kind: 'qr' };
}
