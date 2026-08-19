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
      <Stack.Screen name="edit-profile" options={{ title: 'Edit profile' }} />
      <Stack.Screen name="payment-methods" options={{ title: 'Payment methods' }} />
      {/* The chooser draws its own grabber + title + close, so no nav header. */}
      <Stack.Screen
        name="quick-add"
        options={{ headerShown: false, presentation: 'modal' }}
      />
      {/* Draws its own grabber + back/close header, so no nav header. */}
      <Stack.Screen name="new-bill" options={{ headerShown: false, presentation: 'modal' }} />
      <Stack.Screen
        name="itemized-bill"
        options={{ title: 'Split the bill', presentation: 'modal' }}
      />
      <Stack.Screen name="group/[id]/index" options={{ title: '' }} />
      {/* Draws its own grabber + back/close header, like the quick-split flow. */}
      <Stack.Screen
        name="group/[id]/add-expense"
        options={{ headerShown: false, presentation: 'modal' }}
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
