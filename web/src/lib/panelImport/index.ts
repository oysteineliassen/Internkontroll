import { unzipSync } from 'fflate';
import { parseAutronicaXml } from './autronica';
import { parseGfd, parseGfl } from './elotec';
import { parseEsmi } from './esmi';
import { parseFireWin, type SqlLike } from './firewin';
import { parseInim, type TableReader } from './inim';
import { clean, type PanelImport, withCounts } from './types';
import { decodeXml, first, parseXml } from './xml';

export type { PanelImport, ImportedControl, ImportedDetector, PanelInfo } from './types';

/** Tunge biblioteker (SQLite, Access, bzip2) gis inn utenfra, så de bare lastes når de trengs. */
export interface PanelDeps {
  bunzip(bytes: Uint8Array): Promise<Uint8Array>;
  openSqlite(bytes: Uint8Array): Promise<SqlLike & { close(): void }>;
  readMdb(bytes: Uint8Array): Promise<TableReader>;
}

export const PANEL_FILE_ACCEPT = '.xml,.bz2,.tar,.gfd,.gfl,.fepx,.fep,.bck,.mdb,.json,.fsc,.ac';
export const PANEL_FORMATS = 'AutroPrime (Config.xml), AutroSafe (.tar.bz2), Elotec (.gfd/.gfl), Eltek FireWin (.fepx), Nortek (.bck), Esmi (.json), Siemens (.fsc)';

/**
 * Er dette et tar-arkiv? Sjekker kontrollsummen i første blokk, så også eldre tar uten «ustar»-merke
 * gjenkjennes uansett filnavn (f.eks. «…tar (1).bz2» fra nedlastinger).
 */
export function isTar(b: Uint8Array): boolean {
  if (b.length < 512 || b[0] === 0) return false;
  const field = new TextDecoder('latin1').decode(b.subarray(148, 156)).replace(/\0.*$/, '').trim();
  if (!/^[0-7]+$/.test(field)) return false;
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : b[i];
  return sum === parseInt(field, 8);
}

