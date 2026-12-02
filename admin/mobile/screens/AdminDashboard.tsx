import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AdminSummary, getTablePage } from '../api/client';
import { Badge, Field, formatNumber, LoadError, OutlineButton, Panel, useUiStyles } from '../components/ui';
import { useAdminData } from '../hooks/useAdminData';
import { ThemeTokens, useTheme } from '../theme/ThemeContext';

const PREVIEW_ROWS = 5;

type Props = {
  summary: AdminSummary | null;
  summaryError: string;
  reloadSummary: () => Promise<void>;
  onSignedOut: () => void;
  onOpen: (tab: 'users' | 'sessions' | 'recovery' | 'audit' | 'status') => void;
};

function Kpi({ label, value, meta, onPress }: { label: string; value: string; meta: string; onPress?: () => void }) {
  const styles = useDashboardStyles();
  const ui = useUiStyles();
  return <Pressable style={styles.kpi} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
    <Text style={ui.muted}>{label}</Text>
    <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={ui.muted}>{meta}</Text>
  </Pressable>;
}

function Sales({ sales }: { sales: AdminSummary['subscriptions'] }) {
  const styles = useDashboardStyles();
  const ui = useUiStyles();
  return <Panel title="Subscription Sales" hint="Active subscribers and estimated monthly revenue for each subscription tier">
    <Field label="Est. monthly revenue" value={sales.totals.revenue} />
    {sales.tiers.map((tier) => <View key={tier.key} style={ui.row}>
      <View style={ui.rowBetween}><Text style={ui.strong}>{tier.label}</Text><Text style={ui.muted}>{tier.price}</Text></View>
      <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${Math.min(100, Number(tier.share))}%` }]} /></View>
      <Field label="Active Subscribers" value={formatNumber(tier.subscribers)} />
      <Field label="Share of Users" value={`${Number(tier.share).toFixed(1)}%`} />
      <Field label="On Trial" value={tier.key === 'free' ? '—' : formatNumber(tier.trialing)} />
      <Field label="Est. Monthly Revenue" value={tier.revenue} />
    </View>)}
    <View style={ui.row}>
      <Text style={ui.strong}>Total</Text>
      <Field label="Active Subscribers" value={formatNumber(sales.totals.subscribers)} />
      <Field label="Paying" value={formatNumber(sales.totals.paid_subscribers)} />
      <Field label="Est. Monthly Revenue" value={sales.totals.revenue} />
    </View>
    <View style={ui.row}>
      <Text style={ui.subTitle} accessibilityRole="header">Monthly Sales</Text>
      <Text style={ui.muted}>Paid subscriptions active during each month, new subscriptions, and estimated revenue</Text>
    </View>
    {sales.monthly.map((month) => <View key={month.month} style={ui.row}>
      <View style={ui.rowBetween}><Text style={ui.strong}>{month.month}</Text><Text style={ui.fieldValue}>{month.revenue}</Text></View>
      {sales.paid_tiers.map((tier) => <Field key={tier.key} label={tier.label} value={formatNumber(month.tiers[tier.key])} />)}
      <Field label="New Subscriptions" value={formatNumber(month.new)} />
    </View>)}
    <Text style={ui.muted}>{sales.note}</Text>
  </Panel>;
}

export default function AdminDashboard({ summary, summaryError, reloadSummary, onSignedOut, onOpen }: Props) {
  const theme = useTheme();
  const styles = useDashboardStyles();
  const ui = useUiStyles();
  const fetchDevices = useCallback(() => getTablePage('devices'), []);
  const fetchAudit = useCallback(() => getTablePage('audit'), []);
  const devices = useAdminData(fetchDevices, onSignedOut);
  const audit = useAdminData(fetchAudit, onSignedOut);
  const [refreshing, setRefreshing] = useState(false);

  const reloadAll = async () => {
    setRefreshing(true);
    await Promise.all([reloadSummary(), devices.reload(), audit.reload()]);
    setRefreshing(false);
  };

  const metrics = summary?.metrics;
  const metric = (value?: number) => (metrics ? formatNumber(value) : '—');

  return <ScrollView contentContainerStyle={ui.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor={theme.colors.text} />}>
    {!!summaryError && <LoadError message={summaryError} onRetry={reloadAll} />}
    <View style={styles.kpis}>
      <Kpi label="Total / Active Users" value={metric(metrics?.users)} meta="From registered accounts" onPress={() => onOpen('users')} />
      <Kpi label="Active Sessions" value={metric(metrics?.sessions)} meta="Last 24 hours" onPress={() => onOpen('sessions')} />
      <Kpi label="Pending Lost Devices" value={metric(metrics?.devices)} meta="Requires immediate action" onPress={() => onOpen('recovery')} />
      <Kpi label="System Health" value={metrics?.health ?? '—'} meta="Live platform health" onPress={() => onOpen('status')} />
    </View>

    {summary ? <Sales sales={summary.subscriptions} />
      : !summaryError && <Panel title="Subscription Sales"><Text style={ui.muted}>Loading subscription sales…</Text></Panel>}

    <Panel title="Active Lost Device Queue" hint="Reported devices requiring security action">
      {devices.data?.rows.slice(0, PREVIEW_ROWS).map((device) => <View key={device.id} style={ui.row}>
        <View style={ui.rowBetween}><Text style={ui.strong}>{device.name}</Text><Badge label={device.status} /></View>
        <Text style={ui.muted}>{device.owner}</Text>
        <Text style={ui.mono}>{device.ip}</Text>
        <Text style={ui.muted}>{device.location}</Text>
      </View>)}
      {devices.data?.total === 0 && <Text style={ui.muted}>No devices require action.</Text>}
      {!devices.data && !devices.error && <Text style={ui.muted}>Loading devices…</Text>}
      {!!devices.error && <LoadError message={devices.error} onRetry={devices.reload} />}
      <OutlineButton label="View queue" onPress={() => onOpen('recovery')} />
    </Panel>

    <Panel title="Recent Security Audit" hint="Latest authentication and administrative events">
      {audit.data?.rows.slice(0, PREVIEW_ROWS).map((row, index) => <View key={`${row.time}-${index}`} style={ui.row}>
        <View style={ui.rowBetween}><Text style={ui.strong}>{row.action}</Text><Badge label={row.severity === 'warning' ? 'Action Required' : row.severity} /></View>
        <Text style={ui.muted}>{row.actor}</Text>
        <Text style={ui.muted}>{row.target || '—'}</Text>
        <Text style={ui.mono}>{row.time || '—'}</Text>
      </View>)}
      {audit.data?.total === 0 && <Text style={ui.muted}>No audit events recorded yet.</Text>}
      {!audit.data && !audit.error && <Text style={ui.muted}>Loading audit events…</Text>}
      {!!audit.error && <LoadError message={audit.error} onRetry={audit.reload} />}
      <OutlineButton label="View Full Audit Log" onPress={() => onOpen('audit')} />
    </Panel>
  </ScrollView>;
}

function useDashboardStyles() {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  kpi: { flexGrow: 1, flexBasis: '45%', backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.card, padding: theme.spacing.lg, gap: theme.spacing.xs },
  kpiValue: { color: theme.colors.text, fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  shareTrack: { height: 4, borderRadius: theme.radius.control, backgroundColor: theme.colors.border, overflow: 'hidden' },
  shareFill: { height: 4, backgroundColor: theme.colors.primary },
});
