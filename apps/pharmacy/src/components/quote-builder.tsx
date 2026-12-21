import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { searchCatalogue, type CatalogueItem } from '@doctoli/domain/catalogue';
import { bps, formatGnf, gnf, type Bps, type Gnf } from '@doctoli/domain/money';
import { formularyLine, type FormularyEntry } from '@doctoli/domain/pre-authorisation';
import {
  lineTotal,
  rateDiffersFromFormulary,
  totalQuote,
  type Quote,
  type QuoteLine,
} from '@doctoli/domain/quote';

/** Ids for lines added at the counter; a counter, so two quick taps never collide. */
let addedLineSeq = 0;
function nextLineId(): string {
  addedLineSeq += 1;
  return `l-ajout-${addedLineSeq}`;
}

/**
 * The devis, built line by line.
 *
 * Coverage is set per line rather than per order, because a prescription
 * routinely mixes a fully covered molecule, one covered at a reduced rate and
 * something the policy excludes outright. The totals underneath are recomputed
 * from `totalQuote` on every keystroke, so the pharmacist sees the patient's
 * share — the number that decides whether the patient accepts — while they are
 * still choosing what to dispense, not after they have sent it.
 *
 * On an insured order the totals are capped by the member's remaining annual
 * ceiling (the same split the patient's pre-authorisation and the insurer
 * invoice use), and a line picked from the catalogue takes its rate from the
 * insurer's formulary snapshot. The pharmacist may still change that rate; the
 * line then carries a warning rather than a block.
 */
