import { addr, clean, type DetType, type ImportedControl, type ImportedDetector, type PanelImport } from './types';
import { all, ancestor, first, parseXml, type XNode } from './xml';

/** Felles for AutroPrime og AutroSafe (Autronica). */
const FUNC: Record<string, DetType> = {
  OPT: 'Røyk', MUL: 'Multi', MULTI: 'Multi', MUL_CO: 'Multi', AIO_MULTI: 'Multi', HET: 'Varme', HEAT: 'Varme',
  MCP: 'Manuell melder', FLAME: 'Flamme', FDI: 'Flamme', SPR: 'Annet', FAI: 'Annet',
};
const detType = (f: string | undefined): DetType => (f ? FUNC[f] ?? 'Annet' : '');

const OUT_TRIGGER: Record<string, string> = { FARE: 'Brannalarm (brannvesen)', FWRE: 'Feil (feiloverføring)' };

/**
 * Autronica (AutroSafe og AutroPrime) har hele adressen først i navnet: sløyfe og løpenummer, «A1 004».
 * «A1 001 TEKST» / «A3003» → { addr: 'A1 001', loop: 'A1', a: '001', rest: 'TEKST' }.
 */
function splitName(name: string): { a: string | null; loop: string | null; addr: string | null; rest: string } {
  const m = /^\s*([A-Z]?\d)\s?(\d{3})\b\s*(.*)$/.exec(name);
  return m ? { a: m[2], loop: m[1], addr: `${m[1]} ${m[2]}`, rest: m[3] } : { a: null, loop: null, addr: null, rest: name };
}

// ---------------------------------------------------------------- AutroPrime (Config.xml, rot AFS_BS200)

export function parseAutroPrime(root: XNode): PanelImport {
  const byId = new Map<string, XNode>();
  const stack = [root];
  while (stack.length) { const n = stack.pop()!; if (n.attrs.Id) byId.set(n.attrs.Id, n); stack.push(...n.children); }

  // Sløyfer: AL-elementene i rekkefølge (A0, B0, … → 1, 2, …); enhetene har samme bokstav i Id
  const loops = all(root, 'AL');
  const loopOf = (id: string) => { const i = loops.findIndex((l) => l.attrs.Id?.[0] === id[0]); return i >= 0 ? i + 1 : null; };
  const zones = all(root, 'DZ').filter((z) => z.attrs.Ids);
  const zoneOf = new Map<string, string>();
  for (const z of zones) for (const id of z.attrs.Ids.split(/\s+/)) zoneOf.set(id, clean(z.attrs.Name));
  const lsiOf = (e: XNode) => e.attrs.LSI ?? (e.attrs.CAR_ID ? byId.get(e.attrs.CAR_ID)?.attrs.LSI : undefined);
  const where = (e: XNode) => {
    const loop = e.attrs.Id ? loopOf(e.attrs.Id) : null;
    const lsi = lsiOf(e);
    return loop && lsi ? { loop, a: addr(loop, lsi) } : null;
  };

  const detectors: ImportedDetector[] = [];
  for (const p of all(root, 'PNT')) {
    const w = where(p);
    if (!w || ancestor(p, 'OB_IO')) continue;
    const n = splitName(p.attrs.Name ?? '');
    detectors.push({ sloyfe: n.loop ?? String(w.loop), adresse: n.addr ?? w.a, type: detType(p.attrs.Func), sone: zoneOf.get(p.attrs.Id) ?? '', plassering: clean(n.addr ? n.rest : p.attrs.Name) });
  }

  // Styringer: utganger (ikke alarmorganer) og hvilke aktiveringsgrupper som styrer dem
  const groups: XNode[] = [];
  const st = [root];
  while (st.length) { const n = st.pop()!; if (/_ACT$/.test(n.tag)) groups.push(n); st.push(...n.children); }
  const allZoneIds = new Set(zones.map((z) => z.attrs.Id));
  const controls: ImportedControl[] = [];
  for (const o of all(root, 'OUT')) {
    const id = o.attrs.Id;
    const func = o.attrs.Func ?? 'OUT';
    const by = groups.filter((g) => (g.attrs.OutIds ?? '').split(/\s+/).includes(id));
    const triggers = new Set<string>();
    for (const g of by) {
      const ins = (g.attrs.InIds ?? '').split(/\s+/).filter(Boolean);
      if (!ins.length) triggers.add(OUT_TRIGGER[func] ?? 'All brann');
      else if (ins.filter((i) => allZoneIds.has(i)).length === allZoneIds.size && allZoneIds.size > 1) triggers.add('Alle soner');
      else for (const i of ins) { const n = byId.get(i); if (n?.attrs.Name && !/^(Standard|Default)/i.test(n.attrs.Name)) triggers.add(clean(n.attrs.Name)); }
    }
    if (!by.length && OUT_TRIGGER[func]) triggers.add(OUT_TRIGGER[func]);
    const w = where(o);
    const on = splitName(o.attrs.Name ?? '');
    controls.push({ styring: clean(o.attrs.Name), adresse: on.addr ?? w?.a ?? (ancestor(o, 'OB_IO') ? 'Sentral' : ''), utlost_av: [...triggers].join(', ') });
  }

  const file = first(root, 'FILE');
  const panel = all(root, 'PANEL').find((p) => p.attrs.Func === 'OPERATOR_PANEL');
  const sw = first(root, 'GLOBAL_DATA')?.attrs.SoftwareVersion;
  return {
    format: 'AutroPrime (Config.xml)',
    site: clean(file?.attrs.SiteName ?? root.attrs.SiteName),
    panel: {
      fabrikat: 'Autronica',
      sentraltype: `AutroPrime${panel?.attrs.Hardware ? ` (${panel.attrs.Hardware})` : ''}`,
      programvareversjon: sw ?? undefined,
      antall_sloyfer: String(loops.filter((l) => l.attrs.LoopAct !== '0').length),
    },
    detectors, controls, notes: [],
  };
}

