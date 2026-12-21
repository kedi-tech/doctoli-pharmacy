/**
 * The counter's half of the mock API.
 *
 * The rules that matter live here rather than in the screens: preparation is
 * gated on confirmed payment, a direct basket is re-checked against the
 * dispensing classes before it can be confirmed, and a prescription the clinic
 * has explicitly disowned cannot be dispensed on the insured path. A screen
 * that forgets to check still cannot get any of these wrong.
 */

import type { HandoverResult, PharmacistApi } from '@doctoli/domain/contract';
import { lookupMember } from '@/api/mock/members';
import {
  allInvoices,
  allOrders,
  CATALOGUE,
  catalogueItem,
  confirmDelivery,
  getCurrentStaff,
  getOrder,
  PHARMACY,
  toPharmacistView,
  transition,
  updateOrder,
} from '@/api/mock/store';
import { assertDirectOrderable, type CatalogueItem } from '@doctoli/domain/catalogue';
import { AttestationStatus, OrderKind, type PharmacistOrderView, type PublicOrderId } from '@doctoli/domain/dto';
import type { MedicineDraft, MedicineProposal } from '@doctoli/domain/medicine-proposal';
import { gnf } from '@doctoli/domain/money';
import { assertTransitionFor, OrderStatus } from '@doctoli/domain/order';
import { isBlockedOnInsurer, type Quote, type QuoteLine } from '@doctoli/domain/quote';
import { CounterStatus } from '@doctoli/domain/counter-session';
import { UserFacingError } from '@/lib/errors';
import type { Invoice } from '@/lib/invoice';
import { verifyRetrait, type RetraitAttempt } from '@/lib/retrait';

export type RetraitResult =
  | { ok: true; order: PharmacistOrderView }
  | { ok: false; message: string };

/**
 * The counter's API: the shared contract plus the pickup handover and the
 * tiers-payant invoices, which only this app uses so far.
 */
export type CounterApi = PharmacistApi & {
  /**
   * Hands a pickup order to the patient at the counter, against their member
   * QR or the order's 6-digit code. The only way a retrait order reaches LIVRE.
   */
  handOverRetrait(id: PublicOrderId, attempt: RetraitAttempt): Promise<RetraitResult>;
  /** This pharmacy's invoices to insurers, newest first. */
  listInvoices(): Promise<Invoice[]>;
  /** Counts the shelf. Zero also takes the item off sale. */
  setQuantity(id: CatalogueItem['id'], quantity: number): Promise<CatalogueItem[]>;
  /** This pharmacy's proposals, newest first. */
  listProposals(): Promise<MedicineProposal[]>;
  /** Asks governance to add a medicine missing from the shared catalogue. */
  proposeMedicine(draft: MedicineDraft): Promise<MedicineProposal[]>;
};

/** How long the simulated courier takes from the counter to the patient's door. */
const SIMULATED_DELIVERY_MS = 45_000;

/** How long a sent quote stays honourable before the order expires. */
const QUOTE_TTL_MS = 60 * 60 * 1000;

/** Charged to the patient in full; insurers do not reimburse delivery. */
const DELIVERY_FEE = gnf(15_000);

let counterStatus: CounterStatus = CounterStatus.OUVERTE;
let catalogue: CatalogueItem[] = [...CATALOGUE];
let proposals: MedicineProposal[] = [];

/** The courier codes this pharmacy will accept today. Mock stand-in for the
 *  dispatch service's rota. */
const COURIER_CODES = new Set(['CRS-4412', 'CRS-8890', 'CRS-2077']);

function writeQuote(id: Parameters<PharmacistApi['getOrder']>[0], lines: QuoteLine[]) {
  return updateOrder(id, (current) => {
    const quote: Quote = current.quote
      ? { ...current.quote, lines }
      : { lines, deliveryFee: DELIVERY_FEE, expiresAt: new Date(Date.now() + QUOTE_TTL_MS) };
    return { ...current, quote };
  });
}

