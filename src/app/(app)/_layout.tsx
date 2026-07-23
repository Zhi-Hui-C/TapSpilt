import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { PENDING_INVITE_KEY } from '@/app/join/[token]';

export default function AppLayout() {
  const router = useRouter();

  // If the user hit an invite link before signing in, finish the join now.
  useEffect(() => {
    AsyncStorage.getItem(PENDING_INVITE_KEY).then((token) => {
      if (token) {
        AsyncStorage.removeItem(PENDING_INVITE_KEY);
        router.push(`/join/${token}`);
      }
    });
  }, [router]);

  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="new-group" options={{ title: 'New group', presentation: 'modal' }} />
      <Stack.Screen
        name="quick-add"
        options={{ title: 'Add expense', presentation: 'modal' }}
      />
      <Stack.Screen name="group/[id]/index" options={{ title: '' }} />
      <Stack.Screen
        name="group/[id]/add-expense"
        options={{ title: 'Add expense', presentation: 'modal' }}
      />
      <Stack.Screen
        name="group/[id]/settle"
        options={{ title: 'Settle up', presentation: 'modal' }}
      />
      <Stack.Screen name="group/[id]/expense/[expenseId]/index" options={{ title: 'Expense' }} />
      <Stack.Screen
        name="group/[id]/expense/[expenseId]/edit"
        options={{ title: 'Edit expense', presentation: 'modal' }}
      />
    </Stack>
  );
}
