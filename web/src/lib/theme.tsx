import { generateColors } from '@mantine/colors-generator';
import { createTheme, type MantineColorsTuple, type MantineThemeOverride } from '@mantine/core';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/*
 * To utseender (velges av brukeren under menyen øverst til høyre):
 *  - «luftig»:  lys grå bakgrunn, hvite kort med myk skygge, god luft, litt større tekst
 *  - «kompakt»: mørk toppmeny, tette tabeller, mindre tekst – mer informasjon per skjerm
 * Hovedfargen kan endres (senere under Firma).
 */
export type UiStyle = 'luftig' | 'kompakt';
export const DEFAULT_PRIMARY = '#232326'; // koksgrå fra logoen (rødt brukes som aksent)

const STYLE_KEY = 'ik.ui.style'; // brukes ikke lenger til å lese – stilen er fast «luftig»
const COLOR_KEY = 'ik.ui.primary';

const read = (k: string, fallback: string) => {
  try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; }
};
const write = (k: string, v: string) => {
  try { localStorage.setItem(k, v); } catch { /* privat modus */ }
};

const CHARCOAL = ['#f4f4f5', '#e4e4e7', '#c9c9cf', '#a9a9b1', '#8a8a93', '#6c6c75', '#4a4a52', '#232326', '#1a1a1c', '#111113'];

const FONT = "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function buildTheme(style: UiStyle, primary: string): MantineThemeOverride {
  // Koksgrå fra logoen: egen skala så nyanse 7 (knapper, lenker) blir nøyaktig logofargen
  const brand = (primary.toLowerCase() === DEFAULT_PRIMARY.toLowerCase() ? CHARCOAL : generateColors(primary)) as unknown as MantineColorsTuple;
  const compact = style === 'kompakt';
  return createTheme({
    primaryColor: 'brand',
    primaryShade: { light: 7, dark: 5 },
    colors: { brand },
    fontFamily: FONT,
    headings: {
      fontFamily: FONT, fontWeight: '650',
      sizes: compact
        ? { h1: { fontSize: '24px' }, h2: { fontSize: '20px' }, h3: { fontSize: '16px' }, h4: { fontSize: '14px' }, h5: { fontSize: '13px' } }
        : { h1: { fontSize: '30px' }, h2: { fontSize: '26px' }, h3: { fontSize: '20px' }, h4: { fontSize: '17px' }, h5: { fontSize: '15px' } },
    },
    defaultRadius: compact ? 'sm' : 'md',
    fontSizes: compact
      ? { xs: '11px', sm: '13px', md: '14px', lg: '16px', xl: '18px' }
      : { xs: '12px', sm: '14px', md: '15px', lg: '17px', xl: '20px' },
    spacing: compact
      ? { xs: '6px', sm: '8px', md: '12px', lg: '16px', xl: '24px' }
      : { xs: '10px', sm: '12px', md: '18px', lg: '24px', xl: '36px' },
    components: {
      Card: { defaultProps: compact ? { withBorder: true, shadow: undefined, padding: 'sm' } : { withBorder: true, shadow: undefined, padding: 'md' } },
      Table: { defaultProps: compact ? { verticalSpacing: 4, horizontalSpacing: 'xs', fz: 'sm' } : { verticalSpacing: 'sm', horizontalSpacing: 'md' } },
      Button: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      TextInput: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      Textarea: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      Select: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      MultiSelect: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      NumberInput: { defaultProps: { size: compact ? 'xs' : 'sm' } },
      Badge: { defaultProps: { radius: compact ? 'sm' : 'xl' } },
      Modal: { defaultProps: { radius: compact ? 'sm' : 'lg', overlayProps: { blur: 2 } } },
    },
    other: { style },
  });
}

const UiContext = createContext<{ style: UiStyle; setStyle: (s: UiStyle) => void; primary: string; setPrimary: (c: string) => void } | null>(null);

export function UiProvider({ children, render }: { children?: ReactNode; render: (theme: MantineThemeOverride, style: UiStyle) => ReactNode }) {
  // Valgt stil: «luftig» (avklart med Øystein). Kompakt beholdes i koden, men tilbys ikke i menyen.
  const [style, setStyleState] = useState<UiStyle>('luftig');
  const [primary, setPrimaryState] = useState(() => read(COLOR_KEY, DEFAULT_PRIMARY));
  useEffect(() => { document.documentElement.dataset.ikStyle = style; }, [style]);
  const value = {
    style, primary,
    setStyle: (s: UiStyle) => { write(STYLE_KEY, s); setStyleState(s); },
    setPrimary: (c: string) => { write(COLOR_KEY, c); setPrimaryState(c); },
  };
  return <UiContext.Provider value={value}>{render(buildTheme(style, primary), style)}{children}</UiContext.Provider>;
}

export function useUi() {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('useUi utenfor UiProvider');
  return ctx;
}
