/**
 * The mock's database.
 *
 * This is the one place a *whole* order exists. `@doctoli/domain/dto` has no `Order`
 * type on purpose — no client may hold one — but the server does, and for now
 * this mock is the server. `toPharmacistView` is where the privacy rule is
 * actually enforced: it builds a smaller object rather than blanking fields on
 * a bigger one, which is the difference between a rule and a habit.
 *
 * Seeded with a morning's worth of realistic traffic so the counter has
 * something to be judged on: two prescriptions, one of them insured and
 * awaiting the clinic's attestation, one direct basket, one order already
 * paid and waiting for a courier, and one insured pickup order prepared and
 * waiting for its patient at the counter. It also holds the tiers-payant
 * invoices: one is submitted automatically whenever an insured order reaches
 * LIVRE, on top of a seeded history the insurer score is computed from.
 */

import { DispensingClass, type CatalogueItem } from '@doctoli/domain/catalogue';
import {
  AttestationStatus,
  OrderKind,
  publicOrderId,
  type ClinicAttestation,
  type PharmacistOrderView,
  type PharmacySummary,
  type PrescribingClinic,
  type PublicOrderId,
  type RequestedItem,
} from '@doctoli/domain/dto';
import { remainingCeiling as remainingOf } from '@doctoli/domain/coverage';
import { bps, gnf, ZERO, type Bps, type Gnf } from '@doctoli/domain/money';
import { assertTransitionFor, OrderStatus, type Fulfilment } from '@doctoli/domain/order';
import type { FormularyEntry } from '@doctoli/domain/pre-authorisation';
import { totalQuote, type Quote } from '@doctoli/domain/quote';

import { formularyFor } from '@doctoli/domain/demo-formulary';
import { INSURERS, lookupMember } from '@/api/mock/members';
import { buildInvoice, type HandoverProof, type Invoice } from '@/lib/invoice';

/**
 * The signed-in pharmacy. Same id, name and place as the patient app's network
 * seed (apps/patient/src/api/mock/network.ts), so a prescription the patient
 * sends to `est-pha-kaloum` is an order for this counter.
 */
export const PHARMACY: PharmacySummary = {
  id: 'est-pha-kaloum',
  name: 'Pharmacie Démo du Port',
  location: { latitude: 9.5142, longitude: -13.7061 },
  addressDescription: 'Boulevard du Commerce, Kaloum',
};

export const CLINICS: PrescribingClinic[] = [
  { id: 'cl-ambroise', name: 'Clinique Ambroise Paré' },
  { id: 'cl-pasteur', name: 'Polyclinique Pasteur' },
  { id: 'cl-donka', name: 'CHU Donka — Consultations externes' },
];

/* ------------------------------------------------------------- catalogue */

export const CATALOGUE: CatalogueItem[] = [
  {
    id: 'cat-para-500',
    label: 'Paracétamol 500mg — boîte de 20',
    activeIngredient: 'paracétamol',
    form: 'comprimé',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(12_000),
    inStock: true,
    shortIndication: 'Douleurs et fièvre',
  },
  {
    id: 'cat-ibu-400',
    label: 'Ibuprofène 400mg — boîte de 20',
    activeIngredient: 'ibuprofène',
    form: 'comprimé',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(18_000),
    inStock: true,
    shortIndication: 'Douleurs et inflammation',
  },
  {
    id: 'cat-sro',
    label: 'SRO — sachets de réhydratation (×10)',
    activeIngredient: 'sels de réhydratation orale',
    form: 'sachet',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(9_000),
    inStock: true,
    shortIndication: 'Diarrhée, déshydratation',
  },
  {
    id: 'cat-tdr-palu',
    label: 'Test rapide paludisme (TDR)',
    activeIngredient: 'test de diagnostic rapide',
    form: 'dispositif',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(25_000),
    inStock: true,
    shortIndication: 'Dépistage du paludisme à domicile',
  },
  {
    id: 'cat-vitc',
    label: 'Vitamine C 500mg — boîte de 20',
    activeIngredient: 'acide ascorbique',
    form: 'comprimé',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(8_000),
    inStock: false,
    shortIndication: 'Fatigue passagère',
  },
  {
    id: 'cat-betadine',
    label: 'Povidone iodée 10% — flacon 125ml',
    activeIngredient: 'povidone iodée',
    form: 'pommade',
    dispensingClass: DispensingClass.LIBRE,
    unitPrice: gnf(22_000),
    inStock: true,
    shortIndication: 'Antiseptique, plaies superficielles',
  },
  {
    id: 'cat-amox-500',
    label: 'Amoxicilline 500mg — boîte de 12',
    activeIngredient: 'amoxicilline',
    form: 'gélule',
    dispensingClass: DispensingClass.LISTE_I,
    unitPrice: gnf(45_000),
    inStock: true,
  },
  {
    id: 'cat-arte',
    label: 'Artéméther/Luméfantrine 20/120 — boîte de 24',
    activeIngredient: 'artéméther luméfantrine',
    form: 'comprimé',
    dispensingClass: DispensingClass.LISTE_I,
    unitPrice: gnf(38_000),
    inStock: true,
  },
  {
    id: 'cat-amlo',
    label: 'Amlodipine 5mg — boîte de 30',
    activeIngredient: 'amlodipine',
    form: 'comprimé',
    dispensingClass: DispensingClass.LISTE_I,
    unitPrice: gnf(52_000),
    inStock: true,
  },
  {
    id: 'cat-diaz',
    label: 'Diazépam 5mg — boîte de 20',
    activeIngredient: 'diazépam',
    form: 'comprimé',
    dispensingClass: DispensingClass.LISTE_II,
    unitPrice: gnf(30_000),
    inStock: true,
  },
];

