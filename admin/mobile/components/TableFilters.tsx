import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { getTableValues, TableColumn, TableQuery, TableRows } from '../api/client';
import { useAdminData } from '../hooks/useAdminData';
import { ThemeTokens, useTheme } from '../theme/ThemeContext';
import { formatNumber, LoadError, OutlineButton, useUiStyles } from './ui';

export const EMPTY_QUERY: TableQuery = { page: 1, column: '', value: '', valueLabel: '', search: '' };

export const isFiltered = (query: TableQuery) => Boolean(query.search || (query.column && query.value));

type Option = { value: string; label: string; count: number | null };

export type UpdateQuery = (update: (query: TableQuery) => TableQuery) => void;

type Props = {
  table: keyof TableRows;
  columns: TableColumn[];
  query: TableQuery;
  onQuery: UpdateQuery;
  onSignedOut: () => void;
};

/** "All" + columns, then that column's values, plus search: same filters as the web toolbar. */
export default function TableFilters({ table, columns, query, onQuery, onSignedOut }: Props) {
  const theme = useTheme();
  const styles = useFilterStyles();
  const [picker, setPicker] = useState<'column' | 'value' | null>(null);
  const [search, setSearch] = useState(query.search);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const changeSearch = (text: string) => {
    setSearch(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onQuery((current) => ({ ...current, search: text.trim(), page: 1 })), 300);
  };

  const clear = () => {
    clearTimeout(timer.current);
    setSearch('');
    onQuery(() => EMPTY_QUERY);
  };

  const columnOptions: Option[] = [
    { value: '', label: 'All', count: null },
    ...columns.filter((column) => column.filterable).map((column) => ({ value: column.key, label: column.label, count: null })),
  ];
  const columnLabel = columnOptions.find((option) => option.value === query.column)?.label ?? query.column;
  const valueLabel = query.value ? query.valueLabel : 'All values';

  const selectColumn = (column: string) => {
    setPicker(null);
    onQuery((current) => (current.column === column ? current : { ...current, column, value: '', valueLabel: '', page: 1 }));
  };

  const selectValue = (option: Option) => {
    setPicker(null);
    onQuery((current) => ({ ...current, value: option.value, valueLabel: option.value ? option.label : '', page: 1 }));
  };

  return <View style={styles.toolbar}>
    <PickerButton label="Filter by column" value={columnLabel} disabled={!columns.length} onPress={() => setPicker('column')} />
    {!!query.column && <PickerButton label="Filter value" value={valueLabel} onPress={() => setPicker('value')} />}
    <TextInput style={styles.input} value={search} onChangeText={changeSearch} placeholder="Search this table…" placeholderTextColor={theme.colors.textMuted} accessibilityLabel="Search this table" maxLength={100} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
    {(isFiltered(query) || !!query.column) && <OutlineButton label="Clear filters" onPress={clear} />}

    {picker === 'column' && <PickerModal title="Filter by column" onClose={() => setPicker(null)}>
      <OptionList options={columnOptions} selected={query.column} onSelect={(option) => selectColumn(option.value)} />
    </PickerModal>}
    {picker === 'value' && <PickerModal title={columnLabel} onClose={() => setPicker(null)}>
      <ValueOptions table={table} query={query} onSelect={selectValue} onSignedOut={onSignedOut} />
    </PickerModal>}
  </View>;
}

