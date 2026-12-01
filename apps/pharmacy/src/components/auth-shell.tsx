import { Cross, ShieldCheck } from 'lucide-react-native';
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

/**
 * The counter's sign-in frame: a brand panel beside a form card, both floating
 * on the cool canvas.
 *
 * It splits at the same 700dp breakpoint the counter navigation uses. Below
 * that — a phone, or a small tablet held upright — the brand panel would eat
 * the fold, so it collapses to a wordmark above the form and the card takes
 * the width.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const split = width >= 700;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background">
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
        contentContainerClassName="grow justify-center px-tablet-margin"
        keyboardShouldPersistTaps="handled">
        <View
          className={
            split
              ? 'mx-auto w-full max-w-5xl flex-row items-stretch gap-gutter'
              : 'mx-auto w-full max-w-md gap-gutter'
          }>
          {split ? (
            <Card className="flex-1 justify-between p-8">
              <View className="gap-4">
                <View className="h-12 w-12 items-center justify-center rounded-lg bg-primary">
                  <Icon as={Cross} size={26} className="text-primary-foreground" />
                </View>
                <Text className="text-display-lg text-primary">Gestion de pharmacie moderne.</Text>
                <Text variant="lead">
                  Un comptoir conçu pour la précision, la rapidité et la fiabilité : ordonnances
                  entrantes, devis, préparation et remise au coursier.
                </Text>
              </View>
              <View className="flex-row items-center gap-2">
                <Icon as={ShieldCheck} size={16} className="text-structure" />
                <Text variant="label" className="text-structure">
                  Système sécurisé et conforme
                </Text>
              </View>
            </Card>
          ) : (
            <View className="items-center gap-1">
              <Text className="text-headline-md tracking-[2px] text-primary">DÔCTÔLI</Text>
              <Text variant="label">Pharmacy</Text>
            </View>
          )}

          <Card className={split ? 'flex-1 gap-6 p-8' : 'gap-6 p-6'}>{children}</Card>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
