import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { DeviceAction, DeviceRow, hasResponse, isUnauthorized, logout, runDeviceAction } from '../api/client';
import { ThemeTokens, useTheme } from '../theme/ThemeContext';
import { OutlineButton, useUiStyles } from './ui';

// Same three actions as the web queue. Each text says only what the server does.
const ACTIONS: Array<{ action: DeviceAction; label: string; title: string; text: (device: DeviceRow) => string }> = [
  { action: 'remote_lock', label: 'Lock', title: 'Lock this device?', text: (device) => `Marks ${device.name} as Remotely Locked and adds it to the security audit. It does not sign anyone out.` },
  { action: 'revoke_tokens', label: 'Revoke', title: 'Revoke tokens?', text: (device) => `Deletes every sign-in token of ${device.owner}, on all of their devices. They must sign in again. This cannot be undone.` },
  { action: 'mark_recovered', label: 'Recover', title: 'Mark as recovered?', text: (device) => `Marks ${device.name} as Recovered and removes it from this queue. Revoked tokens are not restored.` },
];

type Props = { device: DeviceRow; onChanged: () => Promise<void>; onSignedOut: () => void };

export default function DeviceActions({ device, onChanged, onSignedOut }: Props) {
  const theme = useTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [pending, setPending] = useState<(typeof ACTIONS)[number] | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const close = () => {
    if (busy.current) return;
    setPending(null);
    setError('');
  };

  const confirm = async () => {
    // A ref, because a second tap can land before the disabled state renders.
    if (!pending || busy.current) return;
    busy.current = true;
    setWorking(true);
    setError('');
    let failure = '';
    try {
      await runDeviceAction(device.id, pending.action);
    } catch (e) {
      if (isUnauthorized(e)) {
        await logout().catch(() => undefined);
        onSignedOut();
        return;
      }
      failure = hasResponse(e)
        ? 'The device action could not be completed.'
        : 'No reply from the server, so the action may have gone through. Check the device status before trying again.';
    }
    busy.current = false;
    if (mounted.current) {
      setWorking(false);
      if (failure) setError(failure);
      else setPending(null);
    }
    await onChanged();
  };

  return <>
    <View style={styles.actions}>
      {ACTIONS.map((item) => <View key={item.action} style={ui.flex}>
        <OutlineButton label={item.label} accessibilityLabel={`${item.label} ${device.name}`} compact onPress={() => setPending(item)} />
      </View>)}
    </View>
    {!!pending && <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={[ui.panel, styles.dialog]} accessibilityViewIsModal>
          <Text style={ui.panelTitle} accessibilityRole="header">{pending.title}</Text>
          <Text style={ui.muted}>{`${device.name} · ${device.owner}`}</Text>
          <Text style={ui.body}>{pending.text(device)}</Text>
          {!!error && <Text style={ui.strong} accessibilityRole="alert">{error}</Text>}
          <OutlineButton label={working ? 'Working…' : error ? 'Retry' : pending.label} disabled={working} onPress={confirm} />
          <OutlineButton label="Cancel" disabled={working} onPress={close} />
        </View>
      </View>
    </Modal>}
  </>;
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  actions: { flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  backdrop: { flex: 1, justifyContent: 'center', padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  dialog: { width: '100%', maxWidth: 480, alignSelf: 'center' },
});