/** Enkel tar-leser (ustar). */
export function untar(b: Uint8Array): { name: string; data: Uint8Array }[] {
  const out: { name: string; data: Uint8Array }[] = [];
  const str = (o: number, n: number) => new TextDecoder('latin1').decode(b.subarray(o, o + n)).replace(/\0.*$/s, '');
  for (let o = 0; o + 512 <= b.length;) {
    const name = str(o, 100);
    if (!name) break;
    const size = parseInt(str(o + 124, 12).trim() || '0', 8);
    const prefix = str(o + 257, 6).startsWith('ustar') ? str(o + 345, 155) : '';
    const type = String.fromCharCode(b[o + 156] || 48);
    if (type === '0' || type === '\0') out.push({ name: prefix ? `${prefix}/${name}` : name, data: b.subarray(o + 512, o + 512 + size) });
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

const fromTar = (entries: { name: string; data: Uint8Array }[]): PanelImport => {
  const xmls = entries.filter((e) => /\.xml$/i.test(e.name));
  // AutroSafe: Config_*.xml er konfigurasjonen; de andre XML-filene er genererte
  const ordered = [...xmls.filter((e) => /(^|\/)Config_[^/]*\.xml$/i.test(e.name)), ...xmls.filter((e) => !/(^|\/)Config_[^/]*\.xml$/i.test(e.name))];
  for (const e of ordered) {
    const r = parseAutronicaXml(decodeXml(e.data));
    if (r) return r;
  }
  throw new Error('Fant ingen AutroSafe-konfigurasjon i arkivet (verken Config_*.xml eller AutrosafeEnhanced/Autrosafe_*.xml).');
};

function siemens(files: Record<string, Uint8Array>): PanelImport {
  // Toppteksten (sentraltype, sist lagret) står i klartekst; selve konfigurasjonen er kryptert
  let head: ReturnType<typeof parseXml> | null = null;
  for (const n of Object.keys(files).filter((x) => /\.xml$/i.test(x))) {
    const t = new TextDecoder('latin1').decode(files[n].subarray(0, 40)).trimStart();
    if (!t.startsWith('<')) continue;
    const x = parseXml(decodeXml(files[n]));
    if (x.tag === 'FS20Configuration' || first(x, 'BDV')) { head = x; break; }
  }
  const bdv = head ? clean(first(head, 'BDV')?.text).replace(/\.eBDV$/i, '') : '';
  const saved = head ? clean(first(head, 'LastSaved')?.text) : '';
  return {
    format: 'Siemens (.fsc)',
    panel: { fabrikat: 'Siemens', sentraltype: head?.tag === 'FS20Configuration' ? 'Sinteso FS20' : undefined, programvareversjon: bdv ? `BDV ${bdv}` : undefined },
    detectors: [], controls: [],
    notes: [
      'Konfigurasjonen i .fsc-filen er kryptert, så detektorer og styringer kan ikke leses. Eksporter gjerne en adresseliste (Excel/CSV) fra Siemens-verktøyet og les den inn i detektorlisten i stedet.',
      ...(saved ? [`Sist lagret: ${saved.replace('T', ' ').replace('Z', ' UTC')}`] : []),
    ],
  };
}

const ext = (name: string) => /\.(tar\.bz2|[^.]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
const isBz2 = (b: Uint8Array) => b[0] === 0x42 && b[1] === 0x5a && b[2] === 0x68;

/** Leser en sentralfil og returnerer detektorer, styringer og sentralinfo. Kaster feil med norsk tekst. */
export async function parsePanelFile(name: string, bytes: Uint8Array, deps: PanelDeps): Promise<PanelImport> {
  return withCounts(await parseRaw(name, bytes, deps));
}

async function parseRaw(name: string, b: Uint8Array, deps: PanelDeps): Promise<PanelImport> {
  const e = ext(name);
  if (e === 'ac') throw new Error('.ac-filen er AutroSafe-programmeringsfilen (binær) og kan ikke leses. Bruk den genererte .tar.bz2-filen.');
  if (isBz2(b)) return parseRaw(name.replace(/\.bz2$/i, ''), await deps.bunzip(b), deps);
  if (e === 'tar' || isTar(b)) return fromTar(untar(b));
  if (e === 'gfl' || new TextDecoder('latin1').decode(b.subarray(0, 24)).includes('GFEConnector')) return parseGfl(b);
  if (e === 'bck' || e === 'mdb' || new TextDecoder('latin1').decode(b.subarray(4, 19)) === 'Standard Jet DB') {
    return parseInim(await deps.readMdb(b));
  }
  if (isZip(b)) {
    const files = unzipSync(b);
    const sdb = Object.keys(files).find((n) => /\.sdb$/i.test(n));
    if (sdb) {
      const db = await deps.openSqlite(files[sdb]);
      try { return parseFireWin(db); } finally { db.close(); }
    }
    if (Object.keys(files).some((n) => /crypto\.xml$/i.test(n) || /config\.xml$/i.test(n))) return siemens(files);
    throw new Error('Kjente ikke igjen innholdet i zip-filen.');
  }
  const head = new TextDecoder('latin1').decode(b.subarray(0, 400)).trimStart();
  if (head.startsWith('<')) {
    const r = parseAutronicaXml(decodeXml(b));
    if (r) return r;
    throw new Error('XML-filen er ikke en kjent sentralkonfigurasjon (AutroPrime eller AutroSafe).');
  }
  if (head.startsWith('{')) {
    const text = new TextDecoder('utf-8').decode(b);
    if (/"created_by"\s*:\s*\{\s*"name"\s*:\s*"FireXpert"/.test(text.slice(0, 2000))) return parseEsmi(text);
    if (/"device_data"/.test(text)) return parseGfd(text);
    throw new Error('JSON-filen er ikke en kjent sentralkonfigurasjon (Esmi eller Elotec).');
  }
  throw new Error(`Ukjent filformat. Støttet: ${PANEL_FORMATS}.`);
}
