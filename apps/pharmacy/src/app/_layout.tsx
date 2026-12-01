import '@/global.css';

import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BrandSplash } from '@/components/brand-splash';
import { SessionProvider, useSession } from '@/hooks/use-session';

// Held until the session restore finishes; `BrandSplash` releases it.
SplashScreen.preventAutoHideAsync();

/**
 * One place decides where a launch lands: an unauthenticated tablet goes to
 * the sign-in screen, a signed-in one to the counter. Guards scattered across
 * screens are how a build ends up with one route that forgot to check.
 */
function useAuthRedirect(loading: boolean) {
  const { session } = useSession();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const [group] = segments as readonly (string | undefined)[];

    if (!session) {
      if (group !== '(auth)') router.replace('/(auth)/phone');
      return;
    }

    // Only bounce a signed-in counter off sign-in or off the bare root.
    // Anything else — the order screen, a future settings route — is a
    // legitimate destination, and a guard that redirects everything it does
    // not recognise silently breaks every route added after it.
    if (group === '(auth)' || group === undefined) router.replace('/(counter)');
  }, [loading, session, segments, router]);
}

function RootNavigator() {
  const { loading } = useSession();
  useAuthRedirect(loading);

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(counter)" />
        <Stack.Screen name="order/[id]" options={{ headerShown: false, presentation: 'card' }} />
      </Stack>

      {/* Covers the window in which the session is still being restored, so a
          signed-in counter never sees the login screen flash past. */}
      <BrandSplash ready={!loading} />
    </>
  );
}

export default function RootLayout() {
  const { colorScheme } = useColorScheme();

  return (
    <SafeAreaProvider>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <SessionProvider>
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
