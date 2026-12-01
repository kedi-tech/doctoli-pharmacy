import { isApiError } from '@doctoli/api-client/errors';
import { PrescriptionRequiredError } from '@doctoli/domain/catalogue';
import { InvalidTransitionError } from '@doctoli/domain/order';

/**
 * An error whose message is already written for the pharmacist, in French.
 * Throw this (not a bare Error) when the text is meant to reach the screen.
 */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingError';
  }
}

const GENERIC = 'Une erreur est survenue. Réessayez.';

/**
 * What to show the pharmacist for a caught error. Shared domain errors are
 * developer-facing English by design, so they are translated here rather than
 * in the domain package.
 */
export function userMessage(error: unknown): string {
  if (error instanceof UserFacingError) return error.message;
  // The server's `message` is French and written to be shown as is (FRONTEND-API §2.1).
  if (isApiError(error)) return error.message;
  if (error instanceof InvalidTransitionError) {
    return 'Cette action n’est plus possible : le statut de la commande a changé.';
  }
  if (error instanceof PrescriptionRequiredError) {
    return `${error.item.label} ne peut pas être vendu sans ordonnance.`;
  }
  if (error instanceof Error && error.message.startsWith('Unknown order')) {
    return 'Commande introuvable.';
  }
  return GENERIC;
}
