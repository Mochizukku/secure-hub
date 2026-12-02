import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { getTablePage, TableColumn, TableQuery, TableRows } from '../api/client';
import DeviceActions from '../components/DeviceActions';
import ReceiptButton from '../components/ReceiptButton';
import TableFilters, { isFiltered, UpdateQuery } from '../components/TableFilters';
import { Badge, Field, formatNumber, LoadError, OutlineButton, Panel, useUiStyles } from '../components/ui';
import { useAdminData } from '../hooks/useAdminData';
import { useTheme } from '../theme/ThemeContext';

type TableKey = keyof TableRows;

type Actions = { openHistory: (email: string) => void; onChanged: () => Promise<void>; onSignedOut: () => void };

type TableView<Table extends TableKey> = {
  title: string;
  hint: string;
  loading: string;
  empty: [string, string?];
  emptyFiltered: [string, string?];
  row: (row: TableRows[Table], actions: Actions) => ReactNode;
};

// Titles, labels, and messages match dashboard.blade.php and app.js on the web.
const VIEWS: { [Table in TableKey]: TableView<Table> } = {
  users: {
    title: 'User Management',
    hint: 'Registered accounts, subscription tiers, and connected applications',
    loading: 'Loading users…',
    empty: ['No active users found.'],
    emptyFiltered: ['No users match this filter.'],
    row: (user, { openHistory }) => <>
      <Heading title={user.name} badge={user.plan ?? '—'} subtitle={user.email} />
      <Field label="Connected Apps" value={formatNumber(user.apps)} />
      <Field label="Paired Devices" value={`${formatNumber(user.devices)} device${user.devices === 1 ? '' : 's'}`} />
      <Field label="Joined" value={user.created_at ?? '—'} />
      <OutlineButton label="View history" onPress={() => openHistory(user.email)} />
    </>,
  },
  purchases: {
    title: 'Purchase History',
    hint: 'Every subscription a user has bought: the month, tier, and when it expires',
    loading: 'Loading purchases…',
    empty: ['No subscription purchases yet.'],
    emptyFiltered: ['No purchases match this filter.'],
    row: (purchase, { onSignedOut }) => <>
      <Heading title={purchase.user_name || purchase.user_email} badge={purchase.status} subtitle={purchase.user_email} />
      <Field label="Month" value={purchase.month} />
      <Field label="Tier" value={purchase.plan} />
      <Field label="Price" value={purchase.price} />
      <Field label="Started" value={purchase.started} />
      <Field label="Expiration" value={purchase.expiry_state === 'expired' ? `${purchase.expires} · Expired` : purchase.expires} />
      <ReceiptButton purchaseId={purchase.id} onSignedOut={onSignedOut} />
    </>,
  },
  sessions: {
    title: 'Active Sessions',
    hint: 'Authenticated web sessions and paired mobile instances',
    loading: 'Loading sessions…',
    empty: ['No active sessions in the last 24 hours.'],
    emptyFiltered: ['No sessions match this filter.'],
    row: (session) => <>
      <Heading title={session.user} />
      <Field label="OS / Device" value={session.device ?? 'Unknown'} />
      <Field label="Browser / Client" value={session.client} />
      <Field label="IP Address" value={session.ip} />
      <Field label="Last Seen" value={session.last_seen} />
    </>,
  },
  devices: {
    title: 'Lost Device Recovery',
    hint: 'Pending instance token revocations',
    loading: 'Loading recovery devices…',
    empty: ['No pending recovery devices', 'All registered devices are active or recovered.'],
    emptyFiltered: ['No devices match this filter', 'Try another filter or clear it.'],
    row: (device, { onChanged, onSignedOut }) => <>
      <Heading title={device.name} badge={device.status} subtitle={device.owner} />
      <Mono>{device.ip}</Mono>
      <Muted>{device.location}</Muted>
      <DeviceActions device={device} onChanged={onChanged} onSignedOut={onSignedOut} />
    </>,
  },
  audit: {
    title: 'Security Audit Trail',
    hint: 'Live authentication and verification stream',
    loading: 'Loading audit events…',
    empty: ['No audit events recorded yet.'],
    emptyFiltered: ['No audit events match this filter.'],
    row: (event) => <>
      <Heading title={event.action} badge={event.severity === 'warning' ? 'Action Required' : event.severity} subtitle={event.actor} />
      <Mono>{event.target || '—'}</Mono>
      <Mono>{event.time || '—'}</Mono>
    </>,
  },
};

