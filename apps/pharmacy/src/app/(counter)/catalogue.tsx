import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pharmacistApi } from '@/api/client';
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
import { dispensingLabel } from '@/lib/labels';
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
  const [editing, setEditing] = useState<string | null>(null);
  const [draftPrice, setDraftPrice] = useState('');

  useEffect(() => {
    pharmacistApi.listCatalogue().then(setItems);
  }, []);

  const visible = useMemo(() => {
    const found = searchCatalogue(items, query);
    if (filter === 'libre') return found.filter(isDirectOrderable);
    if (filter === 'rupture') return found.filter((item) => !item.inStock);
    return found;
  }, [items, query, filter]);

  async function toggleStock(item: CatalogueItem) {
    setItems(await pharmacistApi.setStock(item.id, !item.inStock));
  }

  async function commitPrice(item: CatalogueItem) {
    const parsed = Number.parseInt(draftPrice.replace(/\D/g, ''), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      setItems(await pharmacistApi.setPrice(item.id, gnf(parsed)));
    }
    setEditing(null);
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

              <View className="flex-row items-center justify-between gap-3">
                {editing === item.id ? (
                  <View className="flex-1 flex-row items-end gap-2">
                    <View className="flex-1">
                      <Input
                        label="Prix (GNF)"
                        keyboardType="number-pad"
                        autoFocus
                        value={draftPrice}
                        onChangeText={setDraftPrice}
                      />
                    </View>
                    <Button size="sm" label="OK" onPress={() => commitPrice(item)} />
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Modifier le prix de ${item.label}`}
                    onPress={() => {
                      setEditing(item.id);
                      setDraftPrice(String(item.unitPrice));
                    }}>
                    {/* Monospaced, per the spec: a column of prices has to be
                        comparable down the page, not just readable across. */}
                    <Text variant="mono" className="text-headline-sm">
                      {formatGnf(item.unitPrice)}
                    </Text>
                  </Pressable>
                )}

                <Button
                  size="sm"
                  variant={item.inStock ? 'outline' : 'destructive'}
                  label={item.inStock ? 'En stock' : 'En rupture'}
                  onPress={() => toggleStock(item)}
                />
              </View>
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
