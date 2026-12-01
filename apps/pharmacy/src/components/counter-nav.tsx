import { ClipboardList, Cross, PackageCheck, Pill, ReceiptText, UserRound } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * The counter's navigation, in two shapes.
 *
 * A pharmacy tablet sits in a dock in landscape, where a bottom bar wastes the
 * one dimension that is scarce and puts the controls where a hand resting on
 * the counter covers them. Above 700dp this becomes a rail down the left, the
 * same breakpoint the patient app uses for its two-pane layouts. Below it —
 * a phone, a small tablet held in portrait — it stays a bottom bar.
 */

const ICONS: Record<string, LucideIcon> = {
  index: ClipboardList,
  catalogue: Pill,
  remise: PackageCheck,
  factures: ReceiptText,
  profile: UserRound,
};

const LABELS: Record<string, string> = {
  index: 'File d’attente',
  catalogue: 'Catalogue',
  remise: 'Remises',
  factures: 'Factures',
  profile: 'Profil',
};

/**
 * Typed structurally rather than against `@react-navigation/bottom-tabs`:
 * expo-router owns its navigator and does not re-export those types, and this
 * bar only ever touches the three fields below.
 */
export type CounterNavProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  emitter: {
    emit(event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }): { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
};

export function CounterNav({ state, emitter, navigateToTab }: CounterNavProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rail = width >= 700;

  const items = state.routes.map((route, index) => {
    const focused = state.index === index;
    return {
      key: route.key,
      name: route.name,
      focused,
      onPress: () => {
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        // Re-pressing the current tab does not navigate again.
        if (!focused && !event.defaultPrevented) navigateToTab(route.key);
      },
    };
  });

  if (rail) {
    return (
      <View
        style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}
        className="w-56 gap-1 border-r border-border bg-card px-3">
        <View className="mb-4 flex-row items-center gap-2.5 px-3">
          <View className="h-9 w-9 items-center justify-center rounded-md bg-primary">
            <Icon as={Cross} size={20} className="text-primary-foreground" />
          </View>
          <View>
            <Text className="text-headline-sm text-primary">DÔCTÔLI</Text>
            <Text variant="label" className="text-structure">
              Comptoir
            </Text>
          </View>
        </View>
        {items.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.focused }}
            onPress={item.onPress}
            className={cn(
              // The active rail item is solid Medical Green: on a tablet
              // docked across a counter, a tint is not readable at that angle.
              'h-12 flex-row items-center gap-3 rounded-md px-3',
              item.focused ? 'bg-primary' : 'active:bg-muted',
            )}>
            <Icon
              as={ICONS[item.name] ?? ClipboardList}
              size={22}
              className={cn(item.focused ? 'text-primary-foreground' : 'text-muted-foreground')}
            />
            <Text
              className={cn(
                'text-body-md font-semibold',
                item.focused ? 'text-primary-foreground' : 'text-muted-foreground',
              )}>
              {LABELS[item.name] ?? item.name}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View
      style={{ paddingBottom: insets.bottom }}
      className="flex-row border-t border-border bg-card">
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: item.focused }}
          onPress={item.onPress}
          className="h-16 flex-1 items-center justify-center gap-0.5">
          <Icon
            as={ICONS[item.name] ?? ClipboardList}
            size={22}
            className={cn(item.focused ? 'text-primary' : 'text-muted-foreground')}
          />
          <Text
            className={cn(
              'text-label-sm',
              item.focused ? 'font-semibold text-primary' : 'text-muted-foreground',
            )}>
            {LABELS[item.name] ?? item.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
