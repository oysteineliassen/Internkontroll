/*
 * Flere verdier i én måling (f.eks. Batteri 1 og Batteri 2, eller strømtrekk Hvile og Alarm),
 * og batterikalkulatoren for strømtrekk etter NS 3960 (6.8):
 *
 *   C20 > (30 × I1) + (0,5 × I2)      (24 timer drift uten nett + 30 minutter alarm)
 *   C20 > (15 × I1) + (0,5 × I2)      (12 timer, anlegg med alarmmottak; samme margin ×1,25)
 *
 *   I1 = strømtrekk i hvile (A), I2 = strømtrekk i alarm (A). Er alarm ikke målt, brukes I1.
 */

export interface ValueLine { label: string; value: number | string | null }
export interface MultiValue { lines: ValueLine[]; hours?: 24 | 12; capacity_ah?: number | null;
  /** Elementmotstand: målt mens elementet var tilkoblet (ikke frakoblet). */
  connected?: boolean }

export type LineKind = 'battery' | 'current' | 'element' | 'phase';

/** Hvilke målinger som har flere verdier, ut fra teksten (sjekkpunkt eller element/type). */
export function lineKindFor(...texts: (string | null | undefined)[]): LineKind | null {
  const t = texts.filter(Boolean).join(' ').toLowerCase();
  if (/strømtrekk|stromtrekk/.test(t)) return 'current';
  if (/batterispenning/.test(t)) return 'battery';
  if (/elementmotstand/.test(t)) return 'element';
  if (/strøm per fase/.test(t)) return 'phase';
  return null;
}

export const defaultLines = (kind: LineKind, elements?: number | null): ValueLine[] =>
  kind === 'element' ? Array.from({ length: elements ?? 3 }, (_, i) => ({ label: `K${i + 1}`, value: null }))
    : kind === 'phase' ? ['L1', 'L2', 'L3'].map((label) => ({ label, value: null })) :
  kind === 'battery' ? [{ label: 'Batteri 1', value: null }, { label: 'Batteri 2', value: null }]
    : [{ label: 'Hvile', value: null }, { label: 'Alarm', value: null }];

/** Neste etikett ved «+ Legg til»: Batteri 3, Batteri 4 … */
export function nextLabel(kind: LineKind | null, lines: ValueLine[]): string {
  if (kind === 'battery') return `Batteri ${lines.length + 1}`;
  if (kind === 'element') return `K${lines.length + 1}`;
  return `Verdi ${lines.length + 1}`;
}

/** Overskrift over verdiene. */
export const linesTitle = (kind: LineKind | null) =>
  kind === 'current' ? 'Resultat (hvile og alarm)' : kind === 'element' ? 'Motstand per element' : kind === 'phase' ? 'Strøm per fase' : 'Resultat per batteri';

export const toNum = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').replace(/[^0-9.eE+-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Gjør om fra lagret verdi (objekt, eldre liste eller null) til MultiValue. */
export function readMulti(raw: unknown): MultiValue | null {
  if (!raw) return null;
  if (Array.isArray(raw)) return { lines: raw as ValueLine[] };
  if (typeof raw === 'object' && Array.isArray((raw as MultiValue).lines)) return raw as MultiValue;
  return null;
}

const fmt = (n: number, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');

/** «Batteri 1: 13,82 · Batteri 2: 13,84» (enhet bak når den finnes). */
export function linesText(lines: ValueLine[], unit?: string | null): string {
  return lines.filter((l) => toNum(l.value) != null || (l.value != null && String(l.value).trim() !== ''))
    .map((l) => { const n = toNum(l.value); return `${l.label}: ${n != null ? fmt(n, 3) : l.value}${unit ? ` ${unit}` : ''}`; }).join(' · ');
}

/** Første verdi med tall (brukes som hovedverdi for grenseverdi og trend). */
export const firstNumber = (lines: ValueLine[]) => lines.map((l) => toNum(l.value)).find((n) => n != null) ?? null;

/** «12V/7,5Ah», «7.5 Ah» → 7,5. */
export function parseCapacityAh(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = String(text).replace(',', '.').match(/(\d+(?:\.\d+)?)\s*ah/i);
  return m ? Number(m[1]) : null;
}

/** mA → A (A og tom enhet regnes som A hvis verdien er liten, ellers mA). */
export function toAmps(value: number, unit: string | null | undefined): number {
  const u = (unit ?? '').trim().toLowerCase();
  if (u === 'ma') return value / 1000;
  if (u === 'a') return value;
  return value > 20 ? value / 1000 : value; // uten enhet: 190 = mA, 0,19 = A
}

export interface BatteryCalc {
  hours: 24 | 12; factor: number;
  i1: number; i2: number; i2FromI1: boolean;
  rest: number; alarm: number; required: number;
  capacity: number | null; ok: boolean | null;
}

/** Nødvendig batterikapasitet (C20) etter NS 3960. null hvis hvile ikke er fylt ut. */
export function batteryCalc(mv: MultiValue | null, unit: string | null | undefined, capacityFromForm: number | null): BatteryCalc | null {
  if (!mv) return null;
  const hvile = toNum(mv.lines.find((l) => /hvile/i.test(l.label))?.value ?? mv.lines[0]?.value);
  if (hvile == null) return null;
  const alarmRaw = toNum(mv.lines.find((l) => /alarm/i.test(l.label))?.value);
  const hours = mv.hours === 12 ? 12 : 24;
  const factor = hours === 12 ? 15 : 30;
  const i1 = toAmps(hvile, unit);
  const i2 = alarmRaw != null ? toAmps(alarmRaw, unit) : i1;
  const rest = factor * i1;
  const alarm = 0.5 * i2;
  const required = rest + alarm;
  const capacity = mv.capacity_ah ?? capacityFromForm;
  return { hours, factor, i1, i2, i2FromI1: alarmRaw == null, rest, alarm, required, capacity, ok: capacity != null ? capacity > required : null };
}

/** Utregningen som tekstlinjer (vises i appen, på nettsiden og i rapporten). */
export function batteryCalcSteps(c: BatteryCalc): string[] {
  return [
    `I1 (hvile) = ${fmt(c.i1, 3)} A`,
    `I2 (alarm) = ${fmt(c.i2, 3)} A${c.i2FromI1 ? ' (ikke målt – samme som hvile)' : ''}`,
    `Drift uten nett: ${c.factor} × I1 = ${c.factor} × ${fmt(c.i1, 3)} = ${fmt(c.rest)} Ah (${c.hours} timer med margin)`,
    `Alarm: 0,5 × I2 = 0,5 × ${fmt(c.i2, 3)} = ${fmt(c.alarm)} Ah (30 minutter)`,
    `Krav: C20 > ${fmt(c.rest)} + ${fmt(c.alarm)} = ${fmt(c.required)} Ah`,
  ];
}
export const fmtAh = (n: number) => `${fmt(n)} Ah`;

/** Verdi med enhet – uten å gjenta enheten når den allerede står i verdien («Batteri 1: 13,82 V · Batteri 2: 13,84 V»). */
export function withUnit(result: string | null | undefined, unit: string | null | undefined): string {
  const r = (result ?? '').trim();
  const u = (unit ?? '').trim();
  if (!u || !r) return r;
  return r.endsWith(u) ? r : `${r} ${u}`;
}
