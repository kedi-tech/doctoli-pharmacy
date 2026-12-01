import { BadgeCheck, Banknote, CircleX, FilePen, Send } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InsurerScoreCard } from '@/components/insurer-score-card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Tabs } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { useInvoices } from '@/hooks/use-invoices';
import type { ClaimStatus } from '@doctoli/domain/dto';
import { insurerScore } from '@doctoli/domain/insurer-score';
import { formatGnf, gnf } from '@doctoli/domain/money';
import { toSettledClaim, type Invoice } from '@/lib/invoice';
import { CLAIM_STATUS_LABELS, proofLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

type Filter = 'toutes' | ClaimStatus;

const STATUS_ORDER: ClaimStatus[] = ['a_soumettre', 'soumise', 'validee', 'rejetee', 'payee'];

const STATUS_ICON: Record<ClaimStatus, LucideIcon> = {
  a_soumettre: FilePen,
  soumise: Send,
  validee: BadgeCheck,
  rejetee: CircleX,
  payee: Banknote,
};

const STATUS_BADGE: Record<ClaimStatus, NonNullable<BadgeProps['variant']>> = {
  a_soumettre: 'outline',
  soumise: 'default',
  // Accepted, payment still to come: informational, not a warning.
  validee: 'secondary',
  rejetee: 'destructive',
  payee: 'success',
};

const STATUS_ICON_CLASS: Record<ClaimStatus, string> = {
  a_soumettre: 'text-muted-foreground',
  soumise: 'text-structure',
  validee: 'text-secondary-foreground',
  rejetee: 'text-destructive',
  payee: 'text-success',
};

const TABULAR = { fontVariant: ['tabular-nums' as const] };

/** "25/11/2026", without relying on the device's Intl data. */
function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** The date that matters for the row's status: when it was paid, decided, or sent. */
function dateOf(invoice: Invoice): string {
  if (invoice.paidAt) return `Payée le ${formatDate(invoice.paidAt)}`;
  if (invoice.decidedAt) {
    const verb = invoice.status === 'rejetee' ? 'Rejetée' : 'Validée';
    return `${verb} le ${formatDate(invoice.decidedAt)}`;
  }
  return `Soumise le ${formatDate(invoice.submittedAt)}`;
}

/**
 * The tiers-payant invoices.
 *
 * Every insured order that reaches LIVRE — collected at the counter against
 * the patient's QR or code, or delivered against the courier's scan — becomes
 * an invoice sent to the insurer with no paper. This screen follows each one
 * to payment, and turns the history into a reliability score per insurer.
 */
export default function FacturesScreen() {
  const insets = useSafeAreaInsets();
  const { invoices, loading } = useInvoices();
  const [filter, setFilter] = useState<Filter>('toutes');

  const insurers = useMemo(() => {
    const names = new Map<string, string>();
    for (const invoice of invoices) names.set(invoice.insurerId, invoice.insurerName);
    const claims = invoices.map(toSettledClaim);
    return [...names].map(([id, name]) => ({ id, name, score: insurerScore(id, claims) }));
  }, [invoices]);

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<ClaimStatus, number>;
    for (const invoice of invoices) byStatus[invoice.status] += 1;
    return byStatus;
  }, [invoices]);

  const visible = filter === 'toutes' ? invoices : invoices.filter((i) => i.status === filter);

  const owed = invoices
    .filter((i) => i.status === 'soumise' || i.status === 'validee')
    .reduce((sum, i) => sum + i.insurerShare, 0);

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentContainerClassName="gap-4 p-tablet-margin">
        <View className="gap-1">
          <Text variant="h1">Factures</Text>
          <Text variant="muted">
            Envoyées automatiquement à l’assureur dès qu’une commande assurée est remise. En
            attente de règlement :{' '}
            <Text variant="small" style={TABULAR}>
              {formatGnf(gnf(owed))}
            </Text>
          </Text>
        </View>

        <View className="gap-2">
          <Text variant="label">Fiabilité des assureurs</Text>
          <View className="flex-row flex-wrap gap-3">
            {insurers.map((insurer) => (
              <InsurerScoreCard key={insurer.id} name={insurer.name} score={insurer.score} />
            ))}
          </View>
        </View>

        <Tabs
          value={filter}
          onValueChange={setFilter}
          items={[
            { value: 'toutes', label: 'Toutes', count: invoices.length },
            ...STATUS_ORDER.map((status) => ({
              value: status,
              label: CLAIM_STATUS_LABELS[status],
              count: counts[status],
            })),
          ]}
        />

        {!loading && visible.length === 0 ? (
          <Card className="items-center gap-2 p-8">
            <Text variant="h3" className="text-center">
              Aucune facture
            </Text>
            <Text variant="muted" className="text-center">
              Aucune facture n’a ce statut pour le moment.
            </Text>
          </Card>
        ) : (
          <Card>
            {visible.map((invoice, index) => (
              <View
                key={invoice.id}
                className={cn(
                  'flex-row items-center gap-3 p-gutter',
                  index > 0 && 'border-t border-border',
                )}>
                <Icon
                  as={STATUS_ICON[invoice.status]}
                  size={22}
                  className={STATUS_ICON_CLASS[invoice.status]}
                />
                <View className="flex-1 gap-0.5">
                  <Text variant="mono">{invoice.id}</Text>
                  <Text variant="muted" numberOfLines={1}>
                    {`Commande ${invoice.orderId} · ${invoice.insurerName}`}
                  </Text>
                  <Text variant="muted" numberOfLines={1}>
                    {`${dateOf(invoice)} · ${proofLabel(invoice.proof.kind)}`}
                  </Text>
                </View>
                <View className="items-end gap-1">
                  <Text variant="small" style={TABULAR}>
                    {formatGnf(invoice.insurerShare)}
                  </Text>
                  <Badge
                    variant={STATUS_BADGE[invoice.status]}
                    label={CLAIM_STATUS_LABELS[invoice.status]}
                  />
                </View>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </View>
  );
}
