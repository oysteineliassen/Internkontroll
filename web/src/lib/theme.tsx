import { createTheme, type MantineColorsTuple } from '@mantine/core';

/*
 * Utseende: lys grå bakgrunn, hvite kort med kant, god luft. Farger fra logoen:
 * koksgrå (hovedfarge: knapper og lenker) og rød (aksent). Brukes av nettsiden og mobilappen.
 */
const CHARCOAL: MantineColorsTuple = ['#f4f4f5', '#e4e4e7', '#c9c9cf', '#a9a9b1', '#8a8a93', '#6c6c75', '#4a4a52', '#232326', '#1a1a1c', '#111113'];
const FONT = "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: { light: 7, dark: 5 },
  colors: { brand: CHARCOAL },
  fontFamily: FONT,
  headings: {
    fontFamily: FONT, fontWeight: '650',
    sizes: { h1: { fontSize: '30px' }, h2: { fontSize: '26px' }, h3: { fontSize: '20px' }, h4: { fontSize: '17px' }, h5: { fontSize: '15px' } },
  },
  defaultRadius: 'md',
  fontSizes: { xs: '12px', sm: '14px', md: '15px', lg: '17px', xl: '20px' },
  spacing: { xs: '10px', sm: '12px', md: '18px', lg: '24px', xl: '36px' },
  components: {
    Card: { defaultProps: { withBorder: true, padding: 'md' } },
    Table: { defaultProps: { verticalSpacing: 'sm', horizontalSpacing: 'md' } },
    Badge: { defaultProps: { radius: 'xl' } },
    Modal: { defaultProps: { radius: 'lg', overlayProps: { blur: 2 } } },
  },
});
