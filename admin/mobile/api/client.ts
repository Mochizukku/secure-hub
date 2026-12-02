import axios from 'axios';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const normalizeBaseUrl = (value: string) => value.trim().replace(/\/$/, '');

const getExpoHostUrl = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.hostname ? `http://${window.location.hostname}:8001` : null;
  }

  const hostUri = Constants.expoConfig?.hostUri
    ?? (Constants as typeof Constants & { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } }).manifest2?.extra?.expoClient?.hostUri;
  const host = hostUri?.split(':')[0];
  return host ? `http://${host}:8001` : null;
};

const resolveBaseUrls = () => {
  const configured = process.env.EXPO_PUBLIC_ADMIN_API_URL?.trim();
  const fallback = process.env.EXPO_PUBLIC_ADMIN_API_URL_FALLBACK?.trim();
  const platformDefault = Platform.OS === 'android' ? 'http://10.0.2.2:8001' : 'http://127.0.0.1:8001';

  return [...new Set([
    configured,
    fallback,
    getExpoHostUrl(),
    platformDefault,
  ].filter(Boolean).map((value) => normalizeBaseUrl(value as string)))];
};

const baseUrls = resolveBaseUrls();
let activeBaseUrlIndex = 0;

// Accept both forms so the same build works with the browser URL
// `http://localhost:8001/admin` and with a host-only mobile URL.
const adminPathFor = (baseUrl: string) => /\/admin$/i.test(baseUrl) ? '' : '/admin';

