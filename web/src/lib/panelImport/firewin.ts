import { addr, clean, type DetType, type ImportedControl, type ImportedDetector, type PanelImport } from './types';

/** Eltek FireWin Explorer (.fepx = zip med ProjectData.sdb, SQLite). */

export interface SqlLike { exec(sql: string): { columns: string[]; values: unknown[][] }[] }
type Row = Record<string, unknown>;
function rows(db: SqlLike, sql: string): Row[] {
  try {
    const r = db.exec(sql)[0];
    return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : [];
  } catch { return []; }
}

const PANELS: Record<string, string> = {
  ANX90: 'Anx 90', ANX95: 'Anx 95', PANEL: 'Anx 95E', DEDA1: 'Delta DA Quad Mono', DEDAE: 'Delta DA Esser', DEDAI: 'Delta DA Quad',
  DEDAM: 'Delta DA EL Specter', DEDAP: 'Delta DA Quad+', DEDAS: 'Delta DA/E/Q Slave', DELDA: 'Delta DA',
};

export function fwType(t: string): DetType | null {
  if (/REM$/.test(t)) return null;                                   // fjernet/ledig adresse
  if (/(SAL|FAL|SFAL|VSFAL)$/.test(t) && /^IQ/.test(t)) return null; // alarmorganer
  if (/GEN$/.test(t)) return '';                                      // ikke definert type
  if (/MC$/.test(t)) return 'Manuell melder';
  if (/(SMOPT|SMIO|SSMO)$/.test(t)) return 'Røyk';
  if (/(O2T|OTBA|OTB|OTG|OTI|OT)$/.test(t)) return 'Multi';
  if (/(TME|TM|TD|HEAT)$/.test(t)) return 'Varme';
  if (/FLAME$/.test(t)) return 'Flamme';
  if (/BEAM$/.test(t)) return 'Linjedetektor';
  if (/(ASPIR|ASARD2|IOASP)$/.test(t)) return 'Aspirasjon';
  if (/(SPR|ZM|ZMEK|ZMFSA|TALSPR|IQTALS)$/.test(t)) return 'Annet';
  return null; // moduler/transpondere: ikke i detektorlisten
}

const SKIP_OUT = new Set(['', 'NU', 'FIRESO', 'QUADSP', 'PREALSO']);
const OUT_LABEL: Record<string, string> = {
  FAULT: 'Feil', FAULTSO: 'Feil (feiloverføring)', FAULTPU: 'Feil', PREAL: 'Forvarsel', ISOLATE: 'Utkobling', ISOLOUTP: 'Utkobling',
  ANY: 'Utkobling', MAINS: 'Nettfeil', COM: 'Kommunikasjonsfeil',
};

