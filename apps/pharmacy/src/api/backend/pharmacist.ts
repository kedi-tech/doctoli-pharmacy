/**
 * The counter's `CounterApi` against the real server (FRONTEND-API §4.3).
 *
 * The rules the mock enforced (payment before preparation, dispensing class,
 * disowned prescriptions, state machine) are now the server's: its `{ code,
 * message }` errors surface with the French message as written, through
 * `userMessage`.
 */

import type { HandoverResult } from '@doctoli/domain/contract';
import type { CatalogueItem } from '@doctoli/domain/catalogue';
import { CounterStatus } from '@doctoli/domain/counter-session';
import type { PharmacistOrderView, PublicOrderId } from '@doctoli/domain/dto';
import { OrderStatus } from '@doctoli/domain/order';
import { isApiError } from '@doctoli/api-client';

import type { CounterApi, RetraitResult } from '@/api/mock/pharmacist';

import { http, intents } from './http';
import { fromQuoteLines, toCatalogueItem, toInvoice, toMedicineProposal, toPharmacistOrderView } from './mappers';

/* ------------------------------------------------------------ change feed */

const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;
/** New orders arrive from patients; the queue polls while it is on screen. */
const POLL_MS = 5_000;

export function subscribeChanges(cb: () => void): () => void {
  listeners.add(cb);
  ticker ??= setInterval(() => listeners.forEach((l) => l()), POLL_MS);
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && ticker) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
}

const changed = () => listeners.forEach((l) => l());

/* --------------------------------------------------------------- helpers */

const path = (id: string) => `/pharmacy/orders/${encodeURIComponent(id)}`;

/**
 * The prescription image is served only with the bearer token, which an
 * `<Image source={{ uri }}>` cannot carry everywhere. It is fetched once per
 * order and handed to the viewer as a data URL.
 */
const images = new Map<string, string>();

async function imageOf(id: string, hasImage: boolean): Promise<string[]> {
  if (!hasImage) return [];
  const cached = images.get(id);
  if (cached) return [cached];
  try {
    const response = await http.get<Response>(`${path(id)}/prescription-image`, { raw: true });
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    images.set(id, dataUrl);
    return [dataUrl];
  } catch {
    return [];
  }
}

function hasImage(raw: unknown): boolean {
  const rx = (raw as { prescription?: { hasImage?: boolean; image?: unknown } | null })?.prescription;
  return !!rx && (rx.hasImage === true || rx.image !== undefined);
}

async function detail(raw: unknown): Promise<PharmacistOrderView> {
  const id = String((raw as { id?: string })?.id ?? '');
  return toPharmacistOrderView(raw, await imageOf(id, hasImage(raw)));
}

function listView(raw: unknown): PharmacistOrderView {
  const id = String((raw as { id?: string })?.id ?? '');
  const cached = images.get(id);
  return toPharmacistOrderView(raw, cached ? [cached] : []);
}

async function catalogue(): Promise<CatalogueItem[]> {
  const rows = await http.get<unknown[]>('/pharmacy/catalogue');
  return rows.flatMap((r) => toCatalogueItem(r) ?? []);
}

async function proposals() {
  const rows = await http.get<unknown[]>('/pharmacy/medicine-proposals');
  return rows.flatMap((r) => toMedicineProposal(r) ?? []);
}

/* ------------------------------------------------------------------- api */