function ValueOptions({ table, query, onSelect, onSignedOut }: { table: keyof TableRows; query: TableQuery; onSelect: (option: Option) => void; onSignedOut: () => void }) {
  const theme = useTheme();
  const ui = useUiStyles();
  const styles = useFilterStyles();
  const [text, setText] = useState('');
  const [serverSearch, setServerSearch] = useState('');
  const { column } = query;
  const fetchValues = useCallback(async () => ({ ...await getTableValues(table, column, serverSearch), serverSearch }), [table, column, serverSearch]);
  const { data, error, reload } = useAdminData(fetchValues, onSignedOut);

  // Short lists are filtered here; long ones (over 200 values) ask the server.
  const longList = !!data && (data.truncated || data.serverSearch !== '');
  useEffect(() => {
    if (!longList) return undefined;
    const timer = setTimeout(() => setServerSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [longList, text]);

  const term = longList ? '' : text.trim().toLowerCase();
  const values: Option[] = data?.values ?? [];
  const missing = query.value && !data?.serverSearch && !values.some((option) => option.value === query.value);
  const known: Option[] = missing ? [{ value: query.value, label: query.valueLabel, count: null }, ...values] : values;
  const matches = term ? known.filter((option) => `${option.label} ${option.value}`.toLowerCase().includes(term)) : known;
  const options: Option[] = term ? matches : [{ value: '', label: 'All values', count: null }, ...matches];

  return <View style={ui.flex}>
    <View style={styles.searchRow}>
      <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Search values…" placeholderTextColor={theme.colors.textMuted} accessibilityLabel="Search values" maxLength={100} autoCapitalize="none" autoCorrect={false} />
    </View>
    {error ? <View style={styles.searchRow}><LoadError message="Values unavailable" onRetry={reload} /></View>
      : !data ? <Text style={[ui.muted, styles.searchRow]}>Loading values…</Text>
        : <OptionList options={options} selected={query.value} onSelect={onSelect} note={[
          matches.length ? '' : 'No matching values',
          data.truncated ? 'Showing the first 200. Type to search all.' : '',
        ].filter(Boolean).join(' ')} />}
  </View>;
}

function OptionList({ options, selected, onSelect, note = '' }: { options: Option[]; selected: string; onSelect: (option: Option) => void; note?: string }) {
  const ui = useUiStyles();
  const styles = useFilterStyles();
  return <FlatList
    data={options}
    keyExtractor={(option, index) => `${index}-${option.value}`}
    keyboardShouldPersistTaps="handled"
    contentContainerStyle={styles.list}
    ListFooterComponent={note ? <Text style={ui.muted}>{note}</Text> : undefined}
    renderItem={({ item }) => <Pressable style={[styles.option, item.value === selected && styles.optionSelected]} onPress={() => onSelect(item)} accessibilityRole="radio" accessibilityState={{ selected: item.value === selected, checked: item.value === selected }}>
      <Text style={ui.strong}>{item.label}</Text>
      {item.count !== null && <Text style={ui.muted}>{formatNumber(item.count)}</Text>}
    </Pressable>}
  />;
}

function PickerButton({ label, value, onPress, disabled = false }: { label: string; value: string; onPress: () => void; disabled?: boolean }) {
  const ui = useUiStyles();
  const styles = useFilterStyles();
  return <Pressable style={[styles.option, disabled && ui.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityState={{ disabled }}>
    <Text style={ui.strong} numberOfLines={1}>{value}</Text>
    <Text style={ui.muted}>▾</Text>
  </Pressable>;
}

function PickerModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ui = useUiStyles();
  const styles = useFilterStyles();
  return <Modal visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <SafeAreaView style={styles.modal}>
      <View style={[ui.rowBetween, styles.searchRow]}>
        <Text style={[ui.panelTitle, ui.flex]} accessibilityRole="header">{title}</Text>
        <OutlineButton label="Close" onPress={onClose} />
      </View>
      {children}
    </SafeAreaView>
  </Modal>;
}

function useFilterStyles() {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  toolbar: { gap: theme.spacing.sm },
  input: { minHeight: 44, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.control, backgroundColor: theme.colors.background, color: theme.colors.text, fontSize: 14, paddingHorizontal: theme.spacing.lg },
  modal: { flex: 1, backgroundColor: theme.colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0 },
  searchRow: { paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm },
  list: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.control, backgroundColor: theme.colors.background },
  optionSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.surface },
});
