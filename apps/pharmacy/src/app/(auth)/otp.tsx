import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { authApi } from '@/api/client';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { formatPhone } from '@doctoli/domain/session';
import { useSession } from '@/hooks/use-session';
import { goBackOr } from '@doctoli/domain/navigation';

const REASONS: Record<string, string> = {
  invalid_code: 'Code incorrect.',
  expired: 'Ce code a expiré. Demandez-en un nouveau.',
  too_many_attempts: 'Trop de tentatives. Réessayez dans quelques minutes.',
};

export default function OtpScreen() {
  const router = useRouter();
  const { setSession } = useSession();
  const { challengeId, phone } = useLocalSearchParams<{ challengeId: string; phone: string }>();

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // No number or no challenge means no code was ever sent: start from the number.
  useEffect(() => {
    if (!challengeId || !phone) router.replace('/(auth)/phone');
  }, [challengeId, phone, router]);

  async function submit() {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(undefined);
    const result = await authApi.verifyOtp(challengeId ?? '', code);
    setBusy(false);

    if (!result.ok) {
      setError(REASONS[result.reason]);
      return;
    }
    setSession(result.session);
    router.replace('/(counter)');
  }

  /**
   * A fresh challenge for the same number. Needed whenever the app reopens on
   * this screen: the pending challenge lived in memory and is gone, so the
   * old one can only ever come back "expired".
   */
  async function resend() {
    if (busy || !phone) return;
    setBusy(true);
    setError(undefined);
    const result = await authApi.requestOtp(phone);
    setBusy(false);
    if (!result.ok) {
      setError('Impossible d’envoyer un nouveau code. Modifiez le numéro.');
      return;
    }
    setCode('');
    router.setParams({ challengeId: result.challenge.challengeId });
  }

  return (
    <AuthShell>
      <View className="gap-1">
        <Text variant="h2">Code de vérification</Text>
        <Text variant="muted">Envoyé au {formatPhone(phone ?? '')} par SMS.</Text>
      </View>

      <View className="gap-4">
        <Input
          label="Code à 6 chiffres"
          value={code}
          onChangeText={(next) => setCode(next.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoFocus
          maxLength={6}
          placeholder="000000"
          className="h-16 text-center font-mono text-2xl tracking-[8px]"
          error={error}
        />
        <Button
          label={busy ? 'Vérification…' : 'Valider'}
          size="lg"
          disabled={code.length !== 6 || busy}
          onPress={submit}
        />
        <Button variant="outline" label="Renvoyer le code" disabled={busy} onPress={resend} />
        <Button
          variant="ghost"
          label="Modifier le numéro"
          onPress={() => goBackOr(router, '/(auth)/phone')}
        />
      </View>

      {/* Visible only because this build talks to the mock; the real one has
          no way to know the code. */}
      <Text variant="muted" className="text-center">
        Démonstration : le code est {DEMO_OTP_CODE}.
      </Text>
    </AuthShell>
  );
}