export const backendPharmacistApi: CounterApi = {
  async listQueue() {
    const rows = await http.get<unknown[]>('/pharmacy/queue');
    return rows
      .map(listView)
      .filter((o) => o.status !== OrderStatus.ANNULEE_PATIENT);
  },

  async getOrder(id) {
    return detail(await http.get<unknown>(path(id)));
  },

  async recordPrescriptionView(id) {
    await http.post(`${path(id)}/prescription-view`);
  },

  async saveQuoteLines(id, lines) {
    const order = await http.put<unknown>(`${path(id)}/quote`, fromQuoteLines(lines));
    changed();
    return detail(order);
  },

  async sendQuote(id) {
    const order = await http.post<unknown>(`${path(id)}/quote/send`);
    changed();
    return detail(order);
  },

  async confirmDirectOrder(id) {
    // PUT /quote answers invalid_transition on a DIRECT order: its lines are fixed at creation.
    const order = await http.post<unknown>(`${path(id)}/confirm`);
    changed();
    return detail(order);
  },

  async rejectOrder(id, reason) {
    const order = await http.post<unknown>(`${path(id)}/reject`, { reason });
    changed();
    return detail(order);
  },

  async requestAttestation(id) {
    const current = await backendPharmacistApi.getOrder(id);
    const clinicId = current.prescribingClinic?.id;
    const order = await http.post<unknown>(`${path(id)}/attestation`, { clinicId });
    changed();
    return detail(order);
  },

  async markPrepared(id) {
    const order = await http.post<unknown>(`${path(id)}/prepared`);
    changed();
    return detail(order);
  },

  async handOverToCourier(id, courierCode): Promise<HandoverResult> {
    try {
      const raw = await intents.run(`courier:${id}:${courierCode.trim()}`, (key) =>
        http.post<unknown>(`${path(id)}/handover/courier`, { badge: courierCode.trim() }, { idempotencyKey: key }),
      );
      changed();
      const order = (raw as { order?: unknown })?.order ?? raw;
      return { ok: true, order: await detail(order) };
    } catch (error) {
      if (isApiError(error, 'wrong_handover')) return { ok: false, reason: 'retrait_order' };
      if (isApiError(error, 'invalid_transition')) return { ok: false, reason: 'not_prepared' };
      if (isApiError(error, 'wrong_order_code')) return { ok: false, reason: 'wrong_order' };
      if (isApiError(error, 'not_found') || isApiError(error, 'unknown_account') || isApiError(error, 'validation_error')) {
        return { ok: false, reason: 'unknown_code' };
      }
      throw error;
    }
  },

  async handOverRetrait(id: PublicOrderId, attempt): Promise<RetraitResult> {
    const body = attempt.kind === 'qr' ? { method: 'qr', qr: attempt.raw } : { method: 'otp', code: attempt.code };
    try {
      const raw = await intents.run(`retrait:${id}:${JSON.stringify(body)}`, (key) =>
        http.post<unknown>(`${path(id)}/handover/retrait`, body, { idempotencyKey: key }),
      );
      changed();
      const order = (raw as { order?: unknown })?.order ?? raw;
      return { ok: true, order: await detail(order) };
    } catch (error) {
      // Every refusal (wrong code, expired or replayed QR, wrong order) comes
      // with a French message written for the counter.
      if (isApiError(error) && error.status < 500 && error.status !== 401) {
        return { ok: false, message: error.message };
      }
      throw error;
    }
  },

  async listInvoices() {
    const rows = await http.get<unknown[]>('/pharmacy/invoices');
    return rows
      .flatMap((r) => toInvoice(r) ?? [])
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  },

  listCatalogue: catalogue,

  async setStock(id, inStock) {
    await http.put(`/pharmacy/catalogue/${encodeURIComponent(id)}/stock`, { inStock });
    return catalogue();
  },

  async setPrice(id, unitPrice) {
    await http.put(`/pharmacy/catalogue/${encodeURIComponent(id)}/price`, { unitPrice });
    return catalogue();
  },

  async setQuantity(id, quantity) {
    await http.put(`/pharmacy/catalogue/${encodeURIComponent(id)}/quantity`, { quantity });
    return catalogue();
  },

  listProposals: proposals,

  async proposeMedicine({ prescriptionRequired, ...draft }) {
    await http.post('/pharmacy/medicine-proposals', {
      ...draft,
      dispensingClass: prescriptionRequired ? 'sur_ordonnance' : 'libre',
    });
    return proposals();
  },

  async setCounterStatus(status) {
    await http.put('/pharmacy/counter-status', { status });
  },

  async getCounterStatus() {
    const raw = await http.get<{ status?: string } | string>('/pharmacy/counter-status');
    const status = typeof raw === 'string' ? raw : raw?.status;
    return status === CounterStatus.EN_GARDE || status === CounterStatus.FERMEE ? status : CounterStatus.OUVERTE;
  },
};