// ---------------------------------------------------------------- AutroSafe (Config_*.xml i .tar.bz2)

export function parseAutroSafe(root: XNode): PanelImport {
  const byId = new Map<string, XNode>();
  const st = [root];
  while (st.length) { const n = st.pop()!; if (n.attrs.Id && n.tag !== 'REF') byId.set(n.attrs.Id, n); st.push(...n.children); }
  const refs = (n: XNode | undefined) => (n ? all(n, 'REF').map((r) => r.attrs.Id) : []);

  const zoneOf = new Map<string, string>();
  const zones = all(root, 'DZ');
  for (const z of zones) for (const id of refs(z)) zoneOf.set(id, clean(z.attrs.Name));
  const loopNo = (e: XNode) => {
    const al = ancestor(e, 'AL');
    return al ? al.attrs.LoopLocalId ?? (/(\d+)\s*$/.exec(al.attrs.Name ?? '')?.[1] ?? '') : '';
  };

  const detectors: ImportedDetector[] = [];
  for (const p of all(root, 'PNT')) {
    const loop = loopNo(p);
    const { addr: full, loop: nl, rest } = splitName(p.attrs.Name ?? '');
    detectors.push({
      sloyfe: nl ?? loop, adresse: full ?? clean(p.attrs.Name), type: detType(p.attrs.Func),
      sone: zoneOf.get(p.attrs.Id) ?? '', plassering: clean(rest),
    });
  }

  const groups = [...all(root, 'ACT_GRP'), ...all(root, 'FARE_ACT_GRP')];
  const dzIds = new Set(zones.map((z) => z.attrs.Id));
  const controls: ImportedControl[] = [];
  for (const o of all(root, 'OUT')) {
    if (!o.attrs.Id || !o.attrs.Name) continue; // <OUT> uten navn er lister inni grupper
    const by = groups.filter((g) => refs(g.children.find((c) => c.tag === 'OUT')).includes(o.attrs.Id));
    const triggers = new Set<string>();
    for (const g of by) {
      const ins = refs(g).filter((i) => dzIds.has(i));
      if (g.tag === 'FARE_ACT_GRP' && !ins.length) triggers.add('All brann');
      else if (ins.length >= dzIds.size && dzIds.size > 1) triggers.add('Alle soner');
      else if (ins.length > 6) triggers.add(`${ins.length} soner (${clean(g.attrs.Name)})`);
      else for (const i of ins) triggers.add(clean(byId.get(i)?.attrs.Name));
    }
    if (o.attrs.Func === 'FARE' && !triggers.size) triggers.add('Brannalarm (brannvesen)');
    if (o.attrs.Func === 'FWRE') triggers.add('Feil (feiloverføring)');
    const car = ancestor(o, 'CAR');
    const { addr: full } = splitName(car?.attrs.Name ?? o.attrs.Name ?? '');
    controls.push({ styring: clean(o.attrs.Name), adresse: full ?? (ancestor(o, 'OUT_MODULE') ? 'Sentral' : ''), utlost_av: [...triggers].join(', ') });
  }

  const file = first(root, 'FILE');
  const panels = all(root, 'PANEL').filter((p) => p.attrs.Name);
  const tool = file?.attrs.ToolVersion;
  return {
    format: 'AutroSafe (AutroConfig)',
    site: clean(file?.attrs.SiteName),
    panel: {
      fabrikat: 'Autronica',
      sentraltype: `AutroSafe${panels.length ? ` (${[...new Set(panels.map((p) => p.attrs.Hardware ?? p.attrs.Name))].join(', ')})` : ''}`,
      antall_sloyfer: String(all(root, 'AL').length),
    },
    detectors, controls,
    notes: tool ? [`Laget med AutroConfig ${tool}. Programvareversjonen i sentralen står ikke i filen.`] : [],
  };
}

