import { useLocalSearchParams, useRouter } from 'expo-router';

import { ExpenseForm } from '@/components/expense-form';
import { useSession } from '@/lib/auth-context';
import { useCreateExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const createExpense = useCreateExpense(id!);

  if (!group) return null;

  return (
    <ExpenseForm
      members={group.members.map((m) => ({
        id: m.id,
        display_name: m.display_name,
        isSelf: m.linked_user_id === session?.user.id,
      }))}
      currency={group.default_currency}
      submitLabel="Save"
      pending={createExpense.isPending}
      onSubmit={async (values) => {
        await createExpense.mutateAsync({
          ...values,
          currency: group.default_currency,
        });
        router.back();
      }}
    />
  );
}
