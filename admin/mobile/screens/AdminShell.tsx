import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { AdminPreferences, getPreferences, getSummary, logout, PreferenceSettings, TableQuery, TableRows } from '../api/client';
import { EMPTY_QUERY } from '../components/TableFilters';
import { Badge, formatNumber, OutlineButton, useUiStyles } from '../components/ui';
import { useAdminData } from '../hooks/useAdminData';
import { buildTheme, THEME, ThemeProvider, ThemeTokens, useTheme } from '../theme/ThemeContext';
import AdminDashboard from './AdminDashboard';
import AdminPersonalize from './AdminPersonalize';
import AdminStatus from './AdminStatus';
import AdminTable from './AdminTable';

type TableKey = keyof TableRows;

type Tab = 'dashboard' | 'users' | 'purchases' | 'sessions' | 'recovery' | 'audit' | 'status' | 'personalize';

// Same order, labels, and copy as the web sidebar (dashboard.blade.php and
// viewCopy in app.js). Only tabs built for mobile are listed.
const TABS: Array<{ key: Tab; label: string; title: string; description: string; table?: TableKey }> = [
  { key: 'dashboard', label: 'Dashboard', title: 'Security Overview', description: 'Monitor users, sessions, recovery requests, subscription sales, and platform health.' },
  { key: 'users', label: 'User Management', title: 'User Management', description: 'Registered accounts, subscription tiers, and connected applications.', table: 'users' },
  { key: 'purchases', label: 'Purchase History', title: 'Purchase History', description: 'Every subscription purchase with its month, tier, and expiration.', table: 'purchases' },
  { key: 'sessions', label: 'Active Sessions', title: 'Active Sessions', description: 'Authenticated web sessions and paired mobile instances.', table: 'sessions' },
  { key: 'recovery', label: 'Lost Device Recovery', title: 'Lost Device Recovery', description: 'Pending instance token revocations and device security actions.', table: 'devices' },
  { key: 'audit', label: 'Security Audit', title: 'Security Audit Trail', description: 'Live authentication and administrative verification stream.', table: 'audit' },
  { key: 'status', label: 'System Status', title: 'System Status', description: 'Authentication, database, and real-time transport health.' },
  { key: 'personalize', label: 'Theme & Personalization', title: 'Theme & Personalization', description: 'Choose how the admin console looks for your account.' },
];

const SUMMARY_REFRESH_MS = 60000;

const fetchSummary = async () => {
  const startedAt = Date.now();
  const summary = await getSummary();
  return { ...summary, latency: Date.now() - startedAt };
};

type Preferences = {
  settings: PreferenceSettings | null;
  error: string;
  reload: () => Promise<void>;
  draft: AdminPreferences | null;
  setDraft: (draft: AdminPreferences | null) => void;
  onSaved: (preferences: AdminPreferences) => void;
};

type Props = { onSignedOut: () => void };

