import React, { ReactNode, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ThemeTokens, useTheme } from '../theme/ThemeContext';

export const formatNumber = (value: number | null | undefined) => Number(value ?? 0).toLocaleString();

export function useUiStyles() {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

export function Panel({ title, hint, badge, children }: { title: string; hint?: string; badge?: string; children: ReactNode }) {
  const styles = useUiStyles();
  return <View style={styles.panel}>
    <View style={styles.rowBetween}>
      <Text style={[styles.panelTitle, styles.flex]} accessibilityRole="header">{title}</Text>
      {!!badge && <Badge label={badge} />}
    </View>
    {!!hint && <Text style={styles.muted}>{hint}</Text>}
    {children}
  </View>;
}

export function Badge({ label }: { label: string }) {
  const styles = useUiStyles();
  return <View style={styles.badge}><Text style={styles.badgeText}>{label}</Text></View>;
}

export function Field({ label, value }: { label: string; value: string }) {
  const styles = useUiStyles();
  return <View style={styles.rowBetween}><Text style={styles.muted}>{label}</Text><Text style={styles.fieldValue}>{value}</Text></View>;
}

export function OutlineButton({ label, onPress, disabled = false, compact = false, accessibilityLabel }: { label: string; onPress: () => void; disabled?: boolean; compact?: boolean; accessibilityLabel?: string }) {
  const styles = useUiStyles();
  return <Pressable style={[styles.outlineButton, compact && styles.compact, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }}>
    <Text style={styles.outlineButtonText}>{label}</Text>
  </Pressable>;
}

export function PrimaryButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useUiStyles();
  return <Pressable style={[styles.primaryButton, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}>
    <Text style={styles.primaryButtonText}>{label}</Text>
  </Pressable>;
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const styles = useUiStyles();
  return <View style={styles.card} accessibilityRole="alert">
    <Text style={styles.body}>{message}</Text>
    <OutlineButton label="Try again" onPress={onRetry} />
  </View>;
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xl, gap: theme.spacing.lg },
  panel: { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.card, padding: theme.spacing.lg, gap: theme.spacing.md },
  panelTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '600' },
  subTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  card: { borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.card, padding: theme.spacing.lg, gap: theme.spacing.sm },
  row: { borderTopColor: theme.colors.border, borderTopWidth: 1, paddingTop: theme.spacing.md, gap: theme.spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  strong: { color: theme.colors.text, fontSize: 14, fontWeight: '500', flexShrink: 1 },
  body: { color: theme.colors.text, fontSize: 13 },
  muted: { color: theme.colors.textMuted, fontSize: 12 },
  mono: { color: theme.colors.textMuted, fontSize: 12, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  fieldValue: { color: theme.colors.text, fontSize: 13, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
  badge: { borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.control, paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs },
  badgeText: { color: theme.colors.text, fontSize: 12, fontWeight: '500' },
  outlineButton: { minHeight: 44, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.control, paddingHorizontal: theme.spacing.lg, alignItems: 'center', justifyContent: 'center' },
  outlineButtonText: { color: theme.colors.text, fontSize: 14, fontWeight: '500' },
  primaryButton: { minHeight: 44, borderRadius: theme.radius.control, paddingHorizontal: theme.spacing.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
  primaryButtonText: { color: theme.colors.onPrimary, fontSize: 14, fontWeight: '600' },
  value: { color: theme.colors.text, fontSize: 20, fontWeight: '600' },
  compact: { minWidth: 44, paddingHorizontal: theme.spacing.sm },
  rows: { gap: theme.spacing.md },
  pages: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.xs },
  disabled: { opacity: 0.5 },
});
