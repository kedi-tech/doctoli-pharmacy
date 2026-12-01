import { Tabs } from 'expo-router';
import { useWindowDimensions } from 'react-native';

import { CounterNav } from '@/components/counter-nav';

export default function CounterLayout() {
  const { width } = useWindowDimensions();

  return (
    <Tabs
      // On a docked tablet the navigation is a rail down the left, so the tab
      // bar has to lay out beside the screen rather than under it.
      tabBar={(props) => <CounterNav {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: width >= 700 ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: 'transparent' },
      }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="catalogue" />
      <Tabs.Screen name="remise" />
      <Tabs.Screen name="factures" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
