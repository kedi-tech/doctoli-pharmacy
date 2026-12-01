/**
 * The counter mock is the server for now, so the retrait rules are checked
 * here rather than only in the screen: a UI that forgets a check must still
 * be refused.
 */
import { describe, expect, it } from 'vitest';
import { publicOrderId } from '@doctoli/domain/dto';
import { OrderStatus } from '@doctoli/domain/order';
import { retraitCode } from '@doctoli/domain/retrait-code';

import { mockPharmacistApi as api } from '@/api/mock/pharmacist';
import { allInvoices, getOrder, PHARMACY, putOrder, transition } from '@/api/mock/store';

const RETRAIT = publicOrderId('DOC-4421');
const LIVRAISON = publicOrderId('DOC-4420');

describe('pharmacy identity', () => {
  it('is the network pharmacy the patient app orders from', () => {
    expect(PHARMACY.id).toBe('est-pha-kaloum');
    expect(PHARMACY.name).toBe('Pharmacie Démo du Port');
  });
});

describe('handOverRetrait', () => {
  it('refuses a delivery order, even with that order’s own code', async () => {
    const result = await api.handOverRetrait(LIVRAISON, { kind: 'otp', code: retraitCode(LIVRAISON) });
    expect(result.ok).toBe(false);
    expect(getOrder(LIVRAISON).status).not.toBe(OrderStatus.LIVRE);
  });

  it('refuses a wrong code and leaves the order prepared', async () => {
    const result = await api.handOverRetrait(RETRAIT, { kind: 'otp', code: '000000' });
    expect(result).toEqual({ ok: false, message: 'Code incorrect.' });
    expect(getOrder(RETRAIT).status).toBe(OrderStatus.PREPARE);
    expect(getOrder(RETRAIT).handover).toBeUndefined();
  });
});

describe('handOverToCourier', () => {
  it('refuses a pickup order: it must not leave with a courier', async () => {
    const result = await api.handOverToCourier(RETRAIT, 'CRS-4412');
    expect(result).toEqual({ ok: false, reason: 'retrait_order' });
    expect(getOrder(RETRAIT).status).toBe(OrderStatus.PREPARE);
  });

  it('cannot be bypassed through the store’s own transition either', () => {
    expect(() => transition(RETRAIT, OrderStatus.EN_COURS_DE_LIVRAISON)).toThrow();
  });
});

describe('a successful retrait', () => {
  it('moves the order to LIVRE, records the proof and submits the invoice', async () => {
    const before = allInvoices().length;
    const result = await api.handOverRetrait(RETRAIT, { kind: 'otp', code: retraitCode(RETRAIT) });
    expect(result.ok).toBe(true);

    const record = getOrder(RETRAIT);
    expect(record.status).toBe(OrderStatus.LIVRE);
    expect(record.handover?.kind).toBe('otp');
    expect(record.handover?.by).toBeTruthy();

    const invoices = await api.listInvoices();
    expect(invoices).toHaveLength(before + 1);
    const invoice = invoices.find((i) => i.orderId === RETRAIT)!;
    expect(invoice.id).toBe('FAC-DOC-4421');
    expect(invoice.status).toBe('soumise');
    expect(invoice.insurerId).toBe('ins-mdc');
    expect(invoice.proof.kind).toBe('otp');
  });

  it('cannot hand the same order over twice', async () => {
    const result = await api.handOverRetrait(RETRAIT, { kind: 'otp', code: retraitCode(RETRAIT) });
    expect(result.ok).toBe(false);
  });
});

describe('a completed delivery', () => {
  it('also submits the invoice, carrying the courier’s scan as proof', async () => {
    const base = getOrder(LIVRAISON);
    const id = publicOrderId('DOC-9001');
    putOrder({ ...base, id, status: OrderStatus.EN_COURS_DE_LIVRAISON, prescriptionViews: [] });
    const { confirmDelivery } = await import('@/api/mock/store');
    confirmDelivery(id, 'Jean Claude Kolie');
    expect(getOrder(id).status).toBe(OrderStatus.LIVRE);
    const invoice = allInvoices().find((i) => i.orderId === id)!;
    expect(invoice.proof).toMatchObject({ kind: 'scan_livraison', by: 'Jean Claude Kolie' });
  });
});

describe('confirmDelivery is not a back door to LIVRE', () => {
  it('refuses a pickup order and leaves it prepared, without proof or invoice', async () => {
    const { confirmDelivery } = await import('@/api/mock/store');
    const id = publicOrderId('DOC-9002');
    putOrder({ ...getOrder(RETRAIT), id, status: OrderStatus.PREPARE, handover: undefined, prescriptionViews: [] });
    const before = allInvoices().length;
    expect(() => confirmDelivery(id, 'Jean Claude Kolie')).toThrow();
    expect(getOrder(id).status).toBe(OrderStatus.PREPARE);
    expect(getOrder(id).handover).toBeUndefined();
    expect(allInvoices()).toHaveLength(before);
    expect(allInvoices().some((i) => i.orderId === id)).toBe(false);
  });

  it('refuses a delivery order that has not left the pharmacy yet', async () => {
    const { confirmDelivery } = await import('@/api/mock/store');
    const id = publicOrderId('DOC-9003');
    putOrder({ ...getOrder(LIVRAISON), id, status: OrderStatus.PREPARE, handover: undefined, prescriptionViews: [] });
    expect(() => confirmDelivery(id, 'Jean Claude Kolie')).toThrow();
    expect(getOrder(id).status).toBe(OrderStatus.PREPARE);
    expect(getOrder(id).handover).toBeUndefined();
  });
});

describe('seeded invoice history', () => {
  it('covers both demo insurers and every settled status', () => {
    const seeded = allInvoices();
    expect(seeded.length).toBeGreaterThanOrEqual(6);
    expect(new Set(seeded.map((i) => i.insurerId))).toEqual(new Set(['ins-mdc', 'ins-adk']));
    for (const status of ['soumise', 'validee', 'rejetee', 'payee'] as const) {
      expect(seeded.some((i) => i.status === status)).toBe(true);
    }
    for (const paid of seeded.filter((i) => i.status === 'payee')) {
      expect(paid.paidAt!.getTime()).toBeGreaterThan(paid.submittedAt.getTime());
    }
  });
});
