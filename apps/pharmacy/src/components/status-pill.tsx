import { Badge, type BadgeProps } from '@/components/ui/badge';
import { attestationLabel } from '@/lib/labels';
import { AttestationStatus } from '@doctoli/domain/dto';
import { OrderStatus } from '@doctoli/domain/order';

/**
 * Status labels written for the counter, not for the patient.
 *
 * "En attente de validation par la pharmacie" tells a patient something useful
 * and tells a pharmacist nothing — they are the pharmacy. Here the same status
 * reads "À traiter", because the only question at a counter is what to pick up
 * next.
 */
const COUNTER_LABELS: Record<OrderStatus, string> = {
  EN_ATTENTE: 'À traiter',
  EN_ATTENTE_ACCORD: 'Accord assureur',
  PREPARE: 'À remettre',
  EN_COURS_DE_LIVRAISON: 'Chez le coursier',
  LIVRE: 'Livrée',
  REJETEE_PHARMACIE: 'Refusée',
  ANNULEE_PATIENT: 'Annulée',
  EXPIREE: 'Expirée',
  ECHEC_PAIEMENT: 'Paiement échoué',
  LIVRAISON_ECHOUEE: 'Livraison échouée',
  RETOURNEE: 'Retournée',
};

const VARIANTS: Record<OrderStatus, NonNullable<BadgeProps['variant']>> = {
  EN_ATTENTE: 'default',
  EN_ATTENTE_ACCORD: 'warning',
  PREPARE: 'success',
  EN_COURS_DE_LIVRAISON: 'secondary',
  LIVRE: 'secondary',
  REJETEE_PHARMACIE: 'destructive',
  ANNULEE_PATIENT: 'outline',
  EXPIREE: 'outline',
  ECHEC_PAIEMENT: 'destructive',
  LIVRAISON_ECHOUEE: 'destructive',
  RETOURNEE: 'outline',
};

export function StatusPill({ status, className }: { status: OrderStatus; className?: string }) {
  return <Badge variant={VARIANTS[status]} label={COUNTER_LABELS[status]} className={className} />;
}

const ATTESTATION_VARIANTS: Record<AttestationStatus, NonNullable<BadgeProps['variant']>> = {
  non_requise: 'outline',
  en_attente: 'warning',
  confirmee: 'success',
  refusee: 'destructive',
};

export function AttestationPill({ status }: { status: AttestationStatus }) {
  if (status === AttestationStatus.NON_REQUISE) return null;
  return <Badge variant={ATTESTATION_VARIANTS[status]} label={attestationLabel(status)} />;
}

export { COUNTER_LABELS };
