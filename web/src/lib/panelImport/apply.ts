import { asDetectors, newRow } from '../forms';
import { mergeImport } from '../detectors';
import { newId } from '../db';
import type { FormData, FormField, FormRow } from '../types';
import type { PanelImport } from './types';

/** Hvilket vedlegg en sentralfil kan fylle: detektorliste, Styringer eller Brannalarmsentral. */
export type PanelImportTarget = 'detectors' | 'controls' | 'panel';
type Rec = Record<string, string>;

export function panelImportTarget(kind: string, fields: FormField[]): PanelImportTarget | null {
  const has = (k: string) => fields.some((f) => f.key === k);
  if (kind === 'detectors') return 'detectors';
  if (kind === 'table' && has('styring') && has('utlost_av')) return 'controls';
  if (kind === 'fields' && has('fabrikat') && has('sentraltype')) return 'panel';
  return null;
}

const PANEL_KEYS: { key: string; from: (r: PanelImport) => string | undefined; replace?: boolean }[] = [
  { key: 'fabrikat', from: (r) => r.panel.fabrikat, replace: true },
  { key: 'sentraltype', from: (r) => r.panel.sentraltype, replace: true },
  { key: 'programvareversjon', from: (r) => r.panel.programvareversjon, replace: true },
  { key: 'antall_sloyfer', from: (r) => r.panel.antall_sloyfer },
  { key: 'antall_detektorer', from: (r) => r.panel.antall_detektorer },
  { key: 'antall_manuelle', from: (r) => r.panel.antall_manuelle },
  { key: 'konfig_lagret', from: () => 'ja' },
];

/**
 * Radene filen gir for et vedlegg, med forhåndsvalg (__on = '1').
 * Sentralfelt: valgt når filen har en verdi som er ny – fabrikat/type/versjon erstattes, antall fylles bare når tomt.
 */
export function importRows(target: PanelImportTarget, result: PanelImport, fields: FormField[], current?: Rec): (Rec & { __on: string })[] {
  if (target === 'detectors') return result.detectors.map((d) => ({ ...d, __on: '1' }));
  if (target === 'controls') return result.controls.map((c) => ({ ...c, __on: '1' }));
  return PANEL_KEYS.filter((p) => fields.some((f) => f.key === p.key)).map((p) => {
    const v = p.from(result) ?? '';
    const cur = current?.[p.key] ?? '';
    const on = v !== '' && v !== cur && (p.replace || cur === '');
    return { key: p.key, value: v, __on: on ? '1' : '' };
  });
}

/** Fyller vedleggsdata med valgte rader. Detektorer: flettes på sløyfe+adresse. Styringer: oppdateres på adresse, ellers ny rad. */
export function applyImport(target: PanelImportTarget, d: FormData, rows: Rec[]): FormData {
  if (target === 'panel') return { ...d, values: { ...(d.values ?? {}), ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } };
  if (target === 'detectors') {
    const cur = asDetectors(d);
    const incoming = rows.map((values) => ({ id: newId(), values, tested: false, last_tested: null }));
    return { ...d, rows: mergeImport(cur.rows, incoming) as unknown as FormRow[] };
  }
  const out = [...(d.rows ?? [])];
  for (const values of rows) {
    const i = values.adresse ? out.findIndex((r) => (r.values.adresse ?? '').trim() === values.adresse) : -1;
    if (i >= 0) out[i] = { ...out[i], values: { ...out[i].values, ...values } };
    else out.push({ ...newRow(), values });
  }
  return { ...d, rows: out };
}

export const TARGET_NOUN: Record<PanelImportTarget, string> = { detectors: 'detektorer', controls: 'styringer', panel: 'felt' };
