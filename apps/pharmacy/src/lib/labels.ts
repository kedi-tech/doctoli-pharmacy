/**
 * French wording for the domain's facts.
 *
 * `@doctoli/domain` says what a status, a dispensing class or an attestation
 * *is*; what it is called on a counter tablet is app copy, so it lives here.
 */

import { AttestationStatus, OrderKind, type ClaimStatus } from '@doctoli/domain/dto';
import { DispensingClass } from '@doctoli/domain/catalogue';
import { CounterStatus } from '@doctoli/domain/counter-session';
import type { OrderStatus } from '@doctoli/domain/order';

/** French status labels, as shown to patients. */
const PATIENT_LABELS: Record<OrderStatus, string> = {
  EN_ATTENTE: 'En attente de validation par la pharmacie',
  EN_ATTENTE_ACCORD: "En attente de l'accord de votre assurance",
  PREPARE: 'Préparation terminée, coursier en cours d’affectation',
  EN_COURS_DE_LIVRAISON: 'Coursier en route',
  LIVRE: 'Livrée',
  REJETEE_PHARMACIE: 'Refusée par la pharmacie',
  ANNULEE_PATIENT: 'Annulée',
  EXPIREE: 'Expirée',
  ECHEC_PAIEMENT: 'Paiement échoué',
  LIVRAISON_ECHOUEE: 'Livraison non aboutie',
  RETOURNEE: 'Retournée à la pharmacie',
};

export function patientLabel(status: OrderStatus): string {
  return PATIENT_LABELS[status];
}

/** Human label for the badge on a catalogue row. */
export function dispensingLabel(dispensingClass: DispensingClass): string {
  switch (dispensingClass) {
    case DispensingClass.LIBRE:
      return 'Sans ordonnance';
    case DispensingClass.LISTE_I:
      return 'Sur ordonnance';
    case DispensingClass.LISTE_II:
      return 'Sur ordonnance — liste II';
  }
}

export function kindLabel(kind: OrderKind): string {
  return kind === OrderKind.ORDONNANCE ? 'Ordonnance' : 'Commande directe';
}

export function attestationLabel(status: AttestationStatus): string {
  switch (status) {
    case AttestationStatus.NON_REQUISE:
      return 'Non requise';
    case AttestationStatus.EN_ATTENTE:
      return 'En attente de la clinique';
    case AttestationStatus.CONFIRMEE:
      return 'Confirmée par la clinique';
    case AttestationStatus.REFUSEE:
      return 'Refusée par la clinique';
  }
}

export function counterStatusLabel(status: CounterStatus): string {
  switch (status) {
    case CounterStatus.OUVERTE:
      return 'Ouverte';
    case CounterStatus.EN_GARDE:
      return 'De garde';
    case CounterStatus.FERMEE:
      return 'Fermée';
  }
}

/** French wording for a tiers-payant invoice's status, in its lifecycle order. */
export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  a_soumettre: 'À soumettre',
  soumise: 'Soumise',
  validee: 'Validée',
  rejetee: 'Rejetée',
  payee: 'Payée',
};

export function claimStatusLabel(status: ClaimStatus): string {
  return CLAIM_STATUS_LABELS[status];
}

/** How the handover was proven, as printed on an invoice. */
export function proofLabel(kind: 'qr' | 'otp' | 'scan_livraison'): string {
  switch (kind) {
    case 'qr':
      return 'QR assuré au comptoir';
    case 'otp':
      return 'Code de retrait au comptoir';
    case 'scan_livraison':
      return 'Scan à la livraison';
  }
}
