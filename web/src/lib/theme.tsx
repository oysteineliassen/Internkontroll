import { createTheme, type MantineColorsTuple } from '@mantine/core';
import { DateInput, DatePicker, DatePickerInput } from '@mantine/dates';

/*
 * Utseende: lys grå bakgrunn, hvite kort med kant, god luft. Farger fra Teqva-profilen:
 * Dyp blå #2B2D42 (hovedfarge: mørke felt, knapper og lenker), Teqva rød #EB1846 (aksent, sparsomt),
 * Teqva black #221F22 (tekst), Lys grå #EDF2F4 (bakgrunn), Manatee #8D99AE (dempet).
 * Brukes av nettsiden og mobilappen.
 */
const NAVY: MantineColorsTuple = ['#f3f3f7', '#e3e4ec', '#c7c9d8', '#a8abc2', '#8b8fab', '#6e7290', '#4c4f6a', '#2B2D42', '#222436', '#191a28'];
const FONT = "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: { light: 7, dark: 5 },
  colors: { brand: NAVY },
  black: '#221F22',
  fontFamily: FONT,
  headings: {
    fontFamily: FONT, fontWeight: '650',
    sizes: { h1: { fontSize: '30px' }, h2: { fontSize: '26px' }, h3: { fontSize: '20px' }, h4: { fontSize: '17px' }, h5: { fontSize: '15px' } },
  },
  defaultRadius: 'md',
  fontSizes: { xs: '12px', sm: '14px', md: '15px', lg: '17px', xl: '20px' },
  spacing: { xs: '10px', sm: '14px', md: '20px', lg: '28px', xl: '36px' },
  components: {
    // Kort: mer innvendig luft, myk kant og svak skygge i stedet for kraftig ramme
    Card: { defaultProps: { withBorder: true, padding: 'lg', radius: 'lg', shadow: 'xs' }, styles: { root: { borderColor: 'var(--mantine-color-gray-2)' } } },
    Table: { defaultProps: { verticalSpacing: 'sm', horizontalSpacing: 'md' } },
    // Merkelapper kuttes ikke («TEKNI…»): kolonnen blir heller bredere
    Badge: { defaultProps: { radius: 'xl' }, styles: { root: { flexShrink: 0, maxWidth: 'none', overflow: 'visible' }, label: { overflow: 'visible', textOverflow: 'clip' } } },
    Modal: { defaultProps: { radius: 'lg', overlayProps: { blur: 2 } } },
    // Dagens dato markeres i alle kalendere
    DateInput: DateInput.extend({ defaultProps: { highlightToday: true } }),
    DatePicker: DatePicker.extend({ defaultProps: { highlightToday: true } }),
    DatePickerInput: DatePickerInput.extend({ defaultProps: { highlightToday: true } }),
  },
});
