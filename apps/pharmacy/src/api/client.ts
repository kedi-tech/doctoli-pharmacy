/**
 * The single place the counter reaches for an API.
 *
 * Screens import `pharmacistApi` and never the mock or the HTTP client.
 * `EXPO_PUBLIC_API_URL` set: the real backend (FRONTEND-API §1); unset: the
 * mock, unchanged.
 */

import type { CounterAuthApi } from '@doctoli/domain/contract';
import { backendAuthApi } from '@/api/backend/auth';
import { USE_BACKEND } from '@/api/backend/http';
import { backendPharmacistApi, subscribeChanges } from '@/api/backend/pharmacist';
import { MOCK_ENROLLED_PHONE as MOCK_PHONE, mockAuthApi } from '@/api/mock/auth';
import { mockPharmacistApi, type CounterApi } from '@/api/mock/pharmacist';
import { subscribe as subscribeMock } from '@/api/mock/store';

export const authApi: CounterAuthApi = USE_BACKEND ? backendAuthApi : mockAuthApi;
export const pharmacistApi: CounterApi = USE_BACKEND ? backendPharmacistApi : mockPharmacistApi;

/** Fires when the queue may have changed: mock pushes; the server is polled every 5 s. */
export const subscribeToMockChanges: (cb: () => void) => () => void = USE_BACKEND
  ? subscribeChanges
  : subscribeMock;

/** The enrolled demo number, shown on the phone screen only when running on the mock. */
export const MOCK_ENROLLED_PHONE: string | undefined = USE_BACKEND ? undefined : MOCK_PHONE;

export type { CounterApi, RetraitResult } from '@/api/mock/pharmacist';
export { CLINICS, PHARMACY } from '@/api/mock/store';
export { onSessionLost, USE_BACKEND } from '@/api/backend/http';