function ShellContent({ onSignedOut, preferences }: Props & { preferences: Preferences }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const ui = useUiStyles();
  const startPage = preferences.settings?.preferences.start_page;
  const [tab, setTab] = useState<Tab>(() => TABS.find((item) => item.key === startPage)?.key ?? 'dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  // Each table keeps its filters and page while the admin moves between tabs.
  const [queries, setQueries] = useState<Partial<Record<TableKey, TableQuery>>>({});
  const { data: summary, error, reload } = useAdminData(fetchSummary, onSignedOut);

  // The web console refreshes the summary every minute.
  useEffect(() => {
    const timer = setInterval(reload, SUMMARY_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const current = TABS.find((item) => item.key === tab) ?? TABS[0];
  const health = error ? 'System Degraded'
    : !summary ? 'Checking…'
      : summary.system.database.status === 'Operational' ? 'System Operational' : 'System Degraded';

  useEffect(() => {
    if (tab === 'dashboard') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('dashboard');
      return true;
    });
    return () => subscription.remove();
  }, [tab]);

  const updateQuery = (table: TableKey, update: (query: TableQuery) => TableQuery) =>
    setQueries((all) => ({ ...all, [table]: update(all[table] ?? EMPTY_QUERY) }));

  const openHistory = (email: string) => {
    updateQuery('purchases', () => ({ ...EMPTY_QUERY, column: 'user', value: email, valueLabel: email }));
    open('purchases');
  };

  const tableBadge = (table: TableKey) => {
    if (table === 'audit') return 'Live';
    if (!summary) return undefined;
    if (table === 'sessions') return `${formatNumber(summary.metrics.sessions)} active`;
    return table === 'devices' ? `${formatNumber(summary.metrics.devices)} pending` : undefined;
  };

  const { table } = current;

  const open = (next: Tab) => {
    setTab(next);
    setMenuOpen(false);
  };

  const signOut = async () => {
    setMenuOpen(false);
    await logout().catch(() => undefined);
    onSignedOut();
  };

  return <SafeAreaView style={styles.safeArea}>
    <View style={styles.header}>
      <View style={ui.flex}>
        <Text style={styles.title} accessibilityRole="header">{current.title}</Text>
        <Text style={ui.muted}>{current.description}</Text>
      </View>
      <OutlineButton label="Menu" onPress={() => setMenuOpen(true)} />
    </View>

    <View style={ui.flex}>
      {table
        ? <AdminTable key={table} table={table} query={queries[table] ?? EMPTY_QUERY} onQuery={(update) => updateQuery(table, update)} badge={tableBadge(table)} reloadSummary={reload} onSignedOut={onSignedOut} onOpenHistory={openHistory} />
        : tab === 'status' ? <AdminStatus summary={summary} summaryError={error} reloadSummary={reload} />
        : tab === 'personalize' ? <AdminPersonalize settings={preferences.settings} draft={preferences.draft} setDraft={preferences.setDraft} onSaved={preferences.onSaved} loadError={preferences.error} reload={preferences.reload} onSignedOut={onSignedOut} />
        : <AdminDashboard summary={summary} summaryError={error} reloadSummary={reload} onSignedOut={onSignedOut} onOpen={open} />}
    </View>

    <Modal visible={menuOpen} animationType="none" onRequestClose={() => setMenuOpen(false)} statusBarTranslucent>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View style={ui.flex}>
            <Text style={styles.title}>SECURITY ADMIN</Text>
            <View style={styles.health}><View style={styles.dot} /><Text style={ui.muted}>{health}</Text></View>
          </View>
          <OutlineButton label="Close" onPress={() => setMenuOpen(false)} />
        </View>
        <ScrollView contentContainerStyle={styles.menu}>
          {TABS.map((item) => <React.Fragment key={item.key}>{item.key === 'personalize' && <View style={styles.nav} accessibilityRole="none" />}<Pressable style={[styles.menuItem, item.key === tab && styles.menuItemActive]} onPress={() => open(item.key)} accessibilityRole="tab" accessibilityState={{ selected: item.key === tab }}>
            <Text style={ui.strong}>{item.label}</Text>
            {item.key === 'sessions' && !!summary && <Badge label={formatNumber(summary.metrics.sessions)} />}
            {item.key === 'recovery' && !!summary && <Badge label={formatNumber(summary.metrics.devices)} />}
            {item.key === 'status' && <View style={styles.dot} />}
          </Pressable></React.Fragment>)}
        </ScrollView>
        <View style={styles.footer}>
          <Text style={ui.strong}>{summary?.adminName ?? 'Admin'}</Text>
          <OutlineButton label="Sign out" onPress={signOut} />
        </View>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

export default function AdminShell(props: Props) {
  const deviceScheme = useColorScheme();
  const fetched = useAdminData(getPreferences, props.onSignedOut);
  const { data: settings, setData } = fetched;
  const [draft, setDraft] = useState<AdminPreferences | null>(null);
  const active = draft ?? settings?.preferences ?? null;
  const theme = useMemo(() => buildTheme(active, deviceScheme), [active, deviceScheme]);

  const onSaved = useCallback((saved: AdminPreferences) => {
    setData((current) => (current ? { ...current, preferences: saved } : current));
  }, [setData]);

  // Wait for the saved choices so the console opens on the right page and colors.
  if (!settings && !fetched.error) return <View style={styles.loading} />;

  return <ThemeProvider value={theme}>
    <StatusBar barStyle={theme.scheme === 'light' ? 'dark-content' : 'light-content'} />
    <ShellContent {...props} preferences={{ settings, error: fetched.error, reload: fetched.reload, draft, setDraft, onSaved }} />
  </ThemeProvider>;
}

const styles = StyleSheet.create({ loading: { flex: 1, backgroundColor: THEME.colors.background } });

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  // SafeAreaView only insets on iOS; Android draws behind the status bar.
  safeArea: { flex: 1, backgroundColor: theme.colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg, padding: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  title: { color: theme.colors.text, fontSize: 20, fontWeight: '600' },
  health: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.accent },
  menu: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  menuItem: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border },
  nav: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  menuItemActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.surface },
  footer: { padding: theme.spacing.lg, gap: theme.spacing.md, borderTopWidth: 1, borderTopColor: theme.colors.border },
});
