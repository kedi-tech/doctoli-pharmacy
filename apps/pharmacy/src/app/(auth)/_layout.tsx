import { Stack } from 'expo-router';

/**
 * The order matters: the first screen is the one the group opens on. Left
 * undeclared, expo-router picks the shortest name, which is `otp`: the app
 * then asked for a code before any number had been entered.
 */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="phone" />
      <Stack.Screen name="otp" />
    </Stack>
  );
}
