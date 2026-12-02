import React, { useCallback, useState } from 'react';
import { Modal, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { getReceipt } from '../api/client';
import { useAdminData } from '../hooks/useAdminData';
import { useTheme } from '../theme/ThemeContext';
import { Field, LoadError, OutlineButton, Panel, useUiStyles } from './ui';

type Props = { purchaseId: number; onSignedOut: () => void };

/** "Receipt" on a Purchase History row. Shown in the app only: no printing, no file. */
export default function ReceiptButton({ purchaseId, onSignedOut }: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <OutlineButton label="Receipt" onPress={() => setOpen(true)} />
    {/* Mounted only while open, so the receipt is dropped from memory on close. */}
    {open && <ReceiptModal purchaseId={purchaseId} onClose={() => setOpen(false)} onSignedOut={onSignedOut} />}
  </>;
}

function ReceiptModal({ purchaseId, onClose, onSignedOut }: Props & { onClose: () => void }) {
  const theme = useTheme();
  const ui = useUiStyles();
  const fetchReceipt = useCallback(() => getReceipt(purchaseId), [purchaseId]);
  const { data: receipt, error, reload } = useAdminData(fetchReceipt, onSignedOut);
  const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0 },
    header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg, padding: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  });

  // Same sections, labels, and footer as views/admin/receipt.blade.php.
  return <Modal visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={ui.flex}>
          <Text style={ui.panelTitle} accessibilityRole="header">Proof of purchase</Text>
          <Text style={ui.muted}>SecureThreatShield</Text>
        </View>
        <OutlineButton label="Close" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={ui.content}>
        {!!error && <LoadError message={error} onRetry={reload} />}
        {!receipt && !error && <Text style={ui.muted}>Loading receipt…</Text>}
        {!!receipt && <>
          <Panel title="Purchase" badge={receipt.number}>
            <Field label="Date and time" value={receipt.purchased_at} />
            <Field label="Plan" value={receipt.plan} />
            <Field label="Price" value={receipt.price} />
            <Field label="Status" value={receipt.status} />
            <Field label="Ends" value={receipt.ends_at} />
          </Panel>
          <Panel title="Purchased by">
            <Field label="Name" value={receipt.buyer.name} />
            <Field label="Email" value={receipt.buyer.email} />
            <Field label="Customer ID" value={receipt.buyer.id == null ? '—' : String(receipt.buyer.id)} />
          </Panel>
          <Panel title="Payment method">
            {receipt.card ? <>
              <Field label="Card" value={receipt.card.brand} />
              <Field label="Card number" value={`•••• •••• •••• ${receipt.card.last4}`} />
              <Field label="Expires" value={receipt.card.expiry} />
            </> : <Text style={ui.muted}>{receipt.card_note}</Text>}
          </Panel>
          <Text style={ui.muted}>{`Generated ${receipt.generated_at}. Prices are the monthly list price of the plan.`}</Text>
        </>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
