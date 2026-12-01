import { CameraView, useCameraPermissions } from 'expo-camera';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';

import { pharmacistApi } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Tabs } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { isInsured, type PharmacistOrderView, type PublicOrderId } from '@doctoli/domain/dto';
import { formatGnf } from '@doctoli/domain/money';
import { partitionQueue, useQueue } from '@/hooks/use-queue';
import { userMessage } from '@/lib/errors';
import { invoiceIdOf } from '@/lib/invoice';
import type { RetraitAttempt } from '@/lib/retrait';

type Mode = 'coursier' | 'retrait';

const FAILURES: Record<string, string> = {
  unknown_code: 'Ce code coursier n’est pas reconnu.',
  wrong_order: 'Ce code ne correspond pas à cette commande.',
  not_prepared: 'Le sachet n’est pas encore marqué prêt.',
  retrait_order: 'Cette commande est à retirer au comptoir par le patient.',
};

const TABULAR = { fontVariant: ['tabular-nums' as const] };

/**
 * The handover, in its two shapes.
 *
 * "Remise au coursier" is checkpoint 1: the scan protects the pharmacy as much
 * as the patient — it is what makes "the package never arrived" answerable
 * with a time, a courier id and a signature rather than with two people's
 * recollections. The typed-code fallback exists because a counter in Conakry
 * loses connectivity and camera focus more often than anyone plans for.
 *
 * "Retrait par le patient" is the pickup: the patient shows their member QR or
 * reads out the 6-digit code from their app, and that check is the proof of
 * delivery the insurer's invoice carries. Only pickup orders are listed there,
 * and the mock refuses a delivery order even if a screen offered one.
 */
export default function RemiseScreen() {
  const insets = useSafeAreaInsets();
  const { orders } = useQueue();
  const [mode, setMode] = useState<Mode>('coursier');

  const ready = useMemo(() => partitionQueue(orders).aRemettre, [orders]);
  const livraisons = ready.filter((order) => order.fulfilment === 'livraison');
  const retraits = ready.filter((order) => order.fulfilment === 'retrait');

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentContainerClassName="gap-4 p-tablet-margin"
        keyboardShouldPersistTaps="handled">
        <View className="gap-1">
          <Text variant="h1">Remises</Text>
          <Text variant="muted">
            {mode === 'coursier'
              ? 'Scannez le badge du coursier, ou saisissez son code, pour confirmer la sortie du sachet.'
              : 'Scannez le QR assuré du patient, ou saisissez son code de retrait à 6 chiffres.'}
          </Text>
        </View>

        <Tabs
          value={mode}
          onValueChange={setMode}
          items={[
            { value: 'coursier', label: 'Remise au coursier', count: livraisons.length },
            { value: 'retrait', label: 'Retrait par le patient', count: retraits.length },
          ]}
        />

        {mode === 'coursier' ? (
          <CourierHandover ready={livraisons} />
        ) : (
          <PatientPickup ready={retraits} />
        )}
      </ScrollView>
    </View>
  );
}

/* ---------------------------------------------------------------- courier */

function CourierHandover({ ready }: { ready: PharmacistOrderView[] }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string | null>(null);

  const target = ready.find((order) => order.id === selectedId) ?? ready[0] ?? null;

  async function submit(rawCode: string) {
    if (!target) return;
    setError(undefined);
    const result = await pharmacistApi.handOverToCourier(target.id, rawCode);
    if (!result.ok) {
      setError(FAILURES[result.reason]);
      return;
    }
    setDone(target.id);
    setCode('');
    setSelectedId(null);
  }

  return (
    <>
      {done ? (
        <Card className="border-success bg-success-container p-gutter">
          <Text variant="small" className="text-success">
            {done} remise au coursier. Le patient est notifié et le suivi démarre.
          </Text>
        </Card>
      ) : null}

      {!target ? (
        <EmptyState
          badge="Rien à remettre"
          title="Aucun sachet en attente de coursier"
          body="Une commande en livraison apparaît ici dès qu’elle est marquée prête au comptoir."
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{target.id}</CardTitle>
            </CardHeader>
            <CardContent className="items-center gap-3">
              {/* The label QR the courier scans on their side. It carries the
                  public order id and nothing else — no patient, no medicine. */}
              <View className="rounded-xl bg-white p-4">
                <QRCode value={`doctoli:pickup:${target.id}`} size={148} />
              </View>
              <Text variant="muted" className="text-center">
                Étiquette du sachet — le coursier la scanne pour prendre en charge.
              </Text>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vérifier le coursier</CardTitle>
            </CardHeader>
            <CardContent>
              {permission?.granted ? (
                <View className="h-56 overflow-hidden rounded-xl border border-border">
                  <CameraView
                    style={{ flex: 1 }}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={({ data }) => {
                      const scanned = data.replace('doctoli:courier:', '');
                      if (scanned && scanned !== code) {
                        setCode(scanned);
                        submit(scanned);
                      }
                    }}
                  />
                </View>
              ) : (
                <Button
                  variant="outline"
                  label="Autoriser l’appareil photo"
                  onPress={requestPermission}
                />
              )}

              <Separator />

              <Input
                label="Code coursier"
                placeholder="CRS-0000"
                autoCapitalize="characters"
                value={code}
                onChangeText={setCode}
                error={error}
                hint="À utiliser quand la caméra ou le réseau ne suit pas."
              />
              <Button
                label="Confirmer la remise"
                disabled={code.trim().length < 4}
                onPress={() => submit(code)}
              />
            </CardContent>
          </Card>

          <OtherOrders
            ready={ready}
            current={target}
            onSelect={(order) => {
              setSelectedId(order.id);
              setError(undefined);
            }}
          />
        </>
      )}
    </>
  );
}

