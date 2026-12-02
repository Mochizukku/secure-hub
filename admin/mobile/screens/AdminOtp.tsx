import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import axios from 'axios';
import { resendCode, SignInChallenge, verifyCode } from '../api/client';
import { ThemeTokens, useTheme } from '../theme/ThemeContext';

type Props = {
  initial: SignInChallenge;
  onSignedIn: () => void;
  onRestart: (message: string) => void;
};

// Counts down on the device clock from server-sent durations, so a wrong
// device time cannot shift the expiry.
const deadlines = (challenge: SignInChallenge) => ({
  expiresAt: Date.now() + challenge.expires_in * 1000,
  resendAt: Date.now() + challenge.resend_wait * 1000,
});

const secondsUntil = (time: number, now: number) => Math.max(0, Math.ceil((time - now) / 1000));

export default function AdminOtp({ initial, onSignedIn, onRestart }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [pending, setPending] = useState(initial);
  const [times, setTimes] = useState(() => deadlines(initial));
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(initial.message);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const expiresIn = secondsUntil(times.expiresAt, now);
  const resendWait = secondsUntil(times.resendAt, now);

  const fail = (e: unknown) => {
    const response = axios.isAxiosError(e) ? e.response : undefined;
    if (response?.data?.restart) {
      onRestart(response.data.message);
      return;
    }
    if (response?.data?.resend_wait) {
      setTimes((current) => ({ ...current, resendAt: Date.now() + response.data.resend_wait * 1000 }));
    }
    setStatus('');
    setError(response && [422, 503].includes(response.status) ? response.data.message
      : response?.status === 429 ? response.data?.resend_wait ? response.data.message : 'Too many attempts. Try again in a minute.'
        : 'Admin server unavailable.');
    setBusy(null);
  };

  const verify = async () => {
    if (busy || code.length !== 6) return;
    setBusy('verify');
    setError('');
    try {
      await verifyCode(pending.challenge, code);
      onSignedIn();
    } catch (e) {
      setCode('');
      fail(e);
    }
  };

  const resend = async () => {
    setBusy('resend');
    setError('');
    try {
      const next = await resendCode(pending.challenge);
      setPending(next);
      setTimes(deadlines(next));
      setNow(Date.now());
      setCode('');
      setStatus(next.message);
      setBusy(null);
    } catch (e) {
      fail(e);
    }
  };

  const verifyDisabled = !!busy || code.length !== 6;
  const resendDisabled = !!busy || resendWait > 0;

  return <SafeAreaView style={styles.safeArea}><View style={styles.card}>
    <Text style={styles.title}>Check your email</Text>
    <Text style={styles.muted}>We sent a 6-digit code to <Text style={styles.email}>{pending.masked_email}</Text></Text>
    {!!status && <Text style={styles.muted} accessibilityLiveRegion="polite">{status}</Text>}
    <TextInput style={styles.input} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" placeholderTextColor={theme.colors.textMuted} accessibilityLabel="Sign-in code" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus onSubmitEditing={verify} />
    <Text style={styles.muted}>{expiresIn > 0
      ? `The code expires in ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, '0')}.`
      : 'The code has expired. Send a new code to continue.'}</Text>
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    <Pressable style={[styles.button, verifyDisabled && styles.disabled]} onPress={verify} disabled={verifyDisabled} accessibilityRole="button">
      {busy === 'verify' ? <ActivityIndicator color={theme.colors.text} /> : <Text style={styles.buttonText}>Verify and sign in</Text>}
    </Pressable>
    <View style={styles.links}>
      <Pressable style={[styles.link, resendDisabled && styles.disabled]} onPress={resend} disabled={resendDisabled} accessibilityRole="button">
        <Text style={styles.linkText}>{resendWait > 0 ? `Send a new code (${resendWait}s)` : 'Send a new code'}</Text>
      </Pressable>
      <Pressable style={styles.link} onPress={() => onRestart('')} disabled={!!busy} accessibilityRole="button">
        <Text style={styles.linkText}>Use a different account</Text>
      </Pressable>
    </View>
  </View></SafeAreaView>;
}

const createStyles = (theme: ThemeTokens) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background, justifyContent: 'center' },
  card: { margin: theme.spacing.lg, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.card, padding: theme.spacing.lg, gap: theme.spacing.md },
  title: { color: theme.colors.text, fontSize: 22, fontWeight: '600' },
  muted: { color: theme.colors.textMuted, fontSize: 12 },
  email: { color: theme.colors.text },
  input: { minHeight: 48, borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius.control, backgroundColor: theme.colors.background, color: theme.colors.text, fontSize: 20, letterSpacing: 8, textAlign: 'center', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontVariant: ['tabular-nums'] },
  error: { color: theme.colors.text, fontSize: 12 },
  button: { minHeight: 44, borderRadius: theme.radius.control, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '500' },
});
