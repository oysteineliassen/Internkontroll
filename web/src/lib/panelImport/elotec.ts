import { addr, clean, type DetType, type ImportedControl, type ImportedDetector, type PanelImport } from './types';

/*
 * Elotec M-serie (.gfd, JSON fra M-Connector) og Magnum (.gfl, binær).
 * Tilgangskodene i filene leses aldri.
 */

const DISP = ['IKKE MONTERT', 'SIRENE', 'I/O-ENHET', 'IONISK', 'SONEMODUL', 'OPTISK', 'VARME', 'MANUELL MELDER',
  'NATURGASS', 'BRANNMODUL', 'GASSMODUL', 'OVERVÅKNINGSMODUL', 'STYREMODUL', 'SIRENEMODUL', 'A-MODUL', 'UTGANGSMODUL',
  'IR-BEAM', 'CO-SENSOR', 'A-SENSOR', 'B-SENSOR', 'HØYSENS OPTISK', 'MULTISENSOR', 'DUAL SENSOR', 'VIEW SENSOR',
  'HØYTEMP', 'HMO', 'ELOTECNIQ', 'ASPIRASJON', 'ASPECT', 'LINJEVARME', 'FLAMME', 'MANUELL MELDER',
  'SPRINKLERBRYTER', 'UKJENT', 'DETEKTOR M/LYD', 'LPG', 'NØKKELBRYTER'];
const IMPL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 35, 33, 17, 11, 20, 24, 33, 26, 33, 34, 17, 33, 9, 30, 33, 33, 36, 32, 16, 28, 21, 29, 7];
const dispName = (raw: number) => (raw < IMPL.length ? DISP[IMPL[raw]] : '');

const TYPE: Record<string, DetType> = {
  OPTISK: 'Røyk', 'HØYSENS OPTISK': 'Røyk', IONISK: 'Røyk', 'VIEW SENSOR': 'Røyk', 'DETEKTOR M/LYD': 'Røyk',
  VARME: 'Varme', HØYTEMP: 'Varme', LINJEVARME: 'Varme',
  MULTISENSOR: 'Multi', 'DUAL SENSOR': 'Multi', 'A-SENSOR': 'Multi', 'B-SENSOR': 'Multi', 'CO-SENSOR': 'Multi', HMO: 'Multi',
  'MANUELL MELDER': 'Manuell melder', FLAMME: 'Flamme', 'IR-BEAM': 'Linjedetektor', ASPIRASJON: 'Aspirasjon',
};
const IO_TYPES = new Set(['I/O-ENHET', 'STYREMODUL', 'UTGANGSMODUL']);
const SKIP_TYPES = new Set(['SIRENE', 'SIRENEMODUL']);

const AUX = ['', 'Brann (alle)', 'Brann fra manuell melder', 'Brann fra detektor', 'Feil', 'Forvarsel', 'Test', 'Utkobling', 'Forsinkelser aktive'];

interface Gfd {
  config_data: Record<string, unknown> & { company_name?: string };
  device_data: { text: string; zone: number; io_om_gp: number }[][];
  device_info: Record<string, { type: number | string }[][]>;
  zone_data: { text: string; io_om_gp: number[]; sec_stage_io: number }[];
  io_data: { loop_number: number; device_address: number }[][];
  io_info?: Record<string, { text?: string }>;
  common_io_data: { loop_number: number; device_address: number }[];
}

