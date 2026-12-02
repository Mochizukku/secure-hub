import React, { useState } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { AdminSummary } from '../api/client';
import { Panel, useUiStyles } from '../components/ui';
import { useTheme } from '../theme/ThemeContext';

type Props = { summary: (AdminSummary & { latency: number }) | null; summaryError: string; reloadSummary: () => Promise<void> };

// Same two cards and wording as the web System Status view (applyStatus in app.js).
export default function AdminStatus({ summary, summaryError, reloadSummary }: Props) {
  const theme = useTheme();
  const ui = useUiStyles();
  const [refreshing, setRefreshing] = useState(false);
  const db = summaryError ? null : summary?.system.database;
  const checking = !summary && !summaryError;

  const refresh = async () => {
    setRefreshing(true);
    await reloadSummary();
    setRefreshing(false);
  };

  return <ScrollView contentContainerStyle={ui.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.colors.text} />}>
    <Panel title="Admin API">
      <Text style={ui.value}>{checking ? '—' : summaryError ? 'Unavailable' : 'Operational'}</Text>
      <Text style={ui.muted}>{checking ? 'Checking summary endpoint' : summaryError || !summary ? '/admin/api/summary' : `/admin/api/summary · ${summary.latency} ms`}</Text>
    </Panel>
    <Panel title="Database Health">
      <Text style={ui.value}>{checking ? '—' : db?.status ?? 'Unavailable'}</Text>
      <Text style={ui.muted}>{checking ? 'Checking Supabase connection' : db?.latency_ms != null ? `${db.driver.toUpperCase()} · ${db.latency_ms} ms` : 'No response'}</Text>
    </Panel>
  </ScrollView>;
}
