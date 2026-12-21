import { useState } from 'react';
import { View } from 'react-native';

import { pharmacistApi } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { userMessage } from '@/lib/errors';
import {
  joinForm,
  MEDICINE_FORMS,
  parseQuantity,
  type MedicineProposal,
} from '@doctoli/domain/medicine-proposal';
import { formatGnf, gnf } from '@doctoli/domain/money';

/** Proposing a medicine the shared catalogue lacks, and what became of earlier ones. */
export function MedicineProposals({
  proposals,
  onChange,
}: {
  proposals: MedicineProposal[];
  onChange: (proposals: MedicineProposal[]) => void;
}) {
  const [open, setOpen] = useState(false);
  // An approved medicine is in the catalogue below; listing it here again says nothing.
  const pendingOrRefused = proposals.filter((p) => p.status !== 'approuve');

  return (
    <View className="gap-3">
      {open ? (
        <ProposalForm
          onCancel={() => setOpen(false)}
          onSent={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      ) : (
        <Button label="Ajouter un médicament" onPress={() => setOpen(true)} />
      )}

      {pendingOrRefused.length > 0 ? (
        <Card className="gap-3 p-gutter">
          <Text variant="large">Mes propositions</Text>
          {pendingOrRefused.map((p) => (
            <View key={p.id} className="flex-row items-start justify-between gap-3">
              <View className="flex-1 gap-1">
                <Text>{p.name}</Text>
                <Text variant="muted">
                  {p.form} · {formatGnf(p.unitPrice)} · {p.quantity} en rayon
                </Text>
                {p.reason ? (
                  <Text variant="small" className="text-destructive">
                    Motif : {p.reason}
                  </Text>
                ) : null}
              </View>
              <Badge
                variant={p.status === 'refuse' ? 'destructive' : 'warning'}
                label={p.status === 'refuse' ? 'Refusé' : 'En attente'}
              />
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function ProposalForm({
  onCancel,
  onSent,
}: {
  onCancel: () => void;
  onSent: (proposals: MedicineProposal[]) => void;
}) {
  const [name, setName] = useState('');
  const [form, setForm] = useState<string>(MEDICINE_FORMS[0]!);
  const [packaging, setPackaging] = useState('');
  // Unanswered until the pharmacist says so: a default here could put a
  // prescription medicine in front of the reviewer as free to sell.
  const [prescriptionRequired, setPrescriptionRequired] = useState<boolean>();
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  function chooseSale(required: boolean) {
    setPrescriptionRequired(required);
    setError(undefined);
  }

  async function send() {
    const unitPrice = Number.parseInt(price.replace(/\D/g, ''), 10);
    const units = parseQuantity(quantity);
    if (!name.trim()) return setError('Indiquez le nom et le dosage.');
    if (prescriptionRequired === undefined) return setError('Précisez si une ordonnance est nécessaire.');
    if (!(unitPrice > 0)) return setError('Indiquez un prix supérieur à 0.');
    if (units === undefined) return setError('Indiquez la quantité en rayon, par exemple 24.');
    setSending(true);
    setError(undefined);
    try {
      onSent(
        await pharmacistApi.proposeMedicine({
          name: name.trim(),
          form: joinForm(form, packaging),
          prescriptionRequired,
          unitPrice: gnf(unitPrice),
          quantity: units,
        }),
      );
    } catch (cause) {
      setError(userMessage(cause));
      setSending(false);
    }
  }

  return (
    <Card className="gap-4 p-gutter">
      <View className="gap-1">
        <Text variant="large">Ajouter un médicament</Text>
        <Text variant="muted">
          DÔCTÔLI vérifie chaque nouveau médicament. Une fois approuvé, il apparaît dans votre catalogue.
        </Text>
      </View>

      <Input label="Nom et dosage" placeholder="Amlodipine 5 mg" maxLength={160} value={name} onChangeText={setName} />

      <View className="gap-1.5">
        <Text variant="label">Forme</Text>
        <View className="flex-row flex-wrap gap-2">
          {MEDICINE_FORMS.map((f) => (
            <Choice key={f} label={f} selected={f === form} onPress={() => setForm(f)} />
          ))}
        </View>
      </View>

      <Input
        label="Conditionnement"
        placeholder="boîte de 30"
        maxLength={60}
        value={packaging}
        onChangeText={setPackaging}
      />

      <View className="gap-1.5">
        <Text variant="label">Vente</Text>
        <View className="flex-row flex-wrap gap-2">
          <Choice
            label="Sans ordonnance"
            selected={prescriptionRequired === false}
            onPress={() => chooseSale(false)}
          />
          <Choice
            label="Sur ordonnance"
            selected={prescriptionRequired === true}
            onPress={() => chooseSale(true)}
          />
        </View>
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Input label="Prix (GNF)" keyboardType="number-pad" maxLength={9} value={price} onChangeText={setPrice} />
        </View>
        <View className="flex-1">
          <Input label="Quantité" keyboardType="number-pad" maxLength={5} value={quantity} onChangeText={setQuantity} />
        </View>
      </View>

      {error ? (
        <Text variant="small" className="text-destructive">
          {error}
        </Text>
      ) : null}

      <Button label={sending ? 'Envoi…' : 'Envoyer pour approbation'} disabled={sending} onPress={send} />
      <Button variant="ghost" label="Annuler" disabled={sending} onPress={onCancel} />
    </Card>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Button
      size="sm"
      variant={selected ? 'structure' : 'outline'}
      accessibilityState={{ selected }}
      label={label}
      onPress={onPress}
    />
  );
}