export function parseFireWin(db: SqlLike): PanelImport {
  const panels = rows(db, 'select Id, Number, Type, Name, SwVersion from Panel');
  const circuits = rows(db, 'select Id, Number, PanelId, Type, OutputType, Name, TBNumber, Delay from Circuit');
  const units = rows(db, 'select Id, UnitNo, CircuitId, Type, Name, Description from AddrUnit');
  const zones = rows(db, 'select Id, ParentZone, Number, Type, Name from Zone');
  const causes = rows(db, 'select SoneId, InId, InType from Cause');
  const al = rows(db, 'select Id, Name, AssignType from AlZone');
  const effects = rows(db, 'select SoneId, OutId, OutType from Effect');
  const det2al = rows(db, 'select DetZoneId, AlZoneId from DetToAlZone');
  const io = rows(db, 'select Id, UnitId, Name, TBNumber, OutputType, Delay, Description from IoCircuit');

  const panelNo = new Map(panels.map((p) => [p.Id, Number(p.Number)]));
  const circ = new Map(circuits.map((c) => [c.Id, c]));
  const loopPanels = new Set(circuits.filter((c) => c.Type === 'ANLOOPTR' || c.Type === 'ANLOOPT').map((c) => c.PanelId));
  const multi = loopPanels.size > 1;
  const loopLabel = (c: Row) => (multi ? `${panelNo.get(c.PanelId)}.${c.Number}` : String(c.Number));
  const zoneName = new Map(zones.map((z) => [z.Id, clean(z.Name)]));
  const zoneOfUnit = new Map(causes.filter((c) => c.InType === 'UNIT').map((c) => [c.InId, zoneName.get(c.SoneId) ?? '']));
  const unitById = new Map(units.map((u) => [u.Id, u]));

  const detectors: ImportedDetector[] = [];
  for (const u of units) {
    const c = circ.get(u.CircuitId);
    const t = fwType(String(u.Type ?? ''));
    if (!c || t === null) continue;
    const text = [clean(u.Name), clean(u.Description)].filter(Boolean).join(' – ');
    detectors.push({ sloyfe: loopLabel(c), adresse: addr(loopLabel(c), Number(u.UnitNo)), type: t, sone: zoneOfUnit.get(u.Id) ?? '', plassering: text });
  }

  // Styringer: utganger på sløyfeenheter (IoCircuit) og på sentralen (Circuit), med alarmgruppene som styrer dem
  const fireZones = new Set(zones.filter((z) => z.Type !== 'ZFIRE' && z.Type !== 'ZVCU').map((z) => z.Id));
  const alName = new Map(al.map((a) => [a.Id, a]));
  const triggers = (outType: string, outId: unknown, kind: string) => {
    const t = new Set<string>();
    for (const e of effects.filter((x) => x.OutType === outType && x.OutId === outId)) {
      const a = alName.get(e.SoneId);
      if (!a) continue;
      const dz = det2al.filter((x) => x.AlZoneId === a.Id).map((x) => x.DetZoneId);
      if (/ikke i bruk/i.test(String(a.Name ?? '')) && a.AssignType !== 'ATFIRE') continue; // oppsamlingsgruppe uten funksjon
      if (a.AssignType === 'ATFAULT') t.add(`Feil: ${clean(a.Name)}`);
      else if (a.AssignType === '2DET') t.add(`${clean(a.Name)} (2 detektorer)`);
      else if (fireZones.size > 1 && dz.filter((z) => fireZones.has(z)).length >= fireZones.size) t.add('Alle soner');
      else t.add(clean(a.Name));
    }
    if (!t.size && OUT_LABEL[kind]) t.add(OUT_LABEL[kind]);
    return [...t].join(', ');
  };
  const delay = (d: unknown) => (Number(d) > 0 ? ` (forsinket ${Number(d) * 20} s)` : '');
  const controls: ImportedControl[] = [];
  for (const o of io) {
    const kind = String(o.OutputType ?? '');
    if (SKIP_OUT.has(kind)) continue;
    const u = unitById.get(o.UnitId);
    const c = u ? circ.get(u.CircuitId) : undefined;
    controls.push({
      styring: clean(o.Name) || clean(o.Description) || kind,
      adresse: c && u ? `${addr(loopLabel(c), Number(u.UnitNo))}${o.TBNumber ? ` ${o.TBNumber}` : ''}` : '',
      utlost_av: triggers('ON_IO', o.Id, kind) + delay(o.Delay),
    });
  }
  for (const c of circuits) {
    const kind = String(c.OutputType ?? '');
    if (SKIP_OUT.has(kind) || !['SOOUTPUT', 'ALOUTPUT'].includes(String(c.Type))) continue;
    const p = panels.find((x) => x.Id === c.PanelId);
    controls.push({
      styring: clean(c.Name) || kind,
      adresse: `Sentral${panels.length > 1 && p ? ` ${clean(p.Name) || p.Number}` : ''} ${clean(c.TBNumber)}`.trim(),
      utlost_av: triggers('ON_TB', c.Id, kind) + delay(c.Delay),
    });
  }

  const main = panels.filter((p) => loopPanels.has(p.Id));
  const types = [...new Set(main.map((p) => PANELS[String(p.Type)] ?? String(p.Type)))];
  const site = rows(db, 'select Name from Site')[0];
  const notes: string[] = [];
  const gen = detectors.filter((d) => d.type === '').length;
  if (gen) notes.push(`${gen} adresser har «ikke definert type» i FireWin – sjekk dem på sentralen.`);
  return {
    format: 'Eltek FireWin (.fepx)',
    site: clean(site?.Name),
    panel: {
      fabrikat: 'Eltek',
      sentraltype: types.join(', ') + (main.length > 1 ? ` (${main.length} sentraler)` : ''),
      programvareversjon: [...new Set(main.map((p) => clean(p.SwVersion)).filter(Boolean))].join(', ') || undefined,
    },
    detectors, controls, notes,
  };
}
