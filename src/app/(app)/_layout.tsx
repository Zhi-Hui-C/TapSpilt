import { Stack } from 'expo-router';

export default function AppLayout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="new-group" options={{ title: 'New group', presentation: 'modal' }} />
      <Stack.Screen
        name="change-password"
        options={{ title: 'Change password', presentation: 'modal' }}
      />
      <Stack.Screen
        name="quick-add"
        options={{ title: 'Add expense', presentation: 'modal' }}
      />
      <Stack.Screen
        name="itemized-bill"
        options={{ title: 'Split by item', presentation: 'modal' }}
      />
      <Stack.Screen name="groups" options={{ title: '' }} />
      <Stack.Screen name="activity" options={{ title: '' }} />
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
