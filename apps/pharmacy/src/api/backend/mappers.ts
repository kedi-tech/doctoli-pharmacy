/**
 * Backend JSON → the counter's domain types. Pure, no react-native import.
 *
 * The pharmacist's order view was not observable when this was written (no
 * pharmacy login yet), so it is read as the patient's order view, which was
 * observed live, plus the fields FRONTEND-API §4.3 and `dto.ts` promise the
 * counter: patient identity, member numbers, attestation, formulary, respond-by.
 * Every one of those is read defensively.
 */

import { DispensingClass, type CatalogueItem } from '@doctoli/domain/catalogue';
import {
  AttestationStatus,
  OrderKind,
  publicOrderId,
  type ClaimStatus,
  type ClinicAttestation,
  type PharmacistOrderView,
} from '@doctoli/domain/dto';
import type { MedicineProposal } from '@doctoli/domain/medicine-proposal';
import { bps, gnf } from '@doctoli/domain/money';
import type { OrderStatus } from '@doctoli/domain/order';
import type { FormularyEntry } from '@doctoli/domain/pre-authorisation';
import type { Quote, QuoteLine } from '@doctoli/domain/quote';

import type { Invoice } from '@/lib/invoice';

type Loose = Record<string, unknown>;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Loose | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function toDate(v: unknown): Date | undefined {
  if (v instanceof Date) return v;
  if (typeof v !== 'string' || !v) return undefined;
  const d = new Date(v.length === 10 ? `${v}T00:00:00Z` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const int = (v: unknown) => Math.max(0, Math.round(num(v) ?? 0));

/* -------------------------------------------------------------- catalogue */

const FORMS: CatalogueItem['form'][] = ['comprimé', 'gélule', 'sirop', 'sachet', 'injectable', 'pommade', 'dispositif'];

function toForm(wire: string): CatalogueItem['form'] {
  const head = (wire.split(',')[0] ?? '').trim().toLowerCase();
  if (head.startsWith('stylo') || head.startsWith('aérosol') || head.startsWith('ampoule')) return 'injectable';
  return FORMS.find((f) => head.startsWith(f)) ?? 'comprimé';
}

/** A row of `/pharmacy/catalogue`, shaped like the patient's stock rows. */
export function toCatalogueItem(raw: unknown): CatalogueItem | null {
  const r = obj(raw);
  const id = r && (str(r.catalogueItemId) ?? str(r.id));
  if (!r || !id) return null;
  const name = str(r.name) ?? str(r.label) ?? id;
  const form = str(r.form) ?? '';
  const pack = form.split(',')[1]?.trim();
  return {
    id,
    label: pack ? `${name} — ${pack}` : name,
    activeIngredient: (name.split(/\s\d/)[0] ?? name).trim().toLowerCase(),
    form: toForm(form),
    dispensingClass: str(r.dispensingClass) === 'libre' ? DispensingClass.LIBRE : DispensingClass.LISTE_I,
    unitPrice: gnf(int(r.unitPrice)),
    inStock: r.inStock !== false,
    quantity: num(r.quantity),
  };
}

const PROPOSAL_STATUSES: ReadonlySet<string> = new Set(['en_attente', 'approuve', 'refuse']);

export function toMedicineProposal(raw: unknown): MedicineProposal | null {
  const r = obj(raw);
  const id = r && str(r.id);
  const status = r && str(r.status);
  if (!r || !id || !status || !PROPOSAL_STATUSES.has(status)) return null;
  return {
    id,
    name: str(r.name) ?? '',
    form: str(r.form) ?? '',
    prescriptionRequired: r.dispensingClass !== 'libre',
    unitPrice: gnf(int(r.unitPrice)),
    quantity: int(r.quantity),
    status: status as MedicineProposal['status'],
    reason: str(r.reason),
    createdAt: toDate(r.createdAt) ?? new Date(),
  };
}

/* ------------------------------------------------------------------ orders */

const KNOWN_STATUSES = new Set<string>([
  'EN_ATTENTE',
  'EN_ATTENTE_ACCORD',
  'PREPARE',
  'EN_COURS_DE_LIVRAISON',
  'LIVRE',
  'REJETEE_PHARMACIE',
  'ANNULEE_PATIENT',
  'EXPIREE',
  'ECHEC_PAIEMENT',
  'LIVRAISON_ECHOUEE',
  'RETOURNEE',
]);

const toStatus = (s: unknown): OrderStatus =>
  (typeof s === 'string' && KNOWN_STATUSES.has(s) ? s : 'EN_ATTENTE') as OrderStatus;

export function toQuoteLine(raw: unknown): QuoteLine | null {
  const l = obj(raw);
  const id = l && str(l.id);
  if (!l || !id) return null;
  const status = str(l.authorisationStatus);
  const covered = l.covered === true && status !== 'refusee';
  return {
    id,
    label: str(l.name) ?? str(l.label) ?? '',
    catalogueItemId: str(l.catalogueItemId),
    quantity: Math.max(1, int(l.quantity)),
    unitPrice: gnf(int(l.unitPrice)),
    coverageRate: bps(covered ? Math.min(10_000, int(l.coverageRateBps)) : 0),
    formularyRate: num(l.formularyRateBps) !== undefined ? bps(int(l.formularyRateBps)) : undefined,
    substitutedFor: str(l.substitutedFor),
    requiresPriorAuthorisation: l.requiresPriorAuthorisation === true || undefined,
    authorisationNumber: status === 'accordee' ? (str(l.authorisationNumber) ?? 'accordée') : undefined,
    refusedByPatient: l.refused === true || undefined,
  };
}

const ATTESTATION: ReadonlySet<string> = new Set(Object.values(AttestationStatus));

/** No attestation on the order means nobody asked the clinic yet. */
function toAttestation(raw: unknown): ClinicAttestation {
  const a = obj(raw);
  const status = str(a?.status) ?? (typeof raw === 'string' ? raw : undefined);
  if (!status || !ATTESTATION.has(status)) return { status: AttestationStatus.NON_REQUISE };
  return {
    status: status as AttestationStatus,
    requestedAt: toDate(a?.requestedAt),
    decidedAt: toDate(a?.decidedAt),
    decidedBy: str(a?.decidedBy),
    reason: str(a?.reason),
  };
}

function toFormulary(raw: unknown): FormularyEntry[] {
  return arr(raw).flatMap((e) => {
    const o = obj(e);
    const id = o && str(o.catalogueItemId);
    if (!o || !id) return [];
    const rate = num(o.rateBps) ?? num(o.coverageRateBps);
    return [
      {
        catalogueItemId: id,
        covered: o.covered !== false,
        rateBps: rate !== undefined ? bps(int(rate)) : undefined,
        requiresPriorAuthorisation: o.requiresPriorAuthorisation === true || undefined,
      },
    ];
  });
}

/**
 * The quote as the counter edits it. Unlike the patient, the pharmacist sees
 * draft lines too: they are the work in progress.
 */
function toQuote(order: Loose, lines: QuoteLine[]): Quote | undefined {
  const q = obj(order.quote);
  if (!q && lines.length === 0) return undefined;
  if (lines.length === 0) return undefined;
  const fulfilment = str(order.fulfilment);
  return {
    lines,
    deliveryFee: gnf(fulfilment === 'livraison' ? int(q?.deliveryFee) : 0),
    expiresAt: toDate(q?.expiresAt) ?? new Date(Date.now() + 60 * 60 * 1000),
    lockedAt: toDate(q?.approvedAt),
  };
}

export function toPharmacistOrderView(raw: unknown, imageUris: string[] = []): PharmacistOrderView {
  const o = obj(raw) ?? {};
  const lines = arr(o.lines).flatMap((l) => toQuoteLine(l) ?? []);
  const quote = toQuote(o, lines);
  const q = obj(o.quote);
  const patient = obj(o.patient) ?? {};
  const beneficiary = obj(o.beneficiary) ?? {};
  const member = obj(o.member) ?? {};
  const insurer = obj(o.insurer);
  const rx = obj(o.prescription);
  const kind = str(o.kind) === 'DIRECT' ? OrderKind.DIRECT : OrderKind.ORDONNANCE;
  const coverageRateBps = int(
    num(o.coverageRateBps) ?? num(beneficiary.coverageRateBps) ?? num(patient.coverageRateBps) ?? 0,
  );
  const activeLines = arr(o.lines).map(obj).filter((l): l is Loose => !!l && l.refused !== true);

  return {
    role: 'pharmacist',
    id: publicOrderId(str(o.id) ?? ''),
    kind,
    fulfilment: str(o.fulfilment) === 'retrait' ? 'retrait' : 'livraison',
    status: toStatus(o.status),
    createdAt: toDate(o.createdAt) ?? new Date(),
    prescriptionImageUris: imageUris,
    prescribingClinic:
      rx && (str(rx.prescriberEstablishmentId) || str(rx.prescriberName))
        ? {
            id: str(rx.prescriberEstablishmentId) ?? 'inconnu',
            name: str(rx.prescriberEstablishmentName) ?? str(rx.prescriberEstablishmentId) ?? '',
            prescriberName: str(rx.prescriberName),
            prescribedOn: toDate(rx.issuedAt),
          }
        : undefined,
    attestation: toAttestation(o.attestation),
    requestedItems:
      kind === OrderKind.DIRECT
        ? arr(o.lines).flatMap((raw) => {
            const l = obj(raw);
            if (!l) return [];
            return [
              {
                catalogueItemId: str(l.catalogueItemId) ?? str(l.id) ?? '',
                label: str(l.name) ?? '',
                quantity: Math.max(1, int(l.quantity)),
                indicativeUnitPrice: gnf(int(l.unitPrice)),
                dispensingClass: DispensingClass.LIBRE,
              },
            ];
          })
        : undefined,
    patient: {
      fullName: str(patient.fullName) ?? str(beneficiary.fullName) ?? str(o.patientName) ?? '',
      dateOfBirth: toDate(patient.birthDate) ?? toDate(beneficiary.birthDate) ?? new Date('1900-01-01T00:00:00Z'),
      phone: str(patient.phone) ?? '',
      insurer: str(insurer?.name) ?? '',
      policyNumber: str(member.policyNumber) ?? str(patient.policyNumber) ?? '',
      memberNumber: str(member.memberNumber) ?? str(patient.memberNumber) ?? '',
      coverageRateBps,
      remainingCeiling: gnf(int(num(o.remainingCeiling) ?? num(member.remainingCeiling) ?? 0)),
    },
    formulary: toFormulary(o.formulary),
    quote,
    totals:
      quote && q
        ? {
            medicines: gnf(activeLines.reduce((s, l) => s + int(l.amount), 0)),
            patientShare: gnf(activeLines.reduce((s, l) => s + int(l.patientShare), 0)),
            insurerShare: gnf(int(q.insurerShare)),
            deliveryFee: quote.deliveryFee,
            patientPaysNow: gnf(int(q.patientShare)),
          }
        : undefined,
    respondBy: toDate(o.respondBy),
  };
}

/* ---------------------------------------------------------------- invoices */

const CLAIM: ReadonlySet<string> = new Set(['a_soumettre', 'soumise', 'validee', 'rejetee', 'payee']);

export function toInvoice(raw: unknown): Invoice | null {
  const i = obj(raw);
  const id = i && str(i.id);
  if (!i || !id) return null;
  const proof = obj(i.proof) ?? obj(i.handover) ?? {};
  const kind = str(proof.kind);
  const status = str(i.status) ?? 'soumise';
  const createdAt = toDate(i.createdAt) ?? new Date();
  return {
    id,
    orderId: publicOrderId(str(i.orderId) ?? id.replace(/^FAC-/, '')),
    insurerId: str(i.insurerId) ?? str(obj(i.insurer)?.id) ?? '',
    insurerName: str(i.insurerName) ?? str(obj(i.insurer)?.name) ?? '',
    memberNumber: str(i.memberNumber) ?? '',
    lines: arr(i.lines).flatMap((l) => toQuoteLine(l) ?? []),
    insurerShare: gnf(int(i.insurerShare)),
    patientShare: gnf(int(i.patientShare)),
    proof: {
      kind: kind === 'qr' || kind === 'otp' ? kind : 'scan_livraison',
      at: toDate(proof.at) ?? toDate(proof.scannedAt) ?? createdAt,
      by: str(proof.by) ?? str(proof.courierId) ?? '',
    },
    createdAt,
    status: (CLAIM.has(status) ? status : 'soumise') as ClaimStatus,
    submittedAt: toDate(i.submittedAt) ?? createdAt,
    decidedAt: toDate(i.decidedAt),
    paidAt: toDate(i.paidAt),
  };
}

/** The quote lines in the body `PUT /pharmacy/orders/:id/quote` expects. */
export function fromQuoteLines(lines: QuoteLine[]) {
  return {
    lines: lines.map((l) => ({
      catalogueItemId: l.catalogueItemId,
      name: l.label.slice(0, 160),
      quantity: l.quantity,
      unitPrice: l.unitPrice,
    })),
  };
}
