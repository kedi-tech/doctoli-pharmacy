import Constants from 'expo-constants';
import {
  BadgeCheck,
  Building2,
  LogOut,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { formatPhone } from '@doctoli/domain/session';
import { useSession } from '@/hooks/use-session';

/**
 * The counter's own record, and the only way out of the app.
 *
 * Everything here is read-only: the officine's name, licence and address are
 * what DÔCTÔLI verified at enrolment, and a counter that could edit them could
 * dispense under a licence nobody checked. Corrections go through support,
 * which is why the number to call is on the page rather than in a manual.
 *
 * Signing out is deliberately behind a confirmation. The tablet is shared by a
 * shift, the session is the audit trail's identity, and a mis-tap that drops
 * it mid-morning costs the pharmacist an SMS round-trip to get back to a queue
 * that is still ticking.
 */
export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { session, signOut } = useSession();
  const [confirming, setConfirming] = useState(false);

  const pharmacy = session?.pharmacy;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        style={{ paddingTop: insets.top }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentContainerClassName="gap-4 p-tablet-margin">
        <View className="gap-1">
          <Text variant="h1">Profil</Text>
          <Text variant="muted">Le compte sous lequel ce comptoir dispense.</Text>
        </View>

        <Card className="gap-4 p-gutter">
          <View className="flex-row items-center gap-4">
            <View className="h-16 w-16 items-center justify-center rounded-lg bg-primary-container">
              <Icon as={Building2} size={30} className="text-primary-container-foreground" />
            </View>
            <View className="flex-1 gap-1">
              <Text variant="h3">{pharmacy?.name ?? 'Comptoir'}</Text>
              <View className="flex-row">
                <Badge variant="secondary" label="Officine agréée" />
              </View>
            </View>
          </View>

          <Separator />

          <View className="gap-3">
            <Row
              icon={BadgeCheck}
              label="Numéro d’inscription à l’Ordre"
              value={pharmacy?.licenceNumber ?? '—'}
              mono
            />
            <Row icon={MapPin} label="Adresse" value={pharmacy?.addressDescription ?? '—'} />
            <Row
              icon={Phone}
              label="Numéro du comptoir"
              value={session ? formatPhone(session.phone) : '—'}
              mono
            />
          </View>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Au comptoir</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Row
              icon={UserRound}
              label="Personne au comptoir"
              value={pharmacy?.staffName ?? '—'}
            />
            {/* Said plainly, because the patient sees this name on their side:
                a pharmacist should know their name travels with the act. */}
            <Text variant="muted">
              Chaque ouverture d’ordonnance est enregistrée à ce nom et visible par le patient.
              Pour changer la personne au comptoir, contactez DÔCTÔLI.
            </Text>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Assistance</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Row icon={ShieldCheck} label="Support DÔCTÔLI" value="622 00 00 01" mono />
            <Row icon={ShieldCheck} label="Version" value={`DÔCTÔLI Pharmacy ${version}`} />
          </CardContent>
        </Card>

        <Button variant="outline" size="lg" onPress={() => setConfirming(true)}>
          <Icon as={LogOut} size={20} className="text-destructive" />
          <Text className="text-destructive">Se déconnecter</Text>
        </Button>
      </ScrollView>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Se déconnecter ?</DialogTitle>
            <DialogDescription>
              Il faudra un nouveau code SMS pour rouvrir le comptoir. Les commandes en cours
              restent dans la file : elles ne sont pas annulées.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" label="Annuler" onPress={() => setConfirming(false)} />
            <Button
              variant="destructive"
              onPress={() => {
                setConfirming(false);
                signOut();
              }}>
              <Icon as={LogOut} size={20} className="text-destructive-foreground" />
              <Text>Se déconnecter</Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </View>
  );
}

/** A labelled fact about the account: icon, uppercase label, value. */
function Row({
  icon,
  label,
  value,
  mono,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View className="flex-row items-start gap-3">
      <View className="h-9 w-9 items-center justify-center rounded-md bg-muted">
        <Icon as={icon} size={18} className="text-structure" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text variant="label">{label}</Text>
        <Text variant={mono ? 'mono' : 'small'} className="text-foreground">
          {value}
        </Text>
      </View>
    </View>
  );
}
