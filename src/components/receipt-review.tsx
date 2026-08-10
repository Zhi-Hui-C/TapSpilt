import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatCents } from '@/lib/money';
import type { ScannedReceipt } from '@/lib/receipt';

/** Read-only "Check the receipt" breakdown of a scanned receipt (mockup screen 09). */
export function ReceiptReview({
  receipt,
  currency,
}: {
  receipt: ScannedReceipt;
  currency: string;
}) {
  const theme = useTheme();
  const items = receipt.line_items ?? [];

  return (
    <Card style={styles.card}>
      <ThemedText style={styles.merchant}>{receipt.merchant || 'Receipt'}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {items.length} item{items.length === 1 ? '' : 's'}
        {receipt.expense_date ? ` · ${receipt.expense_date}` : ''}
      </ThemedText>

      <View style={styles.items}>
        {items.map((li, i) => (
          <View key={i} style={[styles.itemRow, { borderBottomColor: theme.border }]}>
            <ThemedText type="small" style={styles.name} numberOfLines={2}>
              {li.description}
            </ThemedText>
            <ThemedText type="small">{formatCents(li.amount_cents, currency)}</ThemedText>
          </View>
        ))}
      </View>

      <SummaryRow label="Subtotal" cents={receipt.subtotal_cents} currency={currency} muted />
      <SummaryRow label="Tax" cents={receipt.tax_cents} currency={currency} muted />
      {receipt.tip_cents > 0 && (
        <SummaryRow label="Tip" cents={receipt.tip_cents} currency={currency} muted />
      )}
      <View style={[styles.totalRow, { borderTopColor: theme.border }]}>
        <ThemedText type="smallBold">Total</ThemedText>
        <ThemedText type="smallBold">{formatCents(receipt.total_cents, currency)}</ThemedText>
      </View>
    </Card>
  );
}

function SummaryRow({
  label,
  cents,
  currency,
  muted,
}: {
  label: string;
  cents: number;
  currency: string;
  muted?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <ThemedText type="small" themeColor={muted ? 'textSecondary' : undefined}>
        {label}
      </ThemedText>
      <ThemedText type="small" themeColor={muted ? 'textSecondary' : undefined}>
        {formatCents(cents, currency)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.one,
  },
  merchant: {
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  center: {
    textAlign: 'center',
  },
  items: {
    paddingTop: Spacing.three,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: {
    flex: 1,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: Spacing.one,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.two,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