const API = axios.create({
  baseURL: baseUrls[0],
  // The admin overview reads from the remote PostgreSQL database. Keep enough
  // time for a cold connection/query instead of treating a slow real response
  // as an empty dashboard.
  timeout: 30000,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

export type AdminTier = {
  key: string;
  label: string;
  price: string;
  subscribers: number;
  trialing: number;
  share: number;
  revenue: string;
};

export type AdminSummary = {
  adminName: string;
  metrics: { users: number; sessions: number; devices: number; health: string };
  system: { database: { status: string; latency_ms: number | null; driver: string } };
  subscriptions: {
    tiers: AdminTier[];
    totals: { subscribers: number; paid_subscribers: number; revenue: string };
    paid_tiers: Array<{ key: string; label: string }>;
    monthly: Array<{ month: string; tiers: Record<string, number>; new: number; revenue: string }>;
    note: string;
  };
};

export type AdminPreferences = { theme: string; accent: string; density: string; start_page: string };

export type PreferenceSettings = {
  preferences: AdminPreferences;
  options: Record<keyof AdminPreferences, string[]>;
  defaults: AdminPreferences;
};

export type DeviceRow = { id: number; name: string; owner: string; ip: string; location: string; status: string; state: string };

export type DeviceAction = 'remote_lock' | 'revoke_tokens' | 'mark_recovered';

export type AuditRow = { time: string | null; actor: string; action: string; target: string; severity: string };

export type UserRow = { id: number; name: string; email: string; plan_key: string; plan: string | null; apps: number; devices: number; created_at: string | null };

export type PurchaseRow = { id: number; user_email: string; user_name: string; month: string; plan: string; price: string; status: string; started: string; expires: string; expiry_state: string };

export type PurchaseReceipt = {
  number: string;
  purchased_at: string;
  plan: string;
  price: string;
  status: string;
  ends_at: string;
  buyer: { name: string; email: string; id: number | null };
  card: { brand: string; last4: string; expiry: string } | null;
  card_note: string | null;
  generated_at: string;
};

export type SessionRow = { user: string; device: string | null; client: string; ip: string; last_seen: string };

export type TableColumn = { key: string; label: string; filterable: boolean };

// `valueLabel` is display only and is never sent to the server.
export type TableQuery = { page: number; column: string; value: string; valueLabel: string; search: string };

export type TablePage<Row> = { columns: TableColumn[]; rows: Row[]; page: number; total: number; last_page: number; from: number; to: number };

export type TableRows = { users: UserRow; purchases: PurchaseRow; sessions: SessionRow; devices: DeviceRow; audit: AuditRow };

export type TableValues = { values: Array<{ value: string; label: string; count: number }>; truncated: boolean };

export const getAdminApiBaseUrl = () => `${baseUrls[activeBaseUrlIndex]}${adminPathFor(baseUrls[activeBaseUrlIndex])}`;

const request = (path: string, config = {}) => API.request({ ...config, url: path });

// Admin bearer token. Persisted only in expo-secure-store (native); on web,
// where SecureStore is unavailable, it is kept in memory for the session.
const TOKEN_KEY = 'securets_admin_token';
let authToken: string | null = null;

export const loadStoredToken = async () => {
  if (Platform.OS !== 'web') authToken = await SecureStore.getItemAsync(TOKEN_KEY);
  return authToken;
};

const setToken = async (token: string | null) => {
  authToken = token;
  if (Platform.OS === 'web') return;
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
};

// Proof that the password step passed. Kept in memory only.
export type SignInChallenge = {
  message: string;
  challenge: string;
  masked_email: string;
  expires_in: number;
  resend_wait: number;
};

export const login = async (email: string, password: string) => {
  const response = await request(`${adminPath()}/api/login`, {
    method: 'POST',
    data: { email, password, device_name: `${Platform.OS} admin app` },
  });
  return response.data as SignInChallenge;
};

// A lost response must not be replayed: the first attempt may have used the code.
export const verifyCode = async (challenge: string, code: string) => {
  const response = await request(`${adminPath()}/api/login/verify`, {
    method: 'POST',
    data: { challenge, code },
    _adminNoRetry: true,
  });
  await setToken(response.data.token);
};

export const resendCode = async (challenge: string) => {
  const response = await request(`${adminPath()}/api/login/resend`, {
    method: 'POST',
    data: { challenge },
    _adminNoRetry: true,
  });
  return response.data as SignInChallenge;
};

export const logout = async () => {
  try {
    if (authToken) await request(`${adminPath()}/api/logout`, { method: 'POST' });
  } finally {
    await setToken(null);
  }
};

export const hasResponse = (error: unknown) => axios.isAxiosError(error) && !!error.response;

export const isUnauthorized = (error: unknown) =>
  axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0);

API.interceptors.request.use((config) => {
  if (authToken) config.headers.Authorization = `Bearer ${authToken}`;
  return config;
});

API.interceptors.request.use((config) => {
  const requestConfig = config as typeof config & { _adminEndpointIndex?: number };
  const index = requestConfig._adminEndpointIndex ?? activeBaseUrlIndex;
  config.baseURL = baseUrls[index] ?? baseUrls[0];
  requestConfig._adminEndpointIndex = index;
  return config;
});

API.interceptors.response.use(
  (response) => {
    const index = (response.config as typeof response.config & { _adminEndpointIndex?: number })._adminEndpointIndex;
    if (typeof index === 'number') activeBaseUrlIndex = index;
    return response;
  },
  (error) => {
    const config = error?.config;
    const triedIndex = (config as (typeof config & { _adminEndpointIndex?: number }) | undefined)?._adminEndpointIndex ?? activeBaseUrlIndex;
    const attempt = (config as (typeof config & { _adminAttempt?: number }) | undefined)?._adminAttempt ?? 0;
    const maxAttempts = baseUrls.length * 2;
    if (!error?.response && !config?._adminNoRetry && attempt + 1 < maxAttempts) {
      const nextIndex = attempt % 2 === 0
        ? triedIndex
        : triedIndex + 1;
      console.warn(`[admin-api] ${baseUrls[triedIndex]} unavailable; retrying via ${baseUrls[nextIndex]}`);
      return API.request({ ...config, _adminEndpointIndex: nextIndex, _adminAttempt: attempt + 1 });
    }
    return Promise.reject(error);
  },
);

const adminPath = () => adminPathFor(baseUrls[activeBaseUrlIndex]);

export const getSummary = async () => {
  const response = await request(`${adminPath()}/api/summary`);
  return response.data as AdminSummary;
};

export const getTablePage = async <Table extends keyof TableRows>(table: Table, query: Partial<TableQuery> = {}) => {
  const params = {
    page: query.page ?? 1,
    ...(query.column && query.value ? { column: query.column, value: query.value } : {}),
    ...(query.search ? { search: query.search } : {}),
  };
  const response = await request(`${adminPath()}/api/tables/${table}`, { params });
  return response.data as TablePage<TableRows[Table]>;
};

export const getTableValues = async (table: keyof TableRows, column: string, search = '') => {
  const response = await request(`${adminPath()}/api/tables/${table}/values`, { params: { column, ...(search ? { q: search } : {}) } });
  return response.data as TableValues;
};

// Not retried: a lost response may mean the action already ran.
export const runDeviceAction = async (deviceId: number, action: DeviceAction) => {
  await request(`${adminPath()}/api/token/devices/${deviceId}/action`, { method: 'POST', data: { action }, _adminNoRetry: true });
};

export const getPreferences = async () => {
  const response = await request(`${adminPath()}/api/token/preferences`);
  return response.data as PreferenceSettings;
};

export const savePreferences = async (preferences: AdminPreferences) => {
  const response = await request(`${adminPath()}/api/token/preferences`, { method: 'POST', data: preferences });
  return response.data as { message: string; preferences: AdminPreferences };
};

export const getReceipt = async (purchaseId: number) => {
  const response = await request(`${adminPath()}/api/token/purchases/${purchaseId}/receipt`);
  return response.data as PurchaseReceipt;
};

export default API;
