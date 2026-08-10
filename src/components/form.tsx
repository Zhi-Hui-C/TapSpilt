import { forwardRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  type PressableProps,
  type TextInputProps,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Kept for back-compat; prefer the theme `accent` token. */
export const AccentColor = '#4B45E0';

export const ThemedTextInput = forwardRef<TextInput, TextInputProps>(function ThemedTextInput(
  { style, ...rest },
  ref
) {
  const theme = useTheme();
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={theme.textSecondary}
      style={[
        styles.input,
        {
          color: theme.text,
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
        },
        style,
      ]}
      {...rest}
    />
  );
});

type PrimaryButtonProps = PressableProps & {
  title: string;
  loading?: boolean;
};

export function PrimaryButton({ title, loading, disabled, style, ...rest }: PrimaryButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme.ink },
        (pressed || disabled || loading) && styles.buttonDimmed,
        typeof style === 'function' ? undefined : style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={theme.onInk} />
      ) : (
        <ThemedText style={[styles.buttonLabel, { color: theme.onInk }]}>{title}</ThemedText>
      )}
    </Pressable>
  );
}

type TextButtonProps = PressableProps & {
  title: string;
  /** `accent` = indigo action ("New"); `muted` = quiet action ("Edit manually"). */
  tone?: 'accent' | 'muted';
};

export function TextButton({ title, tone = 'accent', style, ...rest }: TextButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      style={({ pressed }) => [pressed && styles.buttonDimmed, typeof style === 'function' ? undefined : style]}
      {...rest}>
      <ThemedText
        style={[styles.textButtonLabel, { color: tone === 'accent' ? theme.accent : theme.textSecondary }]}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <ThemedText type="small" style={styles.error}>
      {message}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  input: {
    alignSelf: 'stretch',
    borderRadius: Radius.item,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  button: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    paddingVertical: 16,
  },
  buttonDimmed: {
    opacity: 0.6,
  },
  buttonLabel: {
    fontWeight: 600,
    fontSize: 16,
  },
  textButtonLabel: {
    fontWeight: 600,
    fontSize: 15,
  },
  error: {
    color: '#e5484d',
    textAlign: 'center',
  },
});
