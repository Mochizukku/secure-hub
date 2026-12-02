import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AdminPreferences, isUnauthorized, logout, PreferenceSettings, savePreferences } from '../api/client';
import { Badge, LoadError, OutlineButton, Panel, PrimaryButton, useUiStyles } from '../components/ui';
import { accentColor, ThemeTokens, useTheme } from '../theme/ThemeContext';

// Labels from dashboard.blade.php ($themeLabels, $densityLabels, $navItems).
const LABELS: Record<string, string> = {
  dark: 'Dark', light: 'Light', system: 'Match my device', comfortable: 'Comfortable', compact: 'Compact',
  dashboard: 'Dashboard', users: 'User Management', purchases: 'Purchase History', sessions: 'Active Sessions',
  recovery: 'Lost Device Recovery', audit: 'Security Audit', status: 'System Status',
};

const label = (value: string) => LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1);

type Props = {
  settings: PreferenceSettings | null;
  draft: AdminPreferences | null;
  setDraft: (draft: AdminPreferences | null) => void;
  onSaved: (preferences: AdminPreferences) => void;
  loadError: string;
  reload: () => Promise<void>;
  onSignedOut: () => void;
};

export default function AdminPersonalize({ settings, draft, setDraft, onSaved, loadError, reload, onSignedOut }: Props) {
  const theme = useTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [state, setState] = useState<'idle' | 'saving' | 'failed' | 'saved'>('idle');

  if (!settings) {
    return <ScrollView contentContainerStyle={ui.content}>
      {loadError ? <LoadError message={loadError} onRetry={reload} /> : <Text style={ui.muted}>Loading preferences…</Text>}
    </ScrollView>;
  }

  const saved = settings.preferences;
  const current = draft ?? saved;
  const changed = (Object.keys(saved) as Array<keyof AdminPreferences>).some((key) => saved[key] !== current[key]);
  const status = state === 'saving' ? 'Saving…' : state === 'failed' ? 'Not saved — try again' : changed ? 'Unsaved changes' : 'Saved';

  // Changes preview right away, like the web form.
  const choose = (key: keyof AdminPreferences, value: string) => {
    if (state !== 'saving') setState('idle');
    setDraft({ ...current, [key]: value });
  };

  const save = async () => {
    setState('saving');
    try {
      const result = await savePreferences(current);
      onSaved(result.preferences);
      setDraft(null);
      setState('saved');
    } catch (e) {
      if (isUnauthorized(e)) {
        await logout().catch(() => undefined);
        onSignedOut();
        return;
      }
      setState('failed');
    }
  };

  const group = (key: keyof AdminPreferences, title: string, hint?: string) => <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={title}>
    <Text style={ui.subTitle}>{title}</Text>
    <View style={styles.choices}>
      {settings.options[key].map((value) => {
        const selected = current[key] === value;
        return <Pressable key={value} style={[styles.choice, selected && styles.selected]} onPress={() => choose(key, value)} accessibilityRole="radio" accessibilityState={{ checked: selected, selected }}>
          {key === 'accent' && <View style={[styles.swatch, { backgroundColor: accentColor(value) }]} />}
          <Text style={ui.strong}>{label(value)}</Text>
        </Pressable>;
      })}
    </View>
    {!!hint && <Text style={ui.muted}>{hint}</Text>}
  </View>;

  return <ScrollView contentContainerStyle={ui.content}>
    <Panel title="Theme & Personalization" hint="These settings change how the console looks for your admin account only. Changes preview right away." badge={status}>
      {group('theme', 'Theme', '"Match my device" follows your phone\'s light or dark setting.')}
      {group('accent', 'Accent color')}
      {group('density', 'Density', 'Compact fits more table rows on the screen.')}
      {group('start_page', 'Start page', 'The page the console opens on after you sign in.')}
      <Text style={ui.muted}>Saved for your admin account, so the web console uses the same choices.</Text>
      <PrimaryButton label={state === 'saving' ? 'Saving…' : 'Save preferences'} disabled={state === 'saving'} onPress={save} />
      <OutlineButton label="Reset to default" disabled={state === 'saving'} onPress={() => { setState('idle'); setDraft({ ...settings.defaults }); }} />
    </Panel>
    {state === 'saved' && !changed && <View accessibilityLiveRegion="polite"><Badge label="Your display preferences were saved." /></View>}
  </ScrollView>;
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  group: { gap: theme.spacing.sm, borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: theme.spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  choice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background },
  selected: { borderColor: theme.colors.primary },
  swatch: { width: 12, height: 12, borderRadius: 6 },
});