// ---------------------------------------------------------------- AutroSafe, generert fil (AutrosafeEnhanced/Autrosafe_*.xml, rot AutroSafeSystem)

/** Enhetstyper (SubType) vi kjenner sikkert ut fra filene. Andre typer tas med som «Annet». */
const SAFE_SUBTYPE: Record<string, DetType> = { FO: 'Røyk', FM: 'Manuell melder' };

export function parseAutroSafeSystem(root: XNode): PanelImport {
  const units = all(root, 'AutroSafeUnit');
  const loopOf = (u: XNode) => /^[A-Z]?(\d+)\s/.exec(u.attrs.TagName ?? '')?.[1] ?? /(\d+)\s*$/.exec(u.attrs.LoopTag ?? '')?.[1] ?? '';
  const detectors: ImportedDetector[] = [];
  const unknown = new Map<string, number>();
  for (const u of units.filter((x) => x.attrs.DzID)) {
    const { addr: full, loop: nl, rest } = splitName(u.attrs.TagName ?? '');
    const st = u.attrs.SubType ?? '';
    const type = SAFE_SUBTYPE[st] ?? 'Annet';
    if (!SAFE_SUBTYPE[st]) unknown.set(st || '(tom)', (unknown.get(st || '(tom)') ?? 0) + 1);
    detectors.push({
      sloyfe: nl ?? loopOf(u), adresse: full ?? clean(u.attrs.TagName), type,
      sone: clean(u.attrs.DzTag), plassering: clean(rest || u.attrs.Description),
    });
  }
  // Utganger: enheter på sløyfe/utgangskort som ikke er i en deteksjonssone (klokker, brannvesen, feil, styringer)
  const controls: ImportedControl[] = units
    .filter((u) => u.attrs.LoopID && !u.attrs.DzID && !/^(DL|OP)/.test(u.attrs.UnitID ?? ''))
    .map((u) => {
      const { addr: full } = splitName(u.attrs.TagName ?? '');
      return {
        styring: clean(u.attrs.TagName), adresse: full ?? clean(u.attrs.LoopTag),
        utlost_av: u.attrs.AzTag ? `Alarmsone ${clean(u.attrs.AzTag)}` : '',
      };
    });
  const panel = first(root, 'AutroSafePanel');
  const ver = first(root, 'AS_Version');
  const loops = new Set(detectors.map((d) => d.sloyfe).filter(Boolean));
  const notes: string[] = [];
  if (ver?.attrs.C_Version || ver?.attrs.CS_Version) notes.push(`Generert med AutroConfig ${ver.attrs.C_Version ?? '?'} (CS ${ver.attrs.CS_Version ?? '?'}).`);
  if (unknown.size) notes.push(`Enhetstype som ikke er tolket (står som «Annet»): ${[...unknown].map(([k, n]) => `${k} (${n})`).join(', ')}. Sjekk typen på disse.`);
  notes.push('Lest fra den genererte filen (Autrosafe_*.xml). Utløserne for styringene står ikke der, bare alarmsonen for klokker.');
  return {
    format: 'AutroSafe (AutrosafeEnhanced)',
    site: clean(root.attrs.TagName),
    panel: { fabrikat: 'Autronica', sentraltype: `AutroSafe${panel?.attrs.Type ? ` (${panel.attrs.Type})` : ''}`, antall_sloyfer: String(loops.size) },
    detectors, controls, notes,
  };
}

export function parseAutronicaXml(text: string): PanelImport | null {
  const root = parseXml(text);
  if (root.tag === 'AFS_BS200') return parseAutroPrime(root);
  if (root.tag === 'AUTRO_SAFE') return parseAutroSafe(root);
  if (root.tag === 'AutroSafeSystem') return parseAutroSafeSystem(root);
  return null;
}