export function catalogueItem(id: string): CatalogueItem | undefined {
  return CATALOGUE.find((item) => item.id === id);
}

/* ----------------------------------------------------------------- orders */

export type PrescriptionViewEvent = { staffName: string; viewedAt: Date };

/** The full internal order. Never leaves this module un-projected. */
export type OrderRecord = {
  id: PublicOrderId;
  kind: OrderKind;
  /** Collected at the counter, or brought by a courier. Decides the PREPARE exit. */
  fulfilment: Fulfilment;
  status: OrderStatus;
  createdAt: Date;
  pharmacyId: string;
  prescriptionImageUris: string[];
  prescribingClinic?: PrescribingClinic;
  attestation: ClinicAttestation;
  requestedItems?: RequestedItem[];
  patient: {
    fullName: string;
    dateOfBirth: Date;
    phone: string;
    insurerName?: string;
    policyNumber?: string;
    memberNumber?: string;
    /** The insurer the invoice goes to, e.g. `ins-mdc`. */
    insurerId?: string;
    /** Registry ids (`mem-<memberNumber>`, `<memberNumber>-<n>`): whose QR may collect it. */
    memberId?: string;
    beneficiaryId?: string;
  };
  /** The eligibility snapshot taken at submission. Zero when uninsured. */
  coverageRate: Bps;
  /**
   * What was left of the member's annual ceiling at submission. Zero when
   * uninsured. Caps the quote and the invoice, line by line.
   */
  remainingCeiling: Gnf;
  /** The insurer's formulary at submission; empty when uninsured. */
  formulary: FormularyEntry[];
  quote?: Quote;
  respondBy?: Date;
  payment?: { reference: string; amount: Gnf; confirmedAt: Date };
  courier?: { firstName: string; vehicle: string; code: string };
  /** Proof the medicines reached the patient: counter QR/OTP or doorstep scan. */
  handover?: HandoverProof;
  prescriptionViews: PrescriptionViewEvent[];
};

const orders = new Map<PublicOrderId, OrderRecord>();
const subscribers = new Set<() => void>();
let sequence = 4416;

export function nextOrderId(): PublicOrderId {
  return publicOrderId(`DOC-${++sequence}`);
}

export function notify(): void {
  subscribers.forEach((fn) => fn());
}

