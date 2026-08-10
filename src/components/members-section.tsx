import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FormError, PrimaryButton, TextButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatCents } from '@/lib/money';

export type MemberLike = {
  id: string;
  display_name: string;
  linked_user_id: string | null;
  role?: string;
};

type Props = {
  members: MemberLike[];
  /** member id → in-group balance in cents (positive = they're owed, negative = they owe). */
  balancesByMember?: Record<string, number>;
  currency: string;
  currentUserId: string | undefined;
  /** Add a phantom member by name (no account needed). */
  onAddPerson: (name: string) => void | Promise<void>;
  addPending?: boolean;
  addError?: string | null;
  /** Create + share a group invite link. */
  onInvite: (memberId?: string) => void;
  invitePending?: boolean;
  inviteMessage?: string | null;
  onRemove: (memberId: string, name: string) => void;
  removeError?: string | null;
  /** Host-only: when false, the member row is read-only (no Edit / add / invite). */
  canManage?: boolean;
};

export function MembersSection({
  members,
  balancesByMember,
  currency,
  currentUserId,
  onAddPerson,
  addPending,
  addError,
  onInvite,
  invitePending,
  inviteMessage,
  onRemove,
  removeError,
  canManage = true,
}: Props) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  function submitAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAddPerson(trimmed);
    setName('');
  }

  function balanceUnder(memberId: string): { text: string; color: string } {
    const cents = balancesByMember?.[memberId] ?? 0;
    if (cents < 0) return { text: formatCents(-cents, currency), color: theme.negative };
    if (cents > 0) return { text: formatCents(cents, currency), color: theme.positive };
    return { text: 'settled', color: theme.textSecondary };
  }

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
            MEMBERS
          </ThemedText>
          <ThemedText>{members.length} total</ThemedText>
        </View>
        {canManage && (
          <TextButton title={editMode ? 'Done' : 'Edit'} onPress={() => setEditMode((e) => !e)} />
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowContent}>
        {members.map((m) => {
          const isSelf = m.linked_user_id === currentUserId;
          const isHost = m.role === 'admin';
          const bal = balanceUnder(m.id);
          return (
            <View key={m.id} style={styles.col}>
              <ThemedText type="small" numberOfLines={1} style={styles.name}>
                {m.display_name}
              </ThemedText>
              <View style={styles.avatarWrap}>
                <Avatar name={m.display_name} size={52} />
                {isHost && (
                  <View
                    style={[
                      styles.hostPill,
                      { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                    ]}>
                    <Text style={[styles.hostText, { color: theme.accent }]}>Host</Text>
                  </View>
                )}
                {editMode && !isSelf && (
                  <Pressable
                    onPress={() => onRemove(m.id, m.display_name)}
                    style={[styles.removeBadge, { backgroundColor: theme.negative }]}
                    hitSlop={6}
                    accessibilityLabel={`Remove ${m.display_name}`}>
                    <Text style={styles.removeX}>✕</Text>
                  </Pressable>
                )}
              </View>
              <ThemedText type="smallBold" numberOfLines={1} style={{ color: bal.color }}>
                {bal.text}
              </ThemedText>
            </View>
          );
        })}

        {canManage && (
          <Pressable
            onPress={() => setAddOpen((o) => !o)}
            style={styles.col}
            accessibilityLabel="Add or invite a member">
            <ThemedText type="small" style={styles.name}>
              {' '}
            </ThemedText>
            <View style={[styles.addCircle, { borderColor: theme.accent }]}>
              <Text style={[styles.addPlus, { color: theme.accent }]}>+</Text>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Add
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>

      {canManage && addOpen && (
        <View style={[styles.addPanel, { borderTopColor: theme.border }]}>
          <View style={styles.addRow}>
            <ThemedTextInput
              placeholder="Add someone by name"
              value={name}
              onChangeText={setName}
              onSubmitEditing={submitAdd}
              returnKeyType="done"
              style={styles.addInput}
            />
            <PrimaryButton
              title="Add"
              loading={addPending}
              disabled={!name.trim()}
              onPress={submitAdd}
              style={styles.addBtn}
            />
          </View>
          <FormError message={addError ?? null} />

          <Pressable
            onPress={() => onInvite()}
            disabled={invitePending}
            style={({ pressed }) => [
              styles.inviteBtn,
              { borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {invitePending ? 'Creating link…' : 'Send an invite link'}
            </ThemedText>
          </Pressable>
          {inviteMessage ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              {inviteMessage}
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              Added people don&apos;t need an account — send the link to let them join and pay.
            </ThemedText>
          )}
        </View>
      )}

      <FormError message={removeError ?? null} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  eyebrow: {
    letterSpacing: 1,
  },
  rowContent: {
    gap: Spacing.four,
    paddingVertical: Spacing.two,
    paddingRight: Spacing.two,
  },
  col: {
    width: 72,
    alignItems: 'center',
    gap: Spacing.one,
  },
  name: {
    maxWidth: 72,
    textAlign: 'center',
  },
  avatarWrap: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  hostPill: {
    position: 'absolute',
    bottom: -8,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hostText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeX: {
    color: '#ffffff',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  addCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  addPlus: {
    fontSize: 26,
    lineHeight: 30,
  },
  addPanel: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  addInput: {
    flex: 1,
    alignSelf: 'auto',
  },
  addBtn: {
    alignSelf: 'auto',
    paddingHorizontal: Spacing.four,
  },
  inviteBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
  center: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