export function parseGfd(text: string): PanelImport {
  const d = JSON.parse(text) as Gfd;
  const panels = Object.keys(d.device_info ?? {}).map(Number).sort((a, b) => a - b);
  const hasTypes = panels.some((p) => d.device_info[p].some((loop) => loop.some((e) => Number(e.type))));
  const devs: { p: number; l: number; a: number; type: string; text: string; zone: number; io: number }[] = [];
  for (const p of panels) {
    d.device_info[p].forEach((loop, li) => {
      const data = d.device_data[(p - 1) * 4 + li];
      if (!data) return;
      loop.forEach((e, ai) => {
        const dv = data[ai];
        const t = Number(e.type);
        if (!dv || !(t || clean(dv.text) || dv.zone)) return;
        devs.push({ p, l: li + 1, a: ai + 1, type: t ? dispName(t) : '', text: clean(dv.text), zone: dv.zone, io: dv.io_om_gp });
      });
    });
  }
  const multiPanel = new Set(devs.map((x) => x.p)).size > 1;
  const loopLabel = (p: number, l: number) => (multiPanel ? `${p}.${l}` : String(l));
  const zoneName = (z: number) => (z ? clean(d.zone_data[z - 1]?.text) || `Sone ${z}` : '');

  // I/O: felles I/O (alle branner) og I/O-grupper styrt av soner/enheter
  const key = (l: number, a: number) => `${l}|${a}`;
  const common = new Set((d.common_io_data ?? []).filter((x) => x.device_address).map((x) => key(x.loop_number + 1, x.device_address)));
  const groupOf = new Map<string, number[]>();
  (d.io_data ?? []).forEach((g, gi) => g.forEach((x) => {
    if (!x.device_address) return;
    const k = key(x.loop_number + 1, x.device_address);
    groupOf.set(k, [...(groupOf.get(k) ?? []), gi + 1]);
  }));
  const triggersFor = (k: string) => {
    const t: string[] = [];
    if (common.has(k)) t.push('All brann (felles I/O)');
    for (const g of groupOf.get(k) ?? []) {
      const zs = d.zone_data.map((z, i) => ((z.io_om_gp ?? []).includes(g) || z.sec_stage_io === g ? zoneName(i + 1) : '')).filter(Boolean);
      const ds = devs.filter((x) => x.io === g).map((x) => `${addr(x.l, x.a)}${x.text ? ` ${x.text}` : ''}`);
      const name = clean(d.io_info?.[String(g - 1)]?.text);
      const src = [...zs, ...ds];
      t.push(src.length > 4 ? `${name || `I/O-gruppe ${g}`} (${src.length} soner/enheter)` : src.join(', ') || name || `I/O-gruppe ${g}`);
    }
    return t.join('; ');
  };

  const detectors: ImportedDetector[] = [];
  const controls: ImportedControl[] = [];
  for (const x of devs) {
    const k = key(x.l, x.a);
    const isIo = IO_TYPES.has(x.type) || ((common.has(k) || groupOf.has(k)) && !TYPE[x.type]);
    if (isIo) { controls.push({ styring: x.text || x.type, adresse: addr(loopLabel(x.p, x.l), x.a), utlost_av: triggersFor(k) }); continue; }
    if (SKIP_TYPES.has(x.type) || (!x.type && x.a >= 94)) continue; // alarmorganer
    detectors.push({ sloyfe: loopLabel(x.p, x.l), adresse: addr(loopLabel(x.p, x.l), x.a), type: x.type ? TYPE[x.type] ?? 'Annet' : '', sone: zoneName(x.zone), plassering: x.text });
  }
  const c = d.config_data ?? {};
  for (const n of [1, 2]) {
    const trig = Number(c[`aux_relay_${n}_trigger`] ?? 0);
    if (trig) controls.push({ styring: `Aux-relé ${n}`, adresse: 'Sentral', utlost_av: AUX[trig] ?? `Kode ${trig}` });
  }
  const notes: string[] = [];
  if (!hasTypes) notes.push('Filen er lagret uten enhetsdata, så detektortypene mangler. Hent konfigurasjonen på nytt med «hent enhetsdata» avkrysset, eller fyll inn typene selv.');
  return {
    format: 'Elotec M-serie (.gfd)',
    site: clean(c.company_name),
    panel: { fabrikat: 'Elotec', sentraltype: 'M-serie' },
    detectors, controls, notes,
  };
}

// ---------------------------------------------------------------- Magnum (.gfl)

const CP850_HI = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
export const cp850 = (b: Uint8Array) => Array.from(b, (c) => (c < 128 ? String.fromCharCode(c) : CP850_HI[c - 128])).join('').replace(/\0.*$/s, '');

const DEV = 0x7f428, REC = 40, LOOPLEN = 126, ZONE = 0x6c228, ZREC = 34, CIO = 0x71228, SITE = 0x7023f;
const LOG_TYPES: Record<number, string> = { 1: 'SIRENE', 2: 'I/O-ENHET', 5: 'OPTISK', 6: 'VARME', 7: 'MANUELL MELDER', 29: 'MULTISENSOR' };

