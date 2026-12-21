import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pharmacistApi } from '@/api/client';
import { MedicineProposals } from '@/components/medicine-proposals';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Tabs } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import {
  isDirectOrderable,
  searchCatalogue,
  type CatalogueItem,
} from '@doctoli/domain/catalogue';
import { userMessage } from '@/lib/errors';
import { dispensingLabel } from '@/lib/labels';
import { parseQuantity, type MedicineProposal } from '@doctoli/domain/medicine-proposal';
import { formatGnf, gnf } from '@doctoli/domain/money';

type Filter = 'tous' | 'libre' | 'rupture';

/**
 * Stock and prices.
 *
 * This screen is what the patient's direct-order search reads from, which is
 * why the "sans ordonnance" filter is the default view: those rows are the
 * ones a patient can actually put in a basket, and a pharmacist adjusting
 * prices should see first what the public sees.
 */
export default function CatalogueScreen() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('tous');
  const [proposals, setProposals] = useState<MedicineProposal[]>([]);
  const [editing, setEditing] = useState<{ id: string; field: 'price' | 'quantity' } | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Re-read on every visit: preparing an order moves the quantities, and
  // governance may have approved a medicine in the meantime.
  useFocusEffect(
    useCallback(() => {
      Promise.all([pharmacistApi.listCatalogue(), pharmacistApi.listProposals()]).then(
        ([catalogue, mine]) => {
          setItems(catalogue);
          setProposals(mine);
          setError(null);
        },
        (cause) => setError(userMessage(cause)),
      );
    }, []),
  );

  const visible = useMemo(() => {
    const found = searchCatalogue(items, query);
    if (filter === 'libre') return found.filter(isDirectOrderable);
    if (filter === 'rupture') return found.filter((item) => !item.inStock);
    return found;
  }, [items, query, filter]);

  async function save(change: Promise<CatalogueItem[]>) {
    try {
      setItems(await change);
      setError(null);
      setEditing(null);
    } catch (cause) {
      setError(userMessage(cause));
    }
  }

  function edit(item: CatalogueItem, field: 'price' | 'quantity') {
    const current = field === 'price' ? item.unitPrice || '' : (item.quantity ?? '');
    setEditing({ id: item.id, field });
    setDraft(String(current));
    setError(null);
  }

  function commit(item: CatalogueItem) {
    if (editing?.field === 'quantity') {
      const quantity = parseQuantity(draft);
      if (quantity === undefined) return setError('Indiquez un nombre entier, par exemple 24.');
      return save(pharmacistApi.setQuantity(item.id, quantity));
    }
    const price = Number.parseInt(draft.replace(/\D/g, ''), 10);
    if (!(price > 0)) return setError('Indiquez un prix supérieur à 0.');
    return save(pharmacistApi.setPrice(item.id, gnf(price)));
  }

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentContainerClassName="gap-4 p-tablet-margin"
        keyboardShouldPersistTaps="handled">
        <View className="gap-1">
          <Text variant="h1">Catalogue</Text>
          <Text variant="muted">
            Les prix et les disponibilités que voient les patients autour de vous.
          </Text>
        </View>

        <MedicineProposals proposals={proposals} onChange={setProposals} />

        {error && !editing ? (
          <Text variant="small" className="text-destructive">
            {error}
          </Text>
        ) : null}

        <Input placeholder="Rechercher un médicament…" value={query} onChangeText={setQuery} />

        <Tabs
          value={filter}
          onValueChange={setFilter}
          items={[
            { value: 'tous', label: 'Tous' },
            { value: 'libre', label: 'Sans ordonnance' },
            {
              value: 'rupture',
              label: 'Ruptures',
              count: items.filter((item) => !item.inStock).length,
            },
          ]}
        />

        <View className="gap-3">
          {visible.map((item) => (
            <Card key={item.id} className="gap-3 p-gutter">
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text variant="large">{item.label}</Text>
                  <Text variant="muted">
                    {item.activeIngredient} · {item.form}
                  </Text>
                </View>
                <Badge
                  variant={isDirectOrderable(item) ? 'secondary' : 'warning'}
                  label={dispensingLabel(item.dispensingClass)}
                />
              </View>

              <Separator />

              {editing?.id === item.id ? (
                <View className="flex-row items-end gap-2">
                  <View className="flex-1">
                    <Input
                      label={editing.field === 'price' ? 'Prix (GNF)' : 'Quantité en rayon'}
                      keyboardType="number-pad"
                      autoFocus
                      value={draft}
                      onChangeText={setDraft}
                      onSubmitEditing={() => commit(item)}
                      error={error ?? undefined}
                    />
                  </View>
                  <Button size="sm" label="OK" onPress={() => commit(item)} />
                  <Button
                    size="sm"
                    variant="ghost"
                    label="Annuler"
                    onPress={() => {
                      setEditing(null);
                      setError(null);
                    }}
                  />
                </View>
              ) : (
                <View className="flex-row items-center justify-between gap-3">
                  <View className="gap-1">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Modifier le prix de ${item.label}`}
                      onPress={() => edit(item, 'price')}>
                      {/* Monospaced, per the spec: a column of prices has to be
                          comparable down the page, not just readable across. */}
                      {item.unitPrice > 0 ? (
                        <Text variant="mono" className="text-headline-sm">
                          {formatGnf(item.unitPrice)}
                        </Text>
                      ) : (
                        <Text className="text-primary underline">Fixer un prix</Text>
                      )}
                    </Pressable>
                    {/* A quantity belongs to a medicine this pharmacy sells, so the price comes first. */}
                    {item.unitPrice > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Modifier la quantité de ${item.label}`}
                        onPress={() => edit(item, 'quantity')}>
                        <Text className="text-primary underline">
                          {item.quantity === undefined ? 'Compter le stock' : `${item.quantity} en rayon`}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {item.unitPrice > 0 ? (
                    <Button
                      size="sm"
                      variant={item.inStock ? 'outline' : 'destructive'}
                      label={item.inStock ? 'En stock' : 'En rupture'}
                      onPress={() => save(pharmacistApi.setStock(item.id, !item.inStock))}
                    />
                  ) : null}
                </View>
              )}
            </Card>
          ))}

          {visible.length === 0 ? (
            <Card className="items-center gap-2 p-8">
              <Text variant="h3">Aucun résultat</Text>
              <Text variant="muted" className="text-center">
                Aucun produit ne correspond à « {query} ».
              </Text>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
