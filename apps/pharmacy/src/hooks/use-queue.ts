import { useCallback, useEffect, useState } from 'react';

import { pharmacistApi, subscribeToMockChanges } from '@/api/client';
import { useSession } from '@/hooks/use-session';
import { OrderKind, type PharmacistOrderView, type PublicOrderId } from '@doctoli/domain/dto';
import { isTerminal, OrderStatus } from '@doctoli/domain/order';

/**
 * The counter's live queue.
 *
 * It re-reads on every store change rather than polling, so a quote sent from
 * the order screen is reflected in the list behind it immediately. Against the
 * real API this becomes a socket subscription; the shape the screens see does
 * not change.
 *
 * The counter screens mount before the auth redirect runs, so nothing is read
 * until someone is signed in. A failed read keeps the last list; the next tick
 * tries again.
 */
export function useQueue() {
  const signedIn = useSession().session !== null;
  const [orders, setOrders] = useState<PharmacistOrderView[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    return pharmacistApi.listQueue().then(
      (next) => {
        setOrders(next);
        setLoading(false);
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    reload();
    return subscribeToMockChanges(() => {
      reload();
    });
  }, [reload, signedIn]);

  return { orders, loading, reload };
}

export function useOrder(id: PublicOrderId | undefined) {
  const [order, setOrder] = useState<PharmacistOrderView | null>(null);

  const reload = useCallback(() => {
    if (!id) return Promise.resolve();
    return pharmacistApi.getOrder(id).then(setOrder);
  }, [id]);

  useEffect(() => {
    reload();
    return subscribeToMockChanges(() => {
      reload();
    });
  }, [reload]);

  return { order, reload };
}

/* ----------------------------------------------------------- derived views */

/** Waiting on the counter to do something. */
export function isActionable(order: PharmacistOrderView): boolean {
  return order.status === OrderStatus.EN_ATTENTE && !order.quote?.lockedAt;
}

/** Paid and waiting to be packed. */
export function isToPrepare(order: PharmacistOrderView): boolean {
  return order.status === OrderStatus.EN_ATTENTE && !!order.quote?.lockedAt;
}

/** Packed and waiting for a courier to take it. */
export function isToHandOver(order: PharmacistOrderView): boolean {
  return order.status === OrderStatus.PREPARE;
}

export function partitionQueue(orders: PharmacistOrderView[]) {
  return {
    ordonnances: orders.filter((o) => o.kind === OrderKind.ORDONNANCE && isActionable(o)),
    directes: orders.filter((o) => o.kind === OrderKind.DIRECT && isActionable(o)),
    aPreparer: orders.filter(isToPrepare),
    aRemettre: orders.filter(isToHandOver),
    terminees: orders.filter((o) => isTerminal(o.status)),
  };
}
