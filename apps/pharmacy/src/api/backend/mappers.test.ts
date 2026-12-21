import { describe, expect, it } from 'vitest';

import { fromQuoteLines, toCatalogueItem, toInvoice, toMedicineProposal, toPharmacistOrderView } from './mappers';

/** The order shape observed live for the patient (DOC-6193286), plus the counter's fields. */
const ORDER = {
  id: 'DOC-6193286',
  kind: 'ORDONNANCE',
  fulfilment: 'livraison',
  status: 'EN_ATTENTE',
  insurer: { id: 'ins-demo', name: 'Mutuelle Démo Conakry' },
  beneficiary: { id: 'ben-demo1', fullName: 'Mariama Camara', coverageRateBps: 8000 },
  member: { policyNumber: 'POL-2026-0001', memberNumber: 'ADH-000123', remainingCeiling: 1_500_000 },
  prescription: { prescriberEstablishmentId: 'cli-demo', prescriberName: 'Dr Kadiatou Sylla', issuedAt: '2026-11-26T09:00:00Z' },
  attestation: { status: 'en_attente', requestedAt: '2026-11-30T10:00:00Z' },
  lines: [
    {
      id: 'l1',
      catalogueItemId: 'med-amoxicilline',
      name: 'Amoxicilline 500 mg',
      quantity: 2,
      unitPrice: 26000,
      amount: 52000,
      covered: true,
      coverageRateBps: 8000,
      requiresPriorAuthorisation: false,
      authorisationStatus: 'non_requise',
      authorisationNumber: null,
      refused: false,
      insurerShare: 41600,
      patientShare: 10400,
    },
  ],
  quote: {
    status: 'envoye',
    expiresAt: '2026-11-30T12:00:00Z',
    approvedAt: null,
    deliveryFee: 15000,
    insurerShare: 41600,
    patientShare: 25400,
  },
  deliveryAddress: { lat: 9.5, lng: -13.7, label: 'Villa 12', commune: 'Dixinn' },
  createdAt: '2026-11-30T10:50:05.776Z',
};

describe('toPharmacistOrderView', () => {
  it('maps patient identity, coverage, attestation and quote for the counter', () => {
    const view = toPharmacistOrderView(ORDER);
    expect(view).toMatchObject({
      role: 'pharmacist',
      id: 'DOC-6193286',
      kind: 'ordonnance',
      status: 'EN_ATTENTE',
      patient: {
        fullName: 'Mariama Camara',
        insurer: 'Mutuelle Démo Conakry',
        policyNumber: 'POL-2026-0001',
        memberNumber: 'ADH-000123',
        coverageRateBps: 8000,
        remainingCeiling: 1_500_000,
      },
      prescribingClinic: { id: 'cli-demo', prescriberName: 'Dr Kadiatou Sylla' },
      attestation: { status: 'en_attente' },
      totals: { medicines: 52000, insurerShare: 41600, patientPaysNow: 25400, deliveryFee: 15000 },
    });
    expect(view.quote!.lines[0]).toMatchObject({ label: 'Amoxicilline 500 mg', quantity: 2, unitPrice: 26000, coverageRate: 8000 });
  });

  it('never carries the delivery address to the counter', () => {
    expect('deliveryAddress' in toPharmacistOrderView(ORDER)).toBe(false);
  });

  it('an order with no lines yet has no quote to edit', () => {
    expect(toPharmacistOrderView({ ...ORDER, lines: [] }).quote).toBeUndefined();
  });
});

describe('the rest', () => {
  it('writes quote lines in the body the server validates', () => {
    expect(
      fromQuoteLines([
        { id: 'x', label: 'Paracétamol 500 mg', catalogueItemId: 'med-paracetamol', quantity: 1, unitPrice: 8000 as never, coverageRate: 0 as never },
      ]),
    ).toEqual({ lines: [{ catalogueItemId: 'med-paracetamol', name: 'Paracétamol 500 mg', quantity: 1, unitPrice: 8000 }] });
  });

  it('reads a catalogue row like the live stock rows', () => {
    expect(
      toCatalogueItem({ catalogueItemId: 'med-sro', name: 'Sels de réhydratation orale', form: 'sachet', dispensingClass: 'libre', unitPrice: 3000, inStock: false }),
    ).toMatchObject({ id: 'med-sro', form: 'sachet', dispensingClass: 'libre', unitPrice: 3000, inStock: false });
  });

  it('tells an empty shelf from an uncounted one', () => {
    const row = { catalogueItemId: 'med-sro', name: 'SRO', form: 'sachet', dispensingClass: 'libre', unitPrice: 3000, inStock: false };
    expect(toCatalogueItem({ ...row, quantity: 0 })?.quantity).toBe(0);
    expect(toCatalogueItem({ ...row, quantity: null })?.quantity).toBeUndefined();
  });

  it('reads a refused proposal with its reason', () => {
    expect(
      toMedicineProposal({ id: 'p1', name: 'Toux Sirop', form: 'sirop', dispensingClass: 'sur_ordonnance', unitPrice: 20000, quantity: 4, status: 'refuse', reason: 'Non autorisé', createdAt: '2026-12-18T09:00:00Z' }),
    ).toMatchObject({ prescriptionRequired: true, quantity: 4, status: 'refuse', reason: 'Non autorisé' });
  });

  it('reads an invoice with its proof of delivery', () => {
    expect(
      toInvoice({ id: 'FAC-DOC-1', insurer: { id: 'ins-demo', name: 'Mutuelle' }, insurerShare: 41600, patientShare: 10400, status: 'validee', proof: { kind: 'scan', at: '2026-11-30T12:00:00Z', courierId: 'cou-1' }, createdAt: '2026-11-30T12:00:00Z' }),
    ).toMatchObject({ id: 'FAC-DOC-1', orderId: 'DOC-1', insurerName: 'Mutuelle', status: 'validee', proof: { kind: 'scan_livraison', by: 'cou-1' } });
  });
});
