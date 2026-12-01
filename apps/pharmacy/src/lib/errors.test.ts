import { describe, expect, it } from 'vitest';
import { OrderStatus, InvalidTransitionError } from '@doctoli/domain/order';
import { PrescriptionRequiredError } from '@doctoli/domain/catalogue';
import type { CatalogueItem } from '@doctoli/domain/catalogue';
import { UserFacingError, userMessage } from './errors';

const GENERIC = 'Une erreur est survenue. Réessayez.';

describe('userMessage', () => {
  it('translates an invalid order transition', () => {
    const error = new InvalidTransitionError(OrderStatus.LIVRE, OrderStatus.EN_ATTENTE);
    const message = userMessage(error);
    expect(message).not.toMatch(/Cannot move/);
    expect(message).toMatch(/commande/i);
  });

  it('translates an unknown order', () => {
    expect(userMessage(new Error('Unknown order abc'))).toBe('Commande introuvable.');
  });

  it('names the item when a prescription is required', () => {
    const item = { label: 'Amoxicilline 500mg' } as CatalogueItem;
    expect(userMessage(new PrescriptionRequiredError(item))).toContain('Amoxicilline 500mg');
  });

  it('passes through messages already written for the pharmacist', () => {
    expect(userMessage(new UserFacingError('Le devis est vide'))).toBe('Le devis est vide');
  });

  it('falls back to French generic copy', () => {
    expect(userMessage(new Error('ECONNRESET'))).toBe(GENERIC);
    expect(userMessage('boom')).toBe(GENERIC);
    expect(userMessage(undefined)).toBe(GENERIC);
  });
});
