import { useCallback, useEffect, useState } from 'react';

import { pharmacistApi, subscribeToMockChanges } from '@/api/client';
import type { Invoice } from '@/lib/invoice';

/**
 * This pharmacy's invoices to insurers, live: a retrait validated at the
 * counter or a delivery completed by a courier shows up here immediately.
 */
export function useInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    return pharmacistApi.listInvoices().then((next) => {
      setInvoices(next);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    reload();
    return subscribeToMockChanges(() => {
      reload();
    });
  }, [reload]);

  return { invoices, loading, reload };
}