/* ----------------------------------------------------------------- pickup */

type PickupDone = {
  orderId: PublicOrderId;
  patient: string;
  /** Set only when the handover really produced an invoice (an insurer share above zero). */
  invoice?: { id: string; insurerName: string };
};

function PatientPickup({ ready }: { ready: PharmacistOrderView[] }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<PickupDone | null>(null);
  const busy = useRef(false);
  const lastScan = useRef<string | null>(null);

  const target = ready.find((order) => order.id === selectedId) ?? ready[0] ?? null;

  async function submit(attempt: RetraitAttempt) {
    if (!target || busy.current) return;
    busy.current = true;
    setError(undefined);
    try {
      const result = await pharmacistApi.handOverRetrait(target.id, attempt);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      // Name the invoice only if it exists: an insured order whose covered
      // lines all fell to the patient (ceiling used up) produces none.
      const invoiceId = invoiceIdOf(target.id);
      const invoice = isInsured(target)
        ? (await pharmacistApi.listInvoices()).find((i) => i.id === invoiceId)
        : undefined;
      setDone({
        orderId: target.id,
        patient: target.patient.fullName,
        invoice: invoice ? { id: invoice.id, insurerName: invoice.insurerName } : undefined,
      });
      setOtp('');
      setScanning(false);
      setSelectedId(null);
      lastScan.current = null;
    } catch (caught) {
      setError(userMessage(caught));
    } finally {
      busy.current = false;
    }
  }

  return (
    <>
      {done ? (
        <Card className="border-success bg-success-container p-gutter">
          <Text variant="small" className="text-success">
            {done.orderId} remise à {done.patient}.
            {done.invoice
              ? ` La facture ${done.invoice.id} est envoyée à ${done.invoice.insurerName}.`
              : ''}
          </Text>
        </Card>
      ) : null}

      {!target ? (
        <EmptyState
          badge="Aucun retrait"
          title="Aucun patient attendu au comptoir"
          body="Une commande à retirer apparaît ici dès qu’elle est marquée prête."
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <View className="flex-row items-center justify-between gap-2">
                <CardTitle>{target.id}</CardTitle>
                <Badge variant="secondary" label="Retrait au comptoir" />
              </View>
            </CardHeader>
            <CardContent className="gap-1">
              <Text variant="small">{target.patient.fullName}</Text>
              {isInsured(target) ? (
                <>
                  <Text variant="muted">
                    {`${target.patient.insurer} · ${target.patient.memberNumber}`}
                  </Text>
                  {target.totals ? (
                    <Text variant="muted" style={TABULAR}>
                      {`Part patient réglée : ${formatGnf(target.totals.patientShare)} · Part assureur : ${formatGnf(target.totals.insurerShare)}`}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text variant="muted">Sans assurance</Text>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vérifier le patient</CardTitle>
            </CardHeader>
            <CardContent>
              {!permission?.granted ? (
                <Button
                  variant="outline"
                  label="Autoriser l’appareil photo"
                  onPress={requestPermission}
                />
              ) : scanning ? (
                <View className="h-56 overflow-hidden rounded-xl border border-border">
                  <CameraView
                    style={{ flex: 1 }}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={({ data }) => {
                      // The camera reports the same code many times a second;
                      // check each distinct QR once.
                      if (!data || data === lastScan.current) return;
                      lastScan.current = data;
                      submit({ kind: 'qr', raw: data });
                    }}
                  />
                </View>
              ) : (
                <Button
                  variant="outline"
                  label="Scanner le QR assuré"
                  onPress={() => {
                    lastScan.current = null;
                    setScanning(true);
                  }}
                />
              )}

              <Separator />

              <Input
                label="Code de retrait"
                placeholder="000000"
                keyboardType="number-pad"
                maxLength={7}
                value={otp}
                onChangeText={setOtp}
                error={error}
                hint="Les 6 chiffres affichés dans l’application du patient."
              />
              <Button
                label="Remettre au patient"
                disabled={otp.replace(/\D/g, '').length !== 6}
                onPress={() => submit({ kind: 'otp', code: otp })}
              />
            </CardContent>
          </Card>

          <OtherOrders
            ready={ready}
            current={target}
            onSelect={(order) => {
              setSelectedId(order.id);
              setError(undefined);
              setOtp('');
              lastScan.current = null;
            }}
          />
        </>
      )}
    </>
  );
}

/* ----------------------------------------------------------------- shared */

function EmptyState({ badge, title, body }: { badge: string; title: string; body: string }) {
  return (
    <Card className="items-center gap-2 p-8">
      <Badge variant="outline" label={badge} />
      <Text variant="h3" className="text-center">
        {title}
      </Text>
      <Text variant="muted" className="text-center">
        {body}
      </Text>
    </Card>
  );
}

function OtherOrders({
  ready,
  current,
  onSelect,
}: {
  ready: PharmacistOrderView[];
  current: PharmacistOrderView;
  onSelect: (order: PharmacistOrderView) => void;
}) {
  if (ready.length < 2) return null;
  return (
    <View className="gap-2">
      <Text variant="h3">Autres sachets prêts</Text>
      {ready
        .filter((order) => order.id !== current.id)
        .map((order) => (
          <Button
            key={order.id}
            variant="outline"
            label={`${order.id} — ${order.patient.fullName}`}
            onPress={() => onSelect(order)}
          />
        ))}
    </View>
  );
}