function findBytes(b: Uint8Array, s: string, from = 0): number {
  const n = Array.from(s, (ch) => ch.charCodeAt(0));
  outer: for (let i = from; i <= b.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (b[i + j] !== n[j]) continue outer;
    return i;
  }
  return -1;
}

export function parseGfl(b: Uint8Array): PanelImport {
  if (b.length < DEV + REC * LOOPLEN) throw new Error('Filen er for kort til å være en Magnum-fil');
  const dev = (l: number, a: number) => {
    const o = DEV + REC * ((l - 1) * LOOPLEN + a - 1);
    return { text: clean(cp850(b.subarray(o, o + 22))), zone: b[o + 23], ctrl: b[o + 28] };
  };
  const zoneName = (z: number) => (z ? clean(cp850(b.subarray(ZONE + ZREC * (z - 1), ZONE + ZREC * (z - 1) + 16))) || `Sone ${z}` : '');
  // Enhetstyper finnes bare i hendelsesloggen (18 byte per hendelse)
  const hdr = findBytes(b, 'Magnum');
  const panelName = hdr >= 0 ? clean(cp850(b.subarray(hdr, hdr + 30))) : '';
  const seen = new Map<string, Map<number, number>>();
  if (hdr >= 0) {
    let start = -1;
    for (let j = hdr; j < b.length - 36; j++) {
      const r = b.subarray(j, j + 18);
      if (r[12] >= 20 && r[12] <= 40 && r[13] >= 1 && r[13] <= 12 && r[14] >= 1 && r[14] <= 31 && r[15] < 24 && r[16] < 60 && r[17] === 0 && (b.length - j) % 18 === 0) { start = j; break; }
    }
    for (let k = start; start >= 0 && k + 18 <= b.length; k += 18) {
      const r = b.subarray(k, k + 18);
      if (!(r[2] & 0x80) || !r[5] || !r[6]) continue;
      const key = `${r[4]}|${r[5]}`;
      const m = seen.get(key) ?? new Map<number, number>();
      m.set(r[6], (m.get(r[6]) ?? 0) + 1);
      seen.set(key, m);
    }
  }
  const typeOf = (l: number, a: number) => {
    const m = seen.get(`${l}|${a}`);
    if (!m) return '';
    const best = [...m.entries()].sort((x, y) => y[1] - x[1])[0][0];
    return LOG_TYPES[best] ?? '';
  };
  const common = new Set<string>();
  for (let o = CIO; b[o] && o < CIO + 3 * 512; o += 3) common.add(`${b[o]}|${b[o + 1]}`);

  const detectors: ImportedDetector[] = [];
  const controls: ImportedControl[] = [];
  for (let l = 1; l <= 4; l++) {
    for (let a = 1; a <= 125; a++) {
      const d = dev(l, a);
      if (!d.text && !d.zone) continue;
      const t = typeOf(l, a);
      const k = `${l}|${a}`;
      if (t === 'I/O-ENHET' || common.has(k)) { controls.push({ styring: d.text || 'I/O', adresse: addr(l, a), utlost_av: common.has(k) ? 'All brann (felles I/O)' : '' }); continue; }
      if (t === 'SIRENE' || a >= 94) continue;
      detectors.push({ sloyfe: String(l), adresse: addr(l, a), type: t ? TYPE[t] ?? 'Annet' : '', sone: zoneName(d.zone), plassering: d.text });
    }
  }
  const notes = ['Magnum-filer har ikke enhetstyper; typene er hentet fra hendelsesloggen der enheten har meldt noe. Sjekk og fyll inn resten.'];
  const ver = /Version\s*([\w.]+(?:\s+B\d+)?)/i.exec(panelName)?.[1];
  return {
    format: 'Elotec Magnum (.gfl)',
    site: clean(cp850(b.subarray(SITE, SITE + 32))),
    panel: { fabrikat: 'Elotec', sentraltype: panelName.replace(/\s*Version.*$/i, '') || 'Magnum', programvareversjon: ver },
    detectors, controls, notes,
  };
}
