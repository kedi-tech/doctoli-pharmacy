import { useRouter } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { authApi, MOCK_ENROLLED_PHONE } from '@/api/client';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { formatPhone, isValidGuineanMobile, normalisePhone } from '@doctoli/domain/session';

/**
 * The only way into the app.
 *
 * There is no "créer un compte" here and there should not be one: an officine
 * is enrolled by DÔCTÔLI once its licence has been checked, so an unknown
 * number is turned away with the number to call rather than offered a form.
 */
const REFUSALS: Record<string, string> = {
  unknown_account:
    'Aucun comptoir n’est enregistré avec ce numéro. Contactez DÔCTÔLI pour inscrire votre officine.',
  account_suspended: 'Ce comptoir est suspendu. Contactez DÔCTÔLI.',
};

export default function PhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const valid = isValidGuineanMobile(phone);

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await authApi.requestOtp(phone);
      if (!result.ok) {
        setError(REFUSALS[result.reason]);
        return;
      }
      router.push({
        pathname: '/(auth)/otp',
        params: { challengeId: result.challenge.challengeId, phone: normalisePhone(phone) },
      });
    } catch {
      setError('Impossible d’envoyer le code. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <View className="gap-1">
        <Text variant="h2">Connexion</Text>
        <Text variant="muted">
          Le comptoir reçoit les ordonnances et les commandes directes des patients autour de vous.
        </Text>
      </View>

      <View className="gap-4">
        <Input
          label="Numéro du comptoir"
          value={formatPhone(phone)}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoFocus
          placeholder="6XX XX XX XX"
          error={error}
          hint="Le numéro enregistré auprès de l’Ordre des pharmaciens."
        />
        <Button size="lg" disabled={!valid || busy} onPress={submit}>
          <Icon as={Phone} size={20} className="text-primary-foreground" />
          <Text>{busy ? 'Envoi…' : 'Recevoir le code'}</Text>
        </Button>
      </View>

      {/* Visible only because this build talks to the mock; the real one has
          no enrolled numbers to give away. */}
      {MOCK_ENROLLED_PHONE ? (
        <Text variant="muted" className="text-center">
          Démonstration : le comptoir inscrit est le {formatPhone(MOCK_ENROLLED_PHONE)}.
        </Text>
      ) : null}
    </AuthShell>
  );
}
