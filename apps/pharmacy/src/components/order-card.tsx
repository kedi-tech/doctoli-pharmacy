import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AttestationPill, StatusPill } from '@/components/status-pill';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { OrderKind, isInsured, type PharmacistOrderView } from '@doctoli/domain/dto';
import { formatGnf } from '@doctoli/domain/money';
import { cn } from '@/lib/utils';

/**
 * A row in the queue.
 *
 * The countdown is the point of it. A pharmacy has a window to respond before
 * the order re-routes to another one, and a queue that shows "il y a 24 min"
 * makes the pharmacist do the subtraction. Showing the time remaining — and
 * turning it red under five minutes — is what stops orders quietly expiring.
 */
export function OrderCard({
  order,
  onPress,
}: {
  order: PharmacistOrderView;
  onPress: () => void;
}) {
  const remaining = useCountdown(order.respondBy);
  const urgent = remaining !== null && remaining <= 5 * 60_000;

  return (
    // The `active:` variant has to sit on the Pressable, not on the Card
    // inside it: NativeWind gives any element carrying an interaction variant
    // its own press handling, and a View that does that swallows the touch
    // before the Pressable wrapping it ever sees it.
    <Pressable accessibilityRole="button" onPress={onPress} className="active:opacity-80">
      <Card
        className={cn(
          'gap-3 p-gutter',
          // The 4px left accent, in red rather than green: this row is about
          // to expire, and the accent has to be findable without reading.
          urgent && 'border-l-4 border-destructive border-l-destructive',
        )}>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <Text variant="mono" className="text-title-lg text-structure">
                {order.id}
              </Text>
              <Badge
                variant={order.kind === OrderKind.ORDONNANCE ? 'default' : 'outline'}
                label={order.kind === OrderKind.ORDONNANCE ? 'Ordonnance' : 'Directe'}
              />
            </View>
            <Text variant="muted">{order.patient.fullName}</Text>
          </View>
          <StatusPill status={order.status} />
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          {isInsured(order) ? (
            <Badge
              variant="secondary"
              label={`${order.patient.insurer} · ${order.patient.coverageRateBps / 100}%`}
            />
          ) : (
            <Badge variant="outline" label="Sans assurance" />
          )}
          <AttestationPill status={order.attestation.status} />
          {order.fulfilment === 'retrait' ? (
            <Badge variant="outline" label="Retrait au comptoir" />
          ) : null}
          {order.kind === OrderKind.DIRECT && order.requestedItems ? (
            <Badge variant="outline" label={`${order.requestedItems.length} article(s)`} />
          ) : null}
        </View>

        <View className="flex-row items-center justify-between border-t border-border pt-3">
          {order.totals ? (
            <Text variant="mono" className="text-title-md text-foreground">
              {formatGnf(order.totals.patientPaysNow)}
            </Text>
          ) : (
            <Text variant="muted">Devis à établir</Text>
          )}
          {remaining !== null ? (
            <Text
              variant="mono"
              className={cn(urgent ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
              {formatRemaining(remaining)}
            </Text>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

/** Ticks once a second, but only while there is a deadline to tick towards. */
function useCountdown(deadline?: Date): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  // Derived in render: no deadline, no countdown.
  return deadline ? deadline.getTime() - now : null;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Délai dépassé';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')} restantes`;
}