export const mockPharmacistApi: CounterApi = {
  async listQueue() {
    return allOrders()
      .filter((record) => record.pharmacyId === PHARMACY.id)
      .filter((record) => record.status !== OrderStatus.ANNULEE_PATIENT)
      .map(toPharmacistView);
  },

  async getOrder(id) {
    return toPharmacistView(getOrder(id));
  },

  async recordPrescriptionView(id) {
    // Every look at a prescription image is attributable and visible to the
    // patient. Appending rather than replacing is the whole point.
    updateOrder(id, (record) => ({
      ...record,
      prescriptionViews: [
        ...record.prescriptionViews,
        { staffName: getCurrentStaff(), viewedAt: new Date() },
      ],
    }));
  },

  async saveQuoteLines(id, lines) {
    return toPharmacistView(writeQuote(id, lines));
  },

  async sendQuote(id) {
    const record = getOrder(id);
    if (!record.quote || record.quote.lines.length === 0) {
      throw new UserFacingError('Le devis est vide');
    }
    if (record.attestation.status === AttestationStatus.REFUSEE && record.coverageRate > 0) {
      // The clinic says it never wrote this prescription. Sending a covered
      // quote anyway would put a forged claim in front of an insurer under
      // this pharmacy's licence number.
      throw new UserFacingError('La clinique a refusé l’attestation : impossible de facturer l’assurance');
    }

    // A line needing accord préalable parks the order with the insurer rather
    // than putting a price in front of the patient that may not hold.
    const next = isBlockedOnInsurer(record.quote)
      ? OrderStatus.EN_ATTENTE_ACCORD
      : OrderStatus.EN_ATTENTE;

    updateOrder(id, (current) => ({
      ...current,
      quote: current.quote
        ? { ...current.quote, expiresAt: new Date(Date.now() + QUOTE_TTL_MS) }
        : undefined,
      respondBy: undefined,
    }));

    if (next !== getOrder(id).status) transition(id, next);
    return toPharmacistView(getOrder(id));
  },

  async confirmDirectOrder(id, lines) {
    const record = getOrder(id);
    if (record.kind !== OrderKind.DIRECT) {
      throw new UserFacingError('Cette commande n’est pas une commande directe');
    }

    // Re-check every line against the catalogue. The patient app already
    // refuses to add a listed medicine to a basket, but "the client checked"
    // is not a guarantee the server may rely on.
    for (const line of lines) {
      const item = catalogue.find((candidate) => candidate.label === line.label);
      if (item) assertDirectOrderable(item);
    }

    writeQuote(id, lines);
    updateOrder(id, (current) => ({
      ...current,
      quote: current.quote
        ? { ...current.quote, expiresAt: new Date(Date.now() + QUOTE_TTL_MS) }
        : undefined,
      respondBy: undefined,
    }));
    return toPharmacistView(getOrder(id));
  },

  async rejectOrder(id, _reason) {
    return toPharmacistView(transition(id, OrderStatus.REJETEE_PHARMACIE));
  },

  async requestAttestation(id) {
    const record = updateOrder(id, (current) => ({
      ...current,
      attestation: { status: AttestationStatus.EN_ATTENTE, requestedAt: new Date() },
    }));
    return toPharmacistView(record);
  },

  async markPrepared(id) {
    const record = getOrder(id);
    if (!record.payment) {
      // Preparation is gated on confirmed payment, not on the pharmacist's
      // patience: the funds sit in escrow before any stock is committed.
      throw new UserFacingError('Paiement non confirmé');
    }
    return toPharmacistView(transition(id, OrderStatus.PREPARE));
  },

  async handOverToCourier(id, courierCode): Promise<HandoverResult> {
    const code = courierCode.trim().toUpperCase();
    if (!COURIER_CODES.has(code)) return { ok: false, reason: 'unknown_code' };

    const record = getOrder(id);
    // Checked before anything else about the order: a pickup bag handed to a
    // courier would reach LIVRE without the patient ever showing up.
    if (record.fulfilment !== 'livraison') return { ok: false, reason: 'retrait_order' };
    if (record.status !== OrderStatus.PREPARE) return { ok: false, reason: 'not_prepared' };

    updateOrder(id, (current) => ({
      ...current,
      courier: { firstName: 'Jean Claude', vehicle: 'Moto', code },
    }));
    const moved = transition(id, OrderStatus.EN_COURS_DE_LIVRAISON);

    // Stand-in for the courier app's checkpoint 2: the patient's QR is
    // scanned at the door, the order reaches LIVRE and its invoice goes out.
    setTimeout(() => {
      if (getOrder(id).status === OrderStatus.EN_COURS_DE_LIVRAISON) {
        confirmDelivery(id, 'Jean Claude Kolie');
      }
    }, SIMULATED_DELIVERY_MS);

    return { ok: true, order: toPharmacistView(moved) };
  },

  async handOverRetrait(id, attempt) {
    const record = getOrder(id);
    const check = verifyRetrait(
      {
        id: record.id,
        fulfilment: record.fulfilment,
        status: record.status,
        memberId: record.patient.memberId,
        beneficiaryId: record.patient.beneficiaryId,
      },
      attempt,
      Date.now(),
      lookupMember,
    );
    if (!check.ok) return check;

    // The state machine has the last word: PREPARE → LIVRE exists for a
    // pickup order and for nothing else.
    assertTransitionFor('retrait', record.status, OrderStatus.LIVRE);
    updateOrder(id, (current) => ({
      ...current,
      handover: { kind: check.kind, at: new Date(), by: getCurrentStaff() },
    }));
    return { ok: true, order: toPharmacistView(transition(id, OrderStatus.LIVRE)) };
  },

  async listInvoices() {
    return allInvoices();
  },

  async listCatalogue() {
    return catalogue;
  },

  async setStock(id, inStock) {
    catalogue = catalogue.map((item) => (item.id === id ? { ...item, inStock } : item));
    return catalogue;
  },

  async setQuantity(id, quantity) {
    catalogue = catalogue.map((item) => (item.id === id ? { ...item, quantity, inStock: quantity > 0 } : item));
    return catalogue;
  },

  async listProposals() {
    return proposals;
  },

  async proposeMedicine(draft) {
    proposals = [{ ...draft, id: `prop-${Date.now()}`, status: 'en_attente', createdAt: new Date() }, ...proposals];
    return proposals;
  },

  async setPrice(id, unitPrice) {
    catalogue = catalogue.map((item) => (item.id === id ? { ...item, unitPrice } : item));
    return catalogue;
  },

  async setCounterStatus(status) {
    counterStatus = status;
  },

  async getCounterStatus() {
    return counterStatus;
  },
};

export { catalogueItem };
