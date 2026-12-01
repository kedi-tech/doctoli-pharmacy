/**
 * Mock phone-first sign-in for the counter.
 *
 * The code is fixed so the app can be demonstrated without an SMS gateway;
 * everything else — the enrolled-accounts check, the challenge, the resend
 * window, the persisted session — behaves as the real one will, because those
 * are the parts the screens are written against.
 *
 * `ACCOUNTS` stands in for the enrolment table DÔCTÔLI fills in when an
 * officine's licence has been verified. There is deliberately no way to add a
 * row to it from the app: this build has sign-in and nothing else.
 */

import type {
  CounterAuthApi,
  CounterOtpResult,
  OtpChallenge,
  OtpRequestResult,
} from '@doctoli/domain/contract';
import { PHARMACY, setCurrentStaff } from '@/api/mock/store';
import type { CounterSession, PharmacyProfile } from '@doctoli/domain/counter-session';
import { normalisePhone } from '@doctoli/domain/session';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';


/** The number the demo counter is enrolled under; shown on the sign-in screen. */
export const MOCK_ENROLLED_PHONE = '622000000';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_AFTER_MS = 30 * 1000;

type Account = {
  userId: string;
  pharmacyId: string;
  pharmacy: PharmacyProfile;
};

const ACCOUNTS: Record<string, Account> = {
  [MOCK_ENROLLED_PHONE]: {
    userId: 'ph-user-1',
    pharmacyId: PHARMACY.id,
    pharmacy: {
      name: PHARMACY.name,
      licenceNumber: 'GN-PH-0142',
      addressDescription: PHARMACY.addressDescription,
      staffName: 'Diaby Ibrahim',
    },
  },
};

let pendingPhone: string | null = null;
let session: CounterSession | null = null;

/**
 * Where the session is persisted. SecureStore is imported lazily so this
 * module stays usable in a plain Node test run, which has no Keystore.
 */
const SESSION_KEY = 'doctoli.pharmacy.session';

async function persist(next: CounterSession | null): Promise<void> {
  session = next;
  try {
    const SecureStore = await import('expo-secure-store');
    if (next) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
    else await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // A counter that cannot write to the Keystore still works for this shift;
    // it just signs out when the app is killed.
  }
}

export const mockAuthApi: CounterAuthApi = {
  async requestOtp(phone): Promise<OtpRequestResult> {
    const normalised = normalisePhone(phone);
    if (!ACCOUNTS[normalised]) return { ok: false, reason: 'unknown_account' };

    pendingPhone = normalised;
    const challenge: OtpChallenge = {
      challengeId: `ch-${Date.now()}`,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
      canResendAt: new Date(Date.now() + RESEND_AFTER_MS),
    };
    return { ok: true, challenge };
  },

  async verifyOtp(_challengeId, code): Promise<CounterOtpResult> {
    if (code !== DEMO_OTP_CODE) return { ok: false, reason: 'invalid_code' };

    const account = pendingPhone ? ACCOUNTS[pendingPhone] : undefined;
    // The challenge was issued against an enrolled number, so losing it here
    // means the challenge itself is stale rather than the number unknown.
    if (!account) return { ok: false, reason: 'expired' };

    const next: CounterSession = {
      token: `tok-${Date.now()}`,
      userId: account.userId,
      phone: pendingPhone ?? '',
      pharmacyId: account.pharmacyId,
      pharmacy: account.pharmacy,
    };
    setCurrentStaff(account.pharmacy.staffName);
    await persist(next);
    return { ok: true, session: next };
  },

  async restoreSession() {
    if (session) return session;
    try {
      const SecureStore = await import('expo-secure-store');
      const raw = await SecureStore.getItemAsync(SESSION_KEY);
      if (!raw) return null;
      const restored = JSON.parse(raw) as CounterSession;
      // A session written by an older build has no profile on it; treating it
      // as signed out is better than a counter with a nameless audit trail.
      if (!restored.pharmacy) return null;
      session = restored;
      setCurrentStaff(restored.pharmacy.staffName);
      return restored;
    } catch {
      return null;
    }
  },

  async signOut() {
    pendingPhone = null;
    await persist(null);
  },
};
