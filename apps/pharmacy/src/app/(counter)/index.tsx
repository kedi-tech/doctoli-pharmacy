import { useRouter } from 'expo-router';
import { ClipboardList, PackageCheck, Pill, ShoppingBasket } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pharmacistApi } from '@/api/client';
import { OrderCard } from '@/components/order-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Tabs } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import type { PharmacistOrderView } from '@doctoli/domain/dto';
import { CounterStatus } from '@doctoli/domain/counter-session';
import { counterStatusLabel } from '@/lib/labels';
import { partitionQueue, useQueue } from '@/hooks/use-queue';
import { useSession } from '@/hooks/use-session';
import { cn } from '@/lib/utils';

type QueueTab = 'ordonnances' | 'directes' | 'preparer' | 'remettre';

export default function QueueScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { orders, loading } = useQueue();
  const [tab, setTab] = useState<QueueTab>('ordonnances');
  const [status, setStatus] = useState<CounterStatus>(CounterStatus.OUVERTE);

  const buckets = useMemo(() => partitionQueue(orders), [orders]);

  const visible: PharmacistOrderView[] =
    tab === 'ordonnances'
      ? buckets.ordonnances
      : tab === 'directes'
        ? buckets.directes
        : tab === 'preparer'
          ? buckets.aPreparer
          : buckets.aRemettre;

  async function cycleStatus() {
    const next =
      status === CounterStatus.OUVERTE
        ? CounterStatus.EN_GARDE
        : status === CounterStatus.EN_GARDE
          ? CounterStatus.FERMEE
          : CounterStatus.OUVERTE;
    setStatus(next);
    await pharmacistApi.setCounterStatus(next);
  }

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentContainerClassName="gap-4 p-tablet-margin">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <Text variant="h1">{session?.pharmacy.name ?? 'Comptoir'}</Text>
            <Text variant="muted">
              {buckets.ordonnances.length + buckets.directes.length} commande(s) en attente de
              votre réponse
            </Text>
          </View>
          <Button
            variant="outline"
            size="sm"
            onPress={cycleStatus}
            accessibilityLabel="Changer le statut du comptoir">
            <View className="flex-row items-center gap-2">
              <View
                className={
                  status === CounterStatus.OUVERTE
                    ? 'h-2 w-2 rounded-full bg-success'
                    : status === CounterStatus.EN_GARDE
                      ? 'h-2 w-2 rounded-full bg-warning'
                      : 'h-2 w-2 rounded-full bg-muted-foreground'
                }
              />
              <Text>{counterStatusLabel(status)}</Text>
            </View>
          </Button>
        </View>

        {/* The morning at a glance. These are the same four numbers the tabs
            below carry, hoisted out so the counter can be read from a step
            back — before anyone has decided which list to open. */}
        <View className="flex-row flex-wrap gap-gutter">
          <Stat
            icon={ClipboardList}
            label="Ordonnances à traiter"
            value={buckets.ordonnances.length}
            tone="primary"
          />
          <Stat
            icon={ShoppingBasket}
            label="Commandes directes"
            value={buckets.directes.length}
            tone="structure"
          />
          <Stat
            icon={Pill}
            label="À préparer"
            value={buckets.aPreparer.length}
            tone="structure"
          />
          <Stat
            icon={PackageCheck}
            label="À remettre"
            value={buckets.aRemettre.length}
            tone="primary"
          />
        </View>

        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'ordonnances', label: 'Ordonnances', count: buckets.ordonnances.length },
            { value: 'directes', label: 'Directes', count: buckets.directes.length },
            { value: 'preparer', label: 'À préparer', count: buckets.aPreparer.length },
            { value: 'remettre', label: 'À remettre', count: buckets.aRemettre.length },
          ]}
        />

        {loading ? (
          <Text variant="muted">Chargement…</Text>
        ) : visible.length === 0 ? (
          <EmptyState tab={tab} />
        ) : (
          <View className="gap-3">
            {visible.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * One tile in the counter's status strip: an icon medallion, a monospaced
 * count, and a label. Green for the two queues that need a dispensing action,
 * blue for the two that are informational — the design system's split between
 * the action colour and the structural one.
 */
function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: 'primary' | 'structure';
}) {
  return (
    <Card className="min-w-40 flex-1 gap-3 p-gutter">
      <View
        className={cn(
          'h-10 w-10 items-center justify-center rounded-full',
          tone === 'primary' ? 'bg-primary-container' : 'bg-structure-container',
        )}>
        <Icon
          as={icon}
          size={20}
          className={cn(
            tone === 'primary'
              ? 'text-primary-container-foreground'
              : 'text-structure-container-foreground',
          )}
        />
      </View>
      <View>
        <Text variant="mono" className="text-display-lg text-foreground">
          {value}
        </Text>
        <Text variant="label">{label}</Text>
      </View>
    </Card>
  );
}

function EmptyState({ tab }: { tab: QueueTab }) {
  const copy: Record<QueueTab, { title: string; body: string }> = {
    ordonnances: {
      title: 'Aucune ordonnance en attente',
      body: 'Les ordonnances photographiées par les patients autour de vous arrivent ici.',
    },
    directes: {
      title: 'Aucune commande directe',
      body: 'Les paniers constitués par les patients depuis le catalogue arrivent ici.',
    },
    preparer: {
      title: 'Rien à préparer',
      body: 'Une commande apparaît ici dès que le paiement du patient est confirmé.',
    },
    remettre: {
      title: 'Aucune remise en attente',
      body: 'Les sachets préparés attendent ici le passage d’un coursier.',
    },
  };

  return (
    <Card className="items-center gap-2 p-8">
      <Badge variant="outline" label="File vide" />
      <Text variant="h3" className="text-center">
        {copy[tab].title}
      </Text>
      <Text variant="muted" className="text-center">
        {copy[tab].body}
      </Text>
    </Card>
  );
}
