/**
 * `CounterAuthApi` against the real server (FRONTEND-API §3). A number that
 * is not enrolled as a pharmacist is refused by the server before any SMS
 * goes out (`unknown_account`), which is exactly the result the phone screen
 * already knows how to explain.
 */

import type { CounterAuthApi, CounterOtpResult, OtpRequestResult } from '@doctoli/domain/contract';
import type { CounterSession } from '@doctoli/domain/counter-session';
import { normalisePhone } from '@doctoli/domain/session';
import { isApiError, type ServerSession } from '@doctoli/api-client';

import { authClient, http } from './http';

type WireEstablishment = { id: string; name: string; address: string };

async function pharmacyOf(establishmentId: string | null): Promise<WireEstablishment | undefined> {
  if (!establishmentId) return undefined;
  try {
    const rows = await http.get<WireEstablishment[]>('/network/establishments', { query: { kind: 'pharmacie' } });
    return rows.find((e) => e.id === establishmentId);
  } catch {
    return undefined;
  }
}

async function toSession(server: ServerSession): Promise<CounterSession> {
  const pharmacy = await pharmacyOf(server.establishmentId);
  return {
    token: (await http.tokens.load())?.accessToken ?? '',
    userId: server.accountId,
    phone: server.phone,
    pharmacyId: server.establishmentId ?? '',
    pharmacy: {
      name: pharmacy?.name ?? server.establishmentId ?? '',
      // Not exposed by the API; the counter shows it only on the profile.
      licenceNumber: '',
      addressDescription: pharmacy?.address ?? '',
      staffName: server.fullName ?? '',
    },
  };
}

export const backendAuthApi: CounterAuthApi = {
  async requestOtp(phone): Promise<OtpRequestResult> {
    const normalised = normalisePhone(phone);
    try {
      const sent = await authClient.requestOtp(normalised);
      const now = Date.now();
      return {
        ok: true,
        challenge: {
          challengeId: normalised,
          expiresAt: new Date(now + sent.expiresInSec * 1000),
          canResendAt: new Date(now + sent.retryAfterSec * 1000),
        },
      };
    } catch (error) {
      if (isApiError(error, 'unknown_account')) return { ok: false, reason: 'unknown_account' };
      if (isApiError(error, 'account_suspended') || isApiError(error, 'forbidden')) {
        return { ok: false, reason: 'account_suspended' };
      }
      throw error;
    }
  },

  async verifyOtp(challengeId, code): Promise<CounterOtpResult> {
    try {
      const result = await authClient.verifyOtp(challengeId, code);
      return { ok: true, session: await toSession(result.session) };
    } catch (error) {
      if (isApiError(error, 'wrong_otp')) return { ok: false, reason: 'invalid_code' };
      if (isApiError(error, 'otp_expired')) return { ok: false, reason: 'expired' };
      if (isApiError(error, 'otp_locked') || isApiError(error, 'too_many_requests')) {
        return { ok: false, reason: 'too_many_attempts' };
      }
      throw error;
    }
  },

  async restoreSession() {
    try {
      const me = await authClient.restore();
      return me ? await toSession(me) : null;
    } catch {
      return null;
    }
  },

  async signOut() {
    await authClient.logout();
  },
};
