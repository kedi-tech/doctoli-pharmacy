/**
 * The insured-member registry the counter checks member QR codes against.
 *
 * Ids follow the patient app exactly (apps/patient/src/api/mock/member.ts),
 * mirrored the same way as the clinic console's SEED_MEMBERS: the member is
 * `mem-<memberNumber>` and beneficiaries are `<memberNumber>-0` (titulaire),
 * `-1` (conjoint), `-2` (enfant). That is what lets the QR on the patient's
 * phone verify at this counter.
 */

import type { InsuredMember } from '@doctoli/domain/coverage';
import { bps, gnf } from '@doctoli/domain/money';

const ANNUAL_CEILING = gnf(2_000_000);
const VALID_UNTIL = new Date('2027-12-31T23:59:59Z');

export const INSURERS: Record<string, string> = {
  'ins-mdc': 'Mutuelle Démo Conakry',
  'ins-adk': 'Assurance Démo Kaloum',
};

export const MEMBERS: InsuredMember[] = [
  {
    id: 'mem-MDC-2026-00417',
    insurerId: 'ins-mdc',
    insurerName: 'Mutuelle Démo Conakry',
    policyNumber: 'MDC-2026-00417',
    memberNumber: 'MDC-2026-00417',
    validUntil: VALID_UNTIL,
    status: 'verifie',
    annualCeiling: ANNUAL_CEILING,
    consumed: gnf(0),
    beneficiaries: [
      { id: 'MDC-2026-00417-0', fullName: 'Diaby Ibrahim', relation: 'titulaire', coverageRateBps: bps(8000) },
      { id: 'MDC-2026-00417-1', fullName: 'Mamadou Saliou Diallo', relation: 'conjoint', coverageRateBps: bps(8000) },
      { id: 'MDC-2026-00417-2', fullName: 'Aliou Diallo', relation: 'enfant', coverageRateBps: bps(5000) },
    ],
  },
  {
    id: 'mem-ADK-2026-00128',
    insurerId: 'ins-adk',
    insurerName: 'Assurance Démo Kaloum',
    policyNumber: 'ADK-2026-00128',
    memberNumber: 'ADK-2026-00128',
    validUntil: VALID_UNTIL,
    status: 'verifie',
    annualCeiling: ANNUAL_CEILING,
    consumed: gnf(0),
    beneficiaries: [
      { id: 'ADK-2026-00128-0', fullName: 'Sekou Keita', relation: 'titulaire', coverageRateBps: bps(7000) },
    ],
  },
  {
    // Enrolled, but the insurer has not confirmed the rights yet.
    id: 'mem-MDC-2026-00533',
    insurerId: 'ins-mdc',
    insurerName: 'Mutuelle Démo Conakry',
    policyNumber: 'MDC-2026-00533',
    memberNumber: 'MDC-2026-00533',
    validUntil: VALID_UNTIL,
    status: 'en_attente',
    annualCeiling: ANNUAL_CEILING,
    consumed: gnf(0),
    beneficiaries: [
      { id: 'MDC-2026-00533-0', fullName: 'Jean Claude Kolie', relation: 'titulaire', coverageRateBps: bps(8000) },
    ],
  },
];

/** The `lookup` argument `verifyMemberQr` expects. */
export function lookupMember(memberId: string): InsuredMember | undefined {
  return MEMBERS.find((m) => m.id === memberId);
}
