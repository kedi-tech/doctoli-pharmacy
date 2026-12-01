/**
 * The tiers-payant invoice a pharmacy sends an insurer.
 *
 * Built from the order the moment it reaches LIVRE, and sent without paper:
 * the lines are the locked quote, the amounts are the quote's own split capped
 * by the member's remaining annual ceiling snapshotted on the order (so the
 * invoice can never disagree with what the patient was charged, nor bill the
 * insurer past the ceiling), and the
 * proof is the counter's QR/OTP check or the courier's doorstep scan. An order
 * with nothing to claim — a direct basket, an uninsured patient, a quote whose
 * covered lines all fell to the patient — produces no invoice at all.
 *
 * Pure: no React, no mock, so it runs under node.
 */

import { OrderKind, type ClaimStatus, type PublicOrderId } from '@doctoli/domain/dto';
import type { SettledClaim } from '@doctoli/domain/insurer-score';
import type { Bps, Gnf } from '@doctoli/domain/money';
import { totalQuote, type Quote, type QuoteLine } from '@doctoli/domain/quote';

/** How the medicines provably reached the patient. */
export type HandoverProof = {
  /** Member QR or 6-digit OTP at the counter, or the courier's scan at the door. */
  kind: 'qr' | 'otp' | 'scan_livraison';
  at: Date;
  /** Who checked it: the pharmacist at the counter, or the courier. */
  by: string;
};

export type Invoice = {
  id: string;
  orderId: PublicOrderId;
  insurerId: string;
  insurerName: string;
  memberNumber: string;
  lines: QuoteLine[];
  insurerShare: Gnf;
  patientShare: Gnf;
  proof: HandoverProof;
  createdAt: Date;
  status: ClaimStatus;
  submittedAt: Date;
  decidedAt?: Date;
  paidAt?: Date;
};

/** The part of an order an invoice is built from. */
export type InvoiceSource = {
  id: PublicOrderId;
  kind: OrderKind;
  coverageRate: Bps;
  insurerId?: string;
  insurerName?: string;
  memberNumber?: string;
  quote?: Quote;
  /** What was left of the member's annual ceiling, snapshotted on the order. */
  remainingCeiling: Gnf;
  handover?: HandoverProof;
};

export function invoiceIdOf(orderId: PublicOrderId): string {
  return `FAC-${orderId}`;
}

export function buildInvoice(order: InvoiceSource, now: Date = new Date()): Invoice | null {
  if (order.kind !== OrderKind.ORDONNANCE) return null;
  if (order.coverageRate <= 0 || !order.insurerId) return null;
  if (!order.quote || !order.handover) return null;

  const totals = totalQuote(order.quote, { remaining: order.remainingCeiling });
  if (totals.insurerShare <= 0) return null;

  return {
    id: invoiceIdOf(order.id),
    orderId: order.id,
    insurerId: order.insurerId,
    insurerName: order.insurerName ?? order.insurerId,
    memberNumber: order.memberNumber ?? '',
    lines: order.quote.lines,
    insurerShare: totals.insurerShare,
    patientShare: totals.patientShare,
    proof: order.handover,
    createdAt: now,
    // Sent to the insurer the moment it exists: nothing waits on paper.
    status: 'soumise',
    submittedAt: now,
  };
}

/** What `insurerScore` needs from an invoice. */
export function toSettledClaim(invoice: Invoice): SettledClaim {
  return {
    insurerId: invoice.insurerId,
    submittedAt: invoice.submittedAt,
    decidedAt: invoice.decidedAt,
    paidAt: invoice.paidAt,
    rejected: invoice.status === 'rejetee',
  };
}
