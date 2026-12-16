import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Maximize2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pharmacistApi } from '@/api/client';
import { userMessage } from '@/lib/errors';
import { PrescriptionViewer } from '@/components/prescription-viewer';
import { QuoteBuilder } from '@/components/quote-builder';
import { AttestationPill, StatusPill } from '@/components/status-pill';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import type { CatalogueItem } from '@doctoli/domain/catalogue';
import {
  AttestationStatus,
  isInsured,
  OrderKind,
  publicOrderId,
  type PharmacistOrderView,
} from '@doctoli/domain/dto';
import { bps, formatGnf, gnf } from '@doctoli/domain/money';
import { OrderStatus } from '@doctoli/domain/order';
import type { QuoteLine } from '@doctoli/domain/quote';
import { useOrder } from '@/hooks/use-queue';
import { goBackOr } from '@doctoli/domain/navigation';

const DELIVERY_FEE = 15_000;

export default function OrderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { order } = useOrder(id ? publicOrderId(id) : undefined);

  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pharmacistApi.listCatalogue().then(setCatalogue);
  }, []);

  if (!order) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Text variant="muted">Chargement…</Text>
      </View>
    );
  }

  // A local const so the async handlers below keep the non-null narrowing that
  // the guard above established.
  const current = order;
  const awaitingPayment = !!order.quote?.lockedAt;

  async function prepare() {
    setBusy(true);
    try {
      await pharmacistApi.markPrepared(current.id);
      goBackOr(router, '/(counter)');
    } catch (error) {
      Alert.alert('Préparation impossible', userMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        contentContainerClassName="gap-4 p-tablet-margin"
        keyboardShouldPersistTaps="handled">
        <View className="flex-row items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            accessibilityLabel="Retour à la file"
            onPress={() => goBackOr(router, '/(counter)')}>
            <Icon as={ArrowLeft} size={22} className="text-foreground" />
          </Button>
          <View className="flex-1">
            <Text variant="h2">{order.id}</Text>
            <Text variant="muted">
              {order.kind === OrderKind.ORDONNANCE ? 'Ordonnance' : 'Commande directe'}
            </Text>
          </View>
          <StatusPill status={order.status} />
        </View>

        <PatientCard order={order} />

        {order.kind === OrderKind.ORDONNANCE ? (
          <PrescriptionCard order={order} />
        ) : (
          <BasketCard order={order} />
        )}

        {awaitingPayment ? (
          <PaymentGate order={order} busy={busy} onPrepare={prepare} />
        ) : order.status === OrderStatus.EN_ATTENTE ? (
          // Keyed on the order so the builder is seeded once per order; a store
          // notification never throws away the pharmacist's edits.
          <QuoteEditor
            key={order.id}
            order={order}
            catalogue={catalogue}
            initialLines={initialLinesOf(order)}
          />
        ) : (
          <Card className="p-gutter">
            <Text variant="muted">
              Cette commande n’attend plus d’action au comptoir.
            </Text>
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * What the builder starts from: the saved quote if there is one, otherwise —
 * for a direct order — what the patient actually put in their basket, priced
 * at the indicative catalogue price.
 */
function initialLinesOf(order: PharmacistOrderView): QuoteLine[] {
  if (order.quote?.lines.length) return order.quote.lines;
  if (order.kind === OrderKind.DIRECT && order.requestedItems) {
    return order.requestedItems.map((item, index) => ({
      id: `l-${index}`,
      label: item.label,
      catalogueItemId: item.catalogueItemId,
      quantity: item.quantity,
      unitPrice: item.indicativeUnitPrice,
      coverageRate: bps(0),
    }));
  }
  return [];
}

function QuoteEditor({
  order,
  catalogue,
  initialLines,
}: {
  order: PharmacistOrderView;
  catalogue: CatalogueItem[];
  initialLines: QuoteLine[];
}) {
  const router = useRouter();
  const [lines, setLines] = useState<QuoteLine[]>(initialLines);
  const [busy, setBusy] = useState(false);

  const insured = isInsured(order);
  const refusedByClinic = order.attestation.status === AttestationStatus.REFUSEE;
  const canSend = lines.length > 0 && !busy && !(insured && refusedByClinic);

  async function send() {
    if (!canSend) return;
    setBusy(true);
    try {
      if (order.kind === OrderKind.DIRECT) {
        // A direct basket keeps the lines the patient chose: the backend only
        // saves quote lines on prescription orders.
        await pharmacistApi.confirmDirectOrder(order.id, lines);
      } else {
        await pharmacistApi.saveQuoteLines(order.id, lines);
        await pharmacistApi.sendQuote(order.id);
      }
      goBackOr(router, '/(counter)');
    } catch (error) {
      Alert.alert('Envoi impossible', userMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    Alert.alert('Refuser la commande', 'Le patient en sera informé immédiatement.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Refuser',
        style: 'destructive',
        onPress: async () => {
          await pharmacistApi.rejectOrder(order.id, 'Ordonnance illisible ou non conforme');
          goBackOr(router, '/(counter)');
        },
      },
    ]);
  }

  return (
    <>
      <View className="gap-1">
        <Text variant="h3">
          {order.kind === OrderKind.ORDONNANCE ? 'Devis' : 'Confirmation du panier'}
        </Text>
        <Text variant="muted">
          {order.kind === OrderKind.ORDONNANCE
            ? 'Le patient verra chaque ligne, sa prise en charge et ce qu’il doit payer.'
            : 'Ajustez les quantités et retirez ce qui est en rupture ; le patient revalide.'}
        </Text>
      </View>

      {insured && refusedByClinic ? (
        <Card className="border-destructive bg-destructive-container p-gutter">
          <Text variant="small" className="text-destructive">
            La clinique déclare ne pas avoir émis cette ordonnance. Le devis ne peut pas être
            facturé à l’assurance.
          </Text>
        </Card>
      ) : null}

      <QuoteBuilder
        lines={lines}
        onChange={setLines}
        catalogue={catalogue}
        defaultCoverageRateBps={order.patient.coverageRateBps}
        deliveryFee={DELIVERY_FEE}
        remainingCeiling={insured ? order.patient.remainingCeiling : undefined}
        formulary={order.formulary}
        showCoverage={insured}
      />

      <View className="gap-2">
        <Button
          size="lg"
          label={
            busy
              ? 'Envoi…'
              : order.kind === OrderKind.ORDONNANCE
                ? 'Envoyer le devis'
                : 'Confirmer la commande'
          }
          disabled={!canSend}
          onPress={send}
        />
        <Button variant="ghost" label="Refuser la commande" onPress={reject} />
      </View>
    </>
  );
}

function PatientCard({ order }: { order: PharmacistOrderView }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{order.patient.fullName}</CardTitle>
      </CardHeader>
      <CardContent>
        <Row label="Né(e) le" value={order.patient.dateOfBirth.toLocaleDateString('fr-FR')} />
        <Row label="Téléphone" value={order.patient.phone} />
        {isInsured(order) ? (
          <>
            <Separator />
            <Row label="Assureur" value={order.patient.insurer} />
            <Row label="Police" value={order.patient.policyNumber} />
            <Row label="Taux" value={`${order.patient.coverageRateBps / 100} %`} />
          </>
        ) : (
          <Badge variant="outline" label="Sans assurance — paiement intégral" />
        )}
        {/* The counter never learns where the package goes: the bag is sealed
            and handed to a courier. There is no address on this view to show. */}
      </CardContent>
    </Card>
  );
}

function PrescriptionCard({ order }: { order: PharmacistOrderView }) {
  const [opened, setOpened] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  async function open(index: number) {
    setOpened(true);
    // Recorded before the image is enlarged, not after: the audit trail is
    // meant to answer "who looked", and a crash mid-view is still a look.
    try {
      await pharmacistApi.recordPrescriptionView(order.id);
    } catch (e) {
      Alert.alert('Ordonnance', userMessage(e));
      return;
    }
    setViewing(index);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ordonnance</CardTitle>
      </CardHeader>
      <CardContent>
        {order.prescribingClinic ? (
          <>
            <Row label="Clinique" value={order.prescribingClinic.name} />
            {order.prescribingClinic.prescriberName ? (
              <Row label="Prescripteur" value={order.prescribingClinic.prescriberName} />
            ) : null}
            <AttestationPill status={order.attestation.status} />
          </>
        ) : (
          <Badge variant="outline" label="Aucune clinique déclarée" />
        )}

        <View className="mt-2 flex-row flex-wrap gap-3">
          {order.prescriptionImageUris.map((uri, index) => (
            <Pressable
              key={uri}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Agrandir l’ordonnance, page ${index + 1}`}
              onPress={() => void open(index)}>
              <Image
                source={{ uri }}
                style={{ width: 132, height: 176, borderRadius: 12 }}
                contentFit="cover"
                transition={150}
              />
              <View className="absolute bottom-2 right-2 h-8 w-8 items-center justify-center rounded-full bg-black/60">
                <Icon as={Maximize2} size={16} className="text-white" />
              </View>
            </Pressable>
          ))}
        </View>
        <Text variant="small">Touchez l’ordonnance pour l’agrandir.</Text>

        <PrescriptionViewer
          uris={order.prescriptionImageUris}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />

        <Text variant="muted">
          {opened
            ? 'Consultation enregistrée : le patient peut voir qui a ouvert son ordonnance.'
            : 'Toute ouverture de l’ordonnance est enregistrée et visible par le patient.'}
        </Text>
      </CardContent>
    </Card>
  );
}

function BasketCard({ order }: { order: PharmacistOrderView }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Panier du patient</CardTitle>
      </CardHeader>
      <CardContent>
        {order.requestedItems?.map((item) => (
          <View key={item.catalogueItemId} className="flex-row justify-between gap-3">
            <Text variant="small" className="flex-1">
              {item.quantity} × {item.label}
            </Text>
            <Text variant="muted">{formatGnf(item.indicativeUnitPrice)}</Text>
          </View>
        ))}
        <Separator />
        <Text variant="muted">
          Panier constitué par le patient depuis le catalogue : uniquement des produits sans
          ordonnance. Les prix affichés étaient indicatifs.
        </Text>
      </CardContent>
    </Card>
  );
}

function PaymentGate({
  order,
  busy,
  onPrepare,
}: {
  order: PharmacistOrderView;
  busy: boolean;
  onPrepare: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Préparation</CardTitle>
      </CardHeader>
      <CardContent>
        <Row
          label="Le patient a payé"
          value={order.totals ? formatGnf(order.totals.patientPaysNow) : formatGnf(gnf(0))}
        />
        <Text variant="muted">
          Les fonds sont séquestrés avant qu’aucun stock ne soit engagé. Marquez le sachet prêt
          une fois scellé — c’est ce qui déclenche l’affectation d’un coursier.
        </Text>
        <Button
          size="lg"
          variant="success"
          label={busy ? 'Enregistrement…' : 'Sachet prêt'}
          disabled={busy}
          onPress={onPrepare}
        />
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text variant="muted">{label}</Text>
      <Text variant="small" className="flex-1 text-right">
        {value}
      </Text>
    </View>
  );
}