export function QuoteBuilder({
  lines,
  onChange,
  catalogue,
  defaultCoverageRateBps,
  deliveryFee,
  remainingCeiling,
  formulary = [],
  /** Direct baskets are never covered, so the coverage control is pointless noise. */
  showCoverage = true,
}: {
  lines: QuoteLine[];
  onChange: (lines: QuoteLine[]) => void;
  catalogue: CatalogueItem[];
  /** The beneficiary's own rate, used for formulary entries without a fixed rate. */
  defaultCoverageRateBps: number;
  deliveryFee: number;
  /** The member's remaining annual ceiling, snapshotted on the order. Absent when uninsured. */
  remainingCeiling?: Gnf;
  /** The insurer's formulary, snapshotted on the order. */
  formulary?: FormularyEntry[];
  showCoverage?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');

  const preview: Quote = {
    lines,
    deliveryFee: gnf(deliveryFee),
    expiresAt: new Date(),
  };
  const totals = totalQuote(
    preview,
    showCoverage && remainingCeiling !== undefined ? { remaining: remainingCeiling } : undefined,
  );

  function update(id: string, patch: Partial<QuoteLine>) {
    onChange(lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function remove(id: string) {
    onChange(lines.filter((line) => line.id !== id));
  }

  function addFromCatalogue(item: CatalogueItem) {
    onChange([
      ...lines,
      {
        id: nextLineId(),
        label: item.label,
        quantity: 1,
        unitPrice: item.unitPrice,
        ...(showCoverage
          ? formularyLine(item.id, formulary, { coverageRateBps: bps(defaultCoverageRateBps) })
          : { catalogueItemId: item.id, coverageRate: bps(0) }),
      },
    ]);
    setPicking(false);
    setQuery('');
  }

  return (
    <View className="gap-3">
      {lines.map((line) => (
        <Card key={line.id} className="gap-3 p-gutter">
          <View className="flex-row items-start justify-between gap-3">
            <Text variant="small" className="flex-1">
              {line.label}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Retirer ${line.label}`}
              onPress={() => remove(line.id)}>
              <Text className="text-destructive">Retirer</Text>
            </Pressable>
          </View>

          {line.substitutedFor ? (
            <Badge variant="warning" label={`Substitution — prescrit : ${line.substitutedFor}`} />
          ) : null}

          {showCoverage && rateDiffersFromFormulary(line) ? (
            <Badge
              variant="warning"
              label={`Taux modifié — barème de l’assureur : ${(line.formularyRate ?? 0) / 100} %`}
            />
          ) : null}

          <View className="flex-row gap-3">
            <View className="w-24">
              <Input
                label="Qté"
                keyboardType="number-pad"
                value={String(line.quantity)}
                onChangeText={(value) => {
                  const quantity = Number.parseInt(value.replace(/\D/g, ''), 10);
                  update(line.id, { quantity: Number.isFinite(quantity) ? quantity : 0 });
                }}
              />
            </View>
            <View className="flex-1">
              <Input
                label="Prix unitaire (GNF)"
                keyboardType="number-pad"
                value={String(line.unitPrice)}
                onChangeText={(value) => {
                  const price = Number.parseInt(value.replace(/\D/g, ''), 10);
                  update(line.id, { unitPrice: gnf(Number.isFinite(price) ? price : 0) });
                }}
              />
            </View>
          </View>

          {showCoverage ? (
            <View className="gap-2">
              <Text variant="muted">Prise en charge</Text>
              <View className="flex-row flex-wrap gap-2">
                {COVERAGE_CHOICES.map((choice) => (
                  <Pressable
                    key={choice.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: line.coverageRate === choice.value }}
                    onPress={() => update(line.id, { coverageRate: bps(choice.value) })}>
                    <Badge
                      variant={line.coverageRate === choice.value ? 'default' : 'outline'}
                      label={choice.label}
                    />
                  </Pressable>
                ))}
              </View>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !!line.requiresPriorAuthorisation }}
                onPress={() =>
                  update(line.id, { requiresPriorAuthorisation: !line.requiresPriorAuthorisation })
                }
                className="mt-1 flex-row items-center gap-2">
                <View
                  className={
                    line.requiresPriorAuthorisation
                      ? 'h-5 w-5 items-center justify-center rounded border border-primary bg-primary'
                      : 'h-5 w-5 rounded border border-input'
                  }>
                  {line.requiresPriorAuthorisation ? (
                    <Icon as={Check} size={14} className="text-primary-foreground" />
                  ) : null}
                </View>
                <Text variant="small" className="flex-1 text-muted-foreground">
                  Accord préalable requis pour cette ligne
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Separator />
          <View className="flex-row justify-between">
            <Text variant="muted">Total ligne</Text>
            <Text variant="small">{formatGnf(lineTotal(line))}</Text>
          </View>
        </Card>
      ))}

      <Button variant="outline" label="Ajouter un médicament" onPress={() => setPicking(true)} />

      <Card className="gap-2 p-gutter">
        <Row label="Médicaments" value={formatGnf(totals.medicines)} />
        {showCoverage ? (
          <>
            <Row label="Part assurance" value={`− ${formatGnf(totals.insurerShare)}`} />
            <Row label="Ticket modérateur" value={formatGnf(totals.patientShare)} />
            {remainingCeiling !== undefined ? (
              <Row label="Plafond annuel restant" value={formatGnf(remainingCeiling)} />
            ) : null}
          </>
        ) : null}
        <Row label="Livraison" value={formatGnf(totals.deliveryFee)} />
        <Separator className="my-1" />
        <View className="flex-row justify-between">
          <Text variant="large">Le patient paie</Text>
          <Text variant="large" className="text-primary">
            {formatGnf(totals.patientPaysNow)}
          </Text>
        </View>
      </Card>

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="max-h-[80%]">
          <DialogHeader>
            <DialogTitle>Ajouter au devis</DialogTitle>
            <DialogDescription>
              Recherchez par nom commercial ou par molécule.
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Amoxicilline, paracétamol…"
            value={query}
            onChangeText={setQuery}
            autoFocus
          />
          <ScrollView className="max-h-80" keyboardShouldPersistTaps="handled">
            <View className="gap-2">
              {searchCatalogue(catalogue, query).map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  className="active:opacity-80"
                  onPress={() => addFromCatalogue(item)}>
                  <Card className="gap-1 p-3">
                    <Text variant="small">{item.label}</Text>
                    <View className="flex-row items-center justify-between">
                      <Text variant="muted">{formatGnf(item.unitPrice)}</Text>
                      {!item.inStock ? (
                        <Badge variant="destructive" label="Rupture" />
                      ) : item.quantity !== undefined ? (
                        <Text variant="muted">{item.quantity} en rayon</Text>
                      ) : null}
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <DialogFooter>
            <Button variant="ghost" label="Fermer" onPress={() => setPicking(false)} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </View>
  );
}

const COVERAGE_CHOICES: { value: Bps; label: string }[] = [
  { value: bps(0), label: '0 %' },
  { value: bps(5000), label: '50 %' },
  { value: bps(7000), label: '70 %' },
  { value: bps(8000), label: '80 %' },
  { value: bps(10000), label: '100 %' },
];

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between">
      <Text variant="muted">{label}</Text>
      <Text variant="small">{value}</Text>
    </View>
  );
}
