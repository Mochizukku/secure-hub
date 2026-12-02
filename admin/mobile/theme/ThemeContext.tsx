import React, { createContext, useContext, ReactNode } from 'react';

export interface ThemeTokens {
  scheme: 'dark' | 'light';
  colors: {
    background: string;
    surface: string;
    primary: string;
    onPrimary: string;
    accent: string;
    text: string;
    textMuted: string;
    border: string;
  };
  radius: {
    card: number;
    control: number;
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
  };
}

// The default (dark + blue + comfortable) is the AGENTS.md palette.
export const THEME: ThemeTokens = {
  scheme: 'dark',
  colors: {
    background: '#0E1326',
    surface: '#1C2236',
    primary: '#4063D7',
    onPrimary: '#FFFFFF',
    accent: '#00BBFF',
    text: '#FFFFFF',
    textMuted: 'rgba(255, 255, 255, 0.6)',
    border: 'rgba(255, 255, 255, 0.08)',
  },
  radius: {
    card: 12,
    control: 8,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
  },
};

// Owner-approved admin exception (../CLAUDE.md): light theme, accents, and
// compact density. Light colors and accents mirror admin/web/resources/css/app.css.
const LIGHT: Partial<ThemeTokens['colors']> = {
  background: '#F8FAFD',
  surface: '#FFFFFF',
  text: '#0F172A',
  textMuted: '#5B6785',
  border: '#E2E6F0',
};

const ACCENTS: Record<string, string> = {
  blue: THEME.colors.primary,
  violet: '#7C5CF5',
  emerald: '#0E9F6E',
  amber: '#D97706',
  rose: '#E11D48',
};

const COMPACT: ThemeTokens['spacing'] = { xs: 4, sm: 4, md: 8, lg: 12, xl: 16 };

export const accentColor = (accent: string) => ACCENTS[accent] ?? THEME.colors.primary;

export type ThemeChoice = { theme: string; accent: string; density: string };

/** `deviceScheme` is the phone's light/dark setting, used by the "system" theme. */
export function buildTheme(choice: ThemeChoice | null, deviceScheme: string | null | undefined): ThemeTokens {
  if (!choice) return THEME;
  const scheme = choice.theme === 'light' || (choice.theme === 'system' && deviceScheme === 'light') ? 'light' : 'dark';
  const primary = accentColor(choice.accent);

  return {
    ...THEME,
    scheme,
    colors: { ...THEME.colors, ...(scheme === 'light' ? { ...LIGHT, accent: primary } : {}), primary },
    spacing: choice.density === 'compact' ? COMPACT : THEME.spacing,
  };
}

const ThemeContext = createContext<ThemeTokens>(THEME);

export function ThemeProvider({ value = THEME, children }: { value?: ThemeTokens; children: ReactNode }) {
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): ThemeTokens => useContext(ThemeContext);