function Heading({ title, badge, subtitle }: { title: string; badge?: string; subtitle?: string }) {
  const ui = useUiStyles();
  return <>
    <View style={ui.rowBetween}><Text style={ui.strong}>{title}</Text>{!!badge && <Badge label={badge} />}</View>
    {!!subtitle && <Text style={ui.muted}>{subtitle}</Text>}
  </>;
}

function Muted({ children }: { children: string }) {
  return <Text style={useUiStyles().muted}>{children}</Text>;
}

function Mono({ children }: { children: string }) {
  return <Text style={useUiStyles().mono}>{children}</Text>;
}

/** First and last page, plus one either side of the current page. */
function pageWindow(current: number, last: number) {
  const pages: Array<number | null> = [];
  for (let page = 1; page <= last; page += 1) {
    if (page === 1 || page === last || Math.abs(page - current) <= 1) pages.push(page);
    else if (pages[pages.length - 1] !== null) pages.push(null);
  }
  return pages;
}

type Props<Table extends TableKey> = {
  table: Table;
  query: TableQuery;
  onQuery: UpdateQuery;
  badge?: string;
  reloadSummary: () => Promise<void>;
  onSignedOut: () => void;
  onOpenHistory: (email: string) => void;
};

const NO_COLUMNS: TableColumn[] = [];

export default function AdminTable<Table extends TableKey>({ table, query, onQuery, badge, reloadSummary, onSignedOut, onOpenHistory }: Props<Table>) {
  const theme = useTheme();
  const ui = useUiStyles();
  const view: TableView<Table> = VIEWS[table];
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { page, column, value, search } = query;
  const key = JSON.stringify([page, column, value, search]);
  const fetchPage = useCallback(async () => ({ ...await getTablePage(table, { page, column, value, search }), key }), [table, page, column, value, search, key]);
  const { data, error, loading, reload } = useAdminData(fetchPage, onSignedOut);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [page]);

  const reloadAll = async () => {
    await Promise.all([reload(), reloadSummary()]);
  };

  const refresh = async () => {
    setRefreshing(true);
    await reloadAll();
    setRefreshing(false);
  };

  // Rows from another filter or page must not stay under the new one after a failure.
  const current = data && (data.key === key || !error) ? data : null;
  const [emptyTitle, emptyHint] = isFiltered(query) ? view.emptyFiltered : view.empty;
  const goTo = (next: number) => onQuery((previous) => ({ ...previous, page: next }));

  return <ScrollView ref={scroll} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.colors.text} />}>
    <Panel title={view.title} hint={view.hint} badge={badge}>
      <TableFilters table={table} columns={data?.columns ?? NO_COLUMNS} query={query} onQuery={onQuery} onSignedOut={onSignedOut} />
      {!!error && <LoadError message={error} onRetry={refresh} />}
      {!data && !error && <Text style={ui.muted}>{view.loading}</Text>}
      {!!current && <View style={[ui.rows, current.key !== key && ui.disabled]} accessibilityState={{ busy: loading }}>
        {current.rows.map((row, index) => <View key={'id' in row ? `row-${row.id}` : `${current.page}-${index}`} style={ui.row}>{view.row(row, { openHistory: onOpenHistory, onChanged: reloadAll, onSignedOut })}</View>)}
        {current.total === 0 && current.key === key && <View style={ui.row}>
          <Text style={ui.strong}>{emptyTitle}</Text>
          {!!emptyHint && <Text style={ui.muted}>{emptyHint}</Text>}
        </View>}
        <View style={ui.row}>
          <Text style={ui.muted}>{current.total ? `Showing ${formatNumber(current.from)}–${formatNumber(current.to)} of ${formatNumber(current.total)}` : 'No results'}</Text>
          {current.last_page > 1 && <>
            <View style={ui.pages}>
              {pageWindow(current.page, current.last_page).map((item, index) => item === null
                ? <Text key={`gap-${index}`} style={ui.muted}>…</Text>
                : <OutlineButton key={item} label={String(item)} accessibilityLabel={`Page ${item}`} compact disabled={loading || item === current.page} onPress={() => goTo(item)} />)}
            </View>
            <View style={ui.rowBetween}>
              <OutlineButton label="‹ Prev" accessibilityLabel="Previous page" disabled={loading || current.page <= 1} onPress={() => goTo(current.page - 1)} />
              <OutlineButton label="Next ›" accessibilityLabel="Next page" disabled={loading || current.page >= current.last_page} onPress={() => goTo(current.page + 1)} />
            </View>
          </>}
        </View>
      </View>}
    </Panel>
  </ScrollView>;
}