export function subscribe(fn: () => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function putOrder(record: OrderRecord): void {
  orders.set(record.id, record);
  notify();
}

export function getOrder(id: PublicOrderId): OrderRecord {
  const record = orders.get(id);
  if (!record) throw new Error(`Unknown order ${id}`);
  return record;
}

export function allOrders(): OrderRecord[] {
  return [...orders.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function updateOrder(
  id: PublicOrderId,
  fn: (record: OrderRecord) => OrderRecord,
): OrderRecord {
  const updated = fn(getOrder(id));
  orders.set(id, updated);
  notify();
  return updated;
}

/**
 * Moves an order, refusing any transition the state machine does not allow
 * for this order's fulfilment: a pickup order can never leave with a courier,
 * and a delivery order can never be completed across the counter.
 *
 * Reaching LIVRE is what submits the tiers-payant invoice, whichever way the
 * order got there, so no screen can deliver an insured order and forget to bill.
 */
export function transition(id: PublicOrderId, to: OrderStatus): OrderRecord {
  const record = getOrder(id);
  assertTransitionFor(record.fulfilment, record.status, to);
  const moved = updateOrder(id, (current) => ({ ...current, status: to }));
  if (to === OrderStatus.LIVRE) submitInvoice(moved);
  return moved;
}

/* --------------------------------------------------------------- invoices */

const invoices = new Map<string, Invoice>();

function submitInvoice(record: OrderRecord): void {
  const invoice = buildInvoice({
    id: record.id,
    kind: record.kind,
    coverageRate: record.coverageRate,
    insurerId: record.patient.insurerId,
    insurerName: record.patient.insurerName,
    memberNumber: record.patient.memberNumber,
    quote: record.quote,
    remainingCeiling: record.remainingCeiling,
    handover: record.handover,
  });
  if (!invoice || invoices.has(invoice.id)) return;
  invoices.set(invoice.id, invoice);
  notify();
}

/** Newest first. */
export function allInvoices(): Invoice[] {
  return [...invoices.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Checkpoint 2 as the courier app reports it: the patient's QR was scanned at
 * the door. Stands in for the dispatch service's callback.
 */
export function confirmDelivery(id: PublicOrderId, courierName: string): OrderRecord {
  const record = getOrder(id);
  // A pickup order reaches LIVRE only through a valid QR or OTP at the counter
  // (handOverRetrait); this courier callback must never be a back door to it.
  if (record.fulfilment !== 'livraison' || record.status !== OrderStatus.EN_COURS_DE_LIVRAISON) {
    throw new Error(`Livraison impossible pour la commande ${id} : elle n'est pas en cours de livraison.`);
  }
  assertTransitionFor(record.fulfilment, record.status, OrderStatus.LIVRE);
  updateOrder(id, (current) => ({
    ...current,
    handover: { kind: 'scan_livraison', at: new Date(), by: courierName },
  }));
  return transition(id, OrderStatus.LIVRE);
}

let currentStaffName = 'Préparateur';

export function setCurrentStaff(name: string): void {
  currentStaffName = name;
}

export function getCurrentStaff(): string {
  return currentStaffName;
}

/* ------------------------------------------------------- role projection */

export function toPharmacistView(record: OrderRecord): PharmacistOrderView {
  return {
    role: 'pharmacist',
    id: record.id,
    kind: record.kind,
    fulfilment: record.fulfilment,
    status: record.status,
    createdAt: record.createdAt,
    prescriptionImageUris: record.prescriptionImageUris,
    prescribingClinic: record.prescribingClinic,
    attestation: record.attestation,
    requestedItems: record.requestedItems,
    patient: {
      fullName: record.patient.fullName,
      dateOfBirth: record.patient.dateOfBirth,
      phone: record.patient.phone,
      insurer: record.patient.insurerName ?? '',
      policyNumber: record.patient.policyNumber ?? '',
      memberNumber: record.patient.memberNumber ?? '',
      coverageRateBps: record.coverageRate,
      remainingCeiling: record.remainingCeiling,
    },
    formulary: record.formulary,
    quote: record.quote,
    // Capped by the ceiling snapshot exactly as the invoice will be.
    totals: record.quote ? totalQuote(record.quote, { remaining: record.remainingCeiling }) : undefined,
    respondBy: record.respondBy,
  };
}

/* -------------------------------------------------------------- seed data */

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const minutesAhead = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const noAttestation: ClinicAttestation = { status: AttestationStatus.NON_REQUISE };

/** The coverage snapshot an insured order takes at submission, from the registry. */
function coverageSnapshot(memberId: string, insurerId: string) {
  const member = lookupMember(memberId);
  return {
    remainingCeiling: member ? remainingOf(member) : ZERO,
    formulary: formularyFor(insurerId),
  };
}

const uninsured = { remainingCeiling: ZERO, formulary: [] as FormularyEntry[] };

function seed() {
  if (orders.size > 0) return;

  putOrder({
    id: publicOrderId('DOC-4417'),
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE,
    createdAt: minutesAgo(6),
    pharmacyId: PHARMACY.id,
    prescriptionImageUris: ['https://images.unsplash.com/photo-1583912267550-d6c2ac3196c0?w=900'],
    prescribingClinic: {
      id: 'cl-ambroise',
      name: 'Clinique Ambroise Paré',
      prescriberName: 'Dr. Jean Claude Kolie',
      prescribedOn: minutesAgo(180),
    },
    attestation: { status: AttestationStatus.EN_ATTENTE, requestedAt: minutesAgo(5) },
    patient: {
      fullName: 'Mamadou Saliou Diallo',
      dateOfBirth: new Date('1991-04-12'),
      phone: '622334455',
      insurerName: INSURERS['ins-mdc'],
      policyNumber: 'MDC-2026-00417',
      memberNumber: 'MDC-2026-00417',
      insurerId: 'ins-mdc',
      memberId: 'mem-MDC-2026-00417',
      beneficiaryId: 'MDC-2026-00417-1',
    },
    coverageRate: bps(8000),
    ...coverageSnapshot('mem-MDC-2026-00417', 'ins-mdc'),
    respondBy: minutesAhead(24),
    prescriptionViews: [],
  });

  putOrder({
    id: publicOrderId('DOC-4418'),
    kind: OrderKind.DIRECT,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE,
    createdAt: minutesAgo(3),
    pharmacyId: PHARMACY.id,
    prescriptionImageUris: [],
    attestation: noAttestation,
    requestedItems: [
      {
        catalogueItemId: 'cat-para-500',
        label: 'Paracétamol 500mg — boîte de 20',
        quantity: 2,
        indicativeUnitPrice: gnf(12_000),
        dispensingClass: DispensingClass.LIBRE,
      },
      {
        catalogueItemId: 'cat-tdr-palu',
        label: 'Test rapide paludisme (TDR)',
        quantity: 1,
        indicativeUnitPrice: gnf(25_000),
        dispensingClass: DispensingClass.LIBRE,
      },
      {
        catalogueItemId: 'cat-vitc',
        label: 'Vitamine C 500mg — boîte de 20',
        quantity: 1,
        indicativeUnitPrice: gnf(8_000),
        dispensingClass: DispensingClass.LIBRE,
      },
    ],
    patient: {
      fullName: 'Aliou Diallo',
      dateOfBirth: new Date('1986-11-02'),
      phone: '628901122',
    },
    // Direct orders are always paid in full: no prescription, no claim.
    coverageRate: bps(0),
    ...uninsured,
    respondBy: minutesAhead(27),
    prescriptionViews: [],
  });

  putOrder({
    id: publicOrderId('DOC-4419'),
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE,
    createdAt: minutesAgo(21),
    pharmacyId: PHARMACY.id,
    prescriptionImageUris: ['https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=900'],
    prescribingClinic: { id: 'cl-donka', name: 'CHU Donka — Consultations externes' },
    attestation: noAttestation,
    patient: {
      fullName: 'Ansoumane Djiguinee',
      dateOfBirth: new Date('1974-07-30'),
      phone: '664551200',
    },
    coverageRate: bps(0),
    ...uninsured,
    respondBy: minutesAhead(9),
    prescriptionViews: [{ staffName: 'Préparateur', viewedAt: minutesAgo(19) }],
  });

  const paidQuote: Quote = {
    lines: [
      {
        id: 'l1',
        label: 'Amoxicilline 500mg — boîte de 12',
        quantity: 1,
        unitPrice: gnf(45_000),
        coverageRate: bps(7000),
      },
      {
        id: 'l2',
        label: 'Paracétamol 500mg — boîte de 20',
        quantity: 2,
        unitPrice: gnf(12_000),
        coverageRate: bps(7000),
      },
    ],
    deliveryFee: gnf(15_000),
    expiresAt: minutesAhead(40),
    lockedAt: minutesAgo(8),
  };

  putOrder({
    id: publicOrderId('DOC-4420'),
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE,
    createdAt: minutesAgo(52),
    pharmacyId: PHARMACY.id,
    prescriptionImageUris: ['https://images.unsplash.com/photo-1585435557343-3b092031a831?w=900'],
    prescribingClinic: {
      id: 'cl-pasteur',
      name: 'Polyclinique Pasteur',
      prescriberName: 'Dr. Ansoumane Djiguinee',
    },
    attestation: {
      status: AttestationStatus.CONFIRMEE,
      requestedAt: minutesAgo(50),
      decidedAt: minutesAgo(44),
      decidedBy: 'Dr. Ansoumane Djiguinee',
    },
    patient: {
      fullName: 'Sekou Keita',
      dateOfBirth: new Date('1968-02-19'),
      phone: '621004488',
      insurerName: INSURERS['ins-adk'],
      policyNumber: 'ADK-2026-00128',
      memberNumber: 'ADK-2026-00128',
      insurerId: 'ins-adk',
      memberId: 'mem-ADK-2026-00128',
      beneficiaryId: 'ADK-2026-00128-0',
    },
    coverageRate: bps(7000),
    ...coverageSnapshot('mem-ADK-2026-00128', 'ins-adk'),
    quote: paidQuote,
    // Patient share at 70 %: 20 700 GNF of medicines + 15 000 GNF delivery.
    payment: { reference: 'OM-99120', amount: gnf(35_700), confirmedAt: minutesAgo(6) },
    prescriptionViews: [{ staffName: 'Préparateur', viewedAt: minutesAgo(48) }],
  });

  // Insured pickup order, paid and bagged, waiting for Diaby Ibrahim at the
  // counter. It reaches LIVRE only through his member QR or his 6-digit code.
  const retraitQuote: Quote = {
    lines: [
      {
        id: 'l1',
        label: 'Artéméther/Luméfantrine 20/120 — boîte de 24',
        quantity: 1,
        unitPrice: gnf(38_000),
        coverageRate: bps(8000),
      },
      {
        id: 'l2',
        label: 'Paracétamol 500mg — boîte de 20',
        quantity: 1,
        unitPrice: gnf(12_000),
        coverageRate: bps(8000),
      },
    ],
    // Collected at the counter: no courier, no delivery fee.
    deliveryFee: gnf(0),
    expiresAt: minutesAhead(30),
    lockedAt: minutesAgo(35),
  };

  putOrder({
    id: publicOrderId('DOC-4421'),
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'retrait',
    status: OrderStatus.PREPARE,
    createdAt: minutesAgo(70),
    pharmacyId: PHARMACY.id,
    prescriptionImageUris: ['https://images.unsplash.com/photo-1583912267550-d6c2ac3196c0?w=900'],
    prescribingClinic: {
      id: 'cl-ambroise',
      name: 'Clinique Ambroise Paré',
      prescriberName: 'Dr. Jean Claude Kolie',
    },
    attestation: {
      status: AttestationStatus.CONFIRMEE,
      requestedAt: minutesAgo(68),
      decidedAt: minutesAgo(60),
      decidedBy: 'Dr. Jean Claude Kolie',
    },
    patient: {
      fullName: 'Diaby Ibrahim',
      dateOfBirth: new Date('1990-05-14'),
      phone: '622000417',
      insurerName: INSURERS['ins-mdc'],
      policyNumber: 'MDC-2026-00417',
      memberNumber: 'MDC-2026-00417',
      insurerId: 'ins-mdc',
      memberId: 'mem-MDC-2026-00417',
      beneficiaryId: 'MDC-2026-00417-0',
    },
    coverageRate: bps(8000),
    ...coverageSnapshot('mem-MDC-2026-00417', 'ins-mdc'),
    quote: retraitQuote,
    // The patient's 20 % of 50 000 GNF; the insurer owes the other 40 000 GNF.
    payment: { reference: 'OM-99187', amount: gnf(10_000), confirmedAt: minutesAgo(34) },
    prescriptionViews: [{ staffName: 'Préparateur', viewedAt: minutesAgo(66) }],
  });

  seedInvoices();
}

/* ------------------------------------------------------- invoice history */

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

type InvoiceSeed = {
  order: string;
  insurerId: 'ins-mdc' | 'ins-adk';
  label: string;
  unitPrice: number;
  quantity: number;
  proof: HandoverProof['kind'];
  /** Days ago. */
  submitted: number;
  decided?: number;
  paid?: number;
  rejected?: boolean;
};

/**
 * Past claims, so the "Fiabilité des assureurs" card has something to say on
 * day one. Mutuelle Démo Conakry paid in 10, 14 and 13,5 days (12,5 j on
 * average) and rejected one of five decided claims; Assurance Démo Kaloum took
 * 21 and 23 days and rejected two of five.
 */
const INVOICE_SEEDS: InvoiceSeed[] = [
  { order: 'DOC-4380', insurerId: 'ins-mdc', label: 'Amoxicilline 500mg — boîte de 12', unitPrice: 45_000, quantity: 1, proof: 'scan_livraison', submitted: 40, decided: 33, paid: 30 },
  { order: 'DOC-4383', insurerId: 'ins-adk', label: 'Amlodipine 5mg — boîte de 30', unitPrice: 52_000, quantity: 2, proof: 'otp', submitted: 45, decided: 30, paid: 24 },
  { order: 'DOC-4386', insurerId: 'ins-mdc', label: 'Artéméther/Luméfantrine 20/120 — boîte de 24', unitPrice: 38_000, quantity: 1, proof: 'qr', submitted: 35, decided: 27, paid: 21 },
  { order: 'DOC-4391', insurerId: 'ins-mdc', label: 'Amlodipine 5mg — boîte de 30', unitPrice: 52_000, quantity: 1, proof: 'scan_livraison', submitted: 30, decided: 22, paid: 16.5 },
  { order: 'DOC-4394', insurerId: 'ins-adk', label: 'Amoxicilline 500mg — boîte de 12', unitPrice: 45_000, quantity: 1, proof: 'scan_livraison', submitted: 38, decided: 25, paid: 15 },
  { order: 'DOC-4398', insurerId: 'ins-mdc', label: 'Ibuprofène 400mg — boîte de 20', unitPrice: 18_000, quantity: 2, proof: 'otp', submitted: 20, decided: 12, rejected: true },
  { order: 'DOC-4399', insurerId: 'ins-adk', label: 'Diazépam 5mg — boîte de 20', unitPrice: 30_000, quantity: 1, proof: 'qr', submitted: 22, decided: 9, rejected: true },
  { order: 'DOC-4402', insurerId: 'ins-adk', label: 'Paracétamol 500mg — boîte de 20', unitPrice: 12_000, quantity: 3, proof: 'scan_livraison', submitted: 18, decided: 6, rejected: true },
  { order: 'DOC-4405', insurerId: 'ins-mdc', label: 'Amoxicilline 500mg — boîte de 12', unitPrice: 45_000, quantity: 2, proof: 'qr', submitted: 9, decided: 3 },
  { order: 'DOC-4408', insurerId: 'ins-adk', label: 'Artéméther/Luméfantrine 20/120 — boîte de 24', unitPrice: 38_000, quantity: 1, proof: 'otp', submitted: 11, decided: 2 },
  { order: 'DOC-4410', insurerId: 'ins-mdc', label: 'Amlodipine 5mg — boîte de 30', unitPrice: 52_000, quantity: 1, proof: 'scan_livraison', submitted: 2 },
  { order: 'DOC-4412', insurerId: 'ins-adk', label: 'Amoxicilline 500mg — boîte de 12', unitPrice: 45_000, quantity: 1, proof: 'qr', submitted: 1 },
];

const SEED_MEMBER = {
  'ins-mdc': { memberNumber: 'MDC-2026-00417', rate: bps(8000) },
  'ins-adk': { memberNumber: 'ADK-2026-00128', rate: bps(7000) },
} as const;

function seedInvoices() {
  for (const entry of INVOICE_SEEDS) {
    const { memberNumber, rate } = SEED_MEMBER[entry.insurerId];
    const submittedAt = daysAgo(entry.submitted);
    const invoice = buildInvoice(
      {
        id: publicOrderId(entry.order),
        kind: OrderKind.ORDONNANCE,
        coverageRate: rate,
        insurerId: entry.insurerId,
        insurerName: INSURERS[entry.insurerId],
        memberNumber,
        // Past claims, each well inside the 2 000 000 GNF annual ceiling.
        remainingCeiling: gnf(2_000_000),
        quote: {
          lines: [
            {
              id: 'l1',
              label: entry.label,
              quantity: entry.quantity,
              unitPrice: gnf(entry.unitPrice),
              coverageRate: rate,
            },
          ],
          deliveryFee: gnf(0),
          expiresAt: submittedAt,
          lockedAt: submittedAt,
        },
        // A counter proof is checked by the pharmacist; a doorstep scan by a courier.
        handover: {
          kind: entry.proof,
          at: submittedAt,
          by: entry.proof === 'scan_livraison' ? 'Jean Claude Kolie' : 'Ansoumane Djiguinee',
        },
      },
      submittedAt,
    );
    if (!invoice) continue;
    const status =
      entry.paid !== undefined
        ? 'payee'
        : entry.rejected
          ? 'rejetee'
          : entry.decided !== undefined
            ? 'validee'
            : 'soumise';
    invoices.set(invoice.id, {
      ...invoice,
      status,
      decidedAt: entry.decided !== undefined ? daysAgo(entry.decided) : undefined,
      paidAt: entry.paid !== undefined ? daysAgo(entry.paid) : undefined,
    });
  }
}

seed();
