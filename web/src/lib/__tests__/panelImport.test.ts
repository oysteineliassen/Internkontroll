import { describe, expect, it } from 'vitest';
import { cp850 } from '../panelImport/elotec';
import { fwType } from '../panelImport/firewin';
import { isTar, parsePanelFile, untar, type PanelDeps } from '../panelImport';
import { parseXml, all } from '../panelImport/xml';

describe('innlesing fra sentralfil', () => {
  it('XML-leseren tar elementer, attributter og entiteter', () => {
    const r = parseXml('<?xml version="1.0"?><A x="1"><B n="Rø &amp; ø"/><!-- c --><B n=\'2\'>t</B></A>');
    expect(r.tag).toBe('A');
    expect(all(r, 'B').map((b) => b.attrs.n)).toEqual(['Rø & ø', '2']);
  });
  it('cp850 har 128 tegn i øvre halvdel og gir æøå', () => {
    expect(cp850(new Uint8Array([0x9b, 0x9d, 0x86, 0x91, 0x92, 0x8f]))).toBe('ø' + 'Ø' + 'å' + 'æ' + 'Æ' + 'Å');
  });
  it('FireWin-typer', () => {
    expect(fwType('ESSMOPT')).toBe('Røyk');
    expect(fwType('IQSO2T')).toBe('Multi');
    expect(fwType('ESMC')).toBe('Manuell melder');
    expect(fwType('IQSAL')).toBeNull();
    expect(fwType('ESREM')).toBeNull();
    expect(fwType('ESGEN')).toBe('');
  });
  it('tar-leseren finner filene', () => {
    const block = new Uint8Array(1536);
    const enc = new TextEncoder();
    block.set(enc.encode('a/Config_x.xml'), 0);
    block.set(enc.encode('00000000003\0'), 124);
    block[156] = 48;
    block.set(enc.encode('abc'), 512);
    expect(untar(block).map((f) => [f.name, new TextDecoder().decode(f.data)])).toEqual([['a/Config_x.xml', 'abc']]);
  });
  it('AutroPrime: detektorer, soner og styringer', async () => {
    const xml = `<AFS_BS200 SiteName="Test"><FILE SiteName="Testbygg"/><GLOBAL_DATA SoftwareVersion="2.1"/>
      <MEDIUM_PANEL><AL Id="A0" LoopAct="1"><CONTENT>
        <CAR Id="A1" LSI="001"><PNT Func="OPT" Id="A2" Name="Kontor" CAR_ID="A1"/></CAR>
        <PNT Func="MCP" Id="A3" Name="Inngang" LSI="002"/>
        <CAR Id="A4" LSI="003"><OUT Func="OUT" Id="A5" Name="Ventilasjon" CAR_ID="A4"/></CAR>
      </CONTENT></AL></MEDIUM_PANEL>
      <ZONE><DZ Id="J0" Name="Standard"/><DZ Id="J1" Name="1. etg" Ids="A2 A3"/></ZONE>
      <CAUSE_EFFECT><DZ_ACT Name="Vent" InIds="J1" OutIds="A5"/></CAUSE_EFFECT></AFS_BS200>`;
    const r = await parsePanelFile('Config.xml', new TextEncoder().encode(xml), {} as PanelDeps);
    expect(r.site).toBe('Testbygg');
    expect(r.panel.programvareversjon).toBe('2.1');
    expect(r.detectors).toEqual([
      { sloyfe: '1', adresse: '1.001', type: 'Røyk', sone: '1. etg', plassering: 'Kontor' },
      { sloyfe: '1', adresse: '1.002', type: 'Manuell melder', sone: '1. etg', plassering: 'Inngang' },
    ]);
    expect(r.controls).toEqual([{ styring: 'Ventilasjon', adresse: '1.003', utlost_av: '1. etg' }]);
    expect(r.panel.antall_detektorer).toBe('1');
    expect(r.panel.antall_manuelle).toBe('1');
  });
  it('AutroSafe – generert fil (AutrosafeEnhanced/Autrosafe_1.xml)', async () => {
    const xml = `<?xml version="1.0" encoding="Windows-1252"?><AutroSafeSystem TagName="TEST" StationID="1"><AS_Version C_Version="4.11" CS_Version="4.76.0"/>
      <AutroSafePanel TagName="BS-320" Type="BS420" UnitID="PA1">
        <AutroSafeUnit TagName="SLØYFE A1" UnitID="DL2" SubType="A"/>
        <AutroSafeUnit TagName="A1 001" UnitID="PT1" SubType="FM" DzID="DZ1" DzTag="TRAPP MM" LoopID="DL2" LoopTag="SLØYFE A1" Description=""/>
        <AutroSafeUnit TagName="A1 002 LAGER" UnitID="PT2" SubType="FO" DzID="DZ2" DzTag="LAGER" LoopID="DL2" LoopTag="SLØYFE A1" Description=""/>
        <AutroSafeUnit TagName="A2 010" UnitID="PT3" SubType="FU" DzID="DZ3" DzTag="GANG" LoopID="DL3" LoopTag="SLØYFE A2" Description=""/>
        <AutroSafeUnit TagName="KLOKKER" UnitID="FD1" SubType="Sounder" AzID="AZ1" AzTag="BUTIKK" LoopID="DL7" LoopTag="STYRINGER 1-4"/>
        <AutroSafeUnit TagName="Brannpanel" UnitID="OP3" SubType="BU-110 Fire Brigade Panel" LoopID="DL2" LoopTag="SLØYFE A1"/>
      </AutroSafePanel></AutroSafeSystem>`;
    const r = await parsePanelFile('AutrosafeEnhanced/Autrosafe_1.xml', new TextEncoder().encode(xml), {} as PanelDeps);
    expect(r.format).toBe('AutroSafe (AutrosafeEnhanced)');
    expect(r.panel.sentraltype).toBe('AutroSafe (BS420)');
    expect(r.detectors).toEqual([
      { sloyfe: 'A1', adresse: 'A1 001', type: 'Manuell melder', sone: 'TRAPP MM', plassering: '' },
      { sloyfe: 'A1', adresse: 'A1 002', type: 'Røyk', sone: 'LAGER', plassering: 'LAGER' },
      { sloyfe: 'A2', adresse: 'A2 010', type: 'Annet', sone: 'GANG', plassering: '' },
    ]);
    expect(r.controls).toEqual([{ styring: 'KLOKKER', adresse: 'STYRINGER 1-4', utlost_av: 'Alarmsone BUTIKK' }]);
    expect(r.notes.join(' ')).toMatch(/FU \(1\)/);
  });
  it('gjenkjenner tar uten «ustar»-merke på kontrollsummen', () => {
    const h = new Uint8Array(1024);
    h.set(new TextEncoder().encode('a/Autrosafe_1.xml'), 0);
    h.set(new TextEncoder().encode('00000000000\0'), 124);
    let sum = 0; for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    h.set(new TextEncoder().encode(sum.toString(8).padStart(6, '0') + '\0 '), 148);
    expect(isTar(h)).toBe(true);
    h[0] = 66; expect(isTar(h)).toBe(false);
  });
});

// Eksempelfiler (kundedata – ligger ikke i git). Kjør med PANEL_SAMPLES=<mappe> npx vitest run panelImport
const dir = process.env.PANEL_SAMPLES;
describe.skipIf(!dir)('eksempelfiler', () => {
  it('leser alle filene', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const deps: PanelDeps = {
      async bunzip(b) { const m = (await import('seek-bzip')) as unknown as { decode(x: Buffer): Buffer }; return new Uint8Array(m.decode(Buffer.from(b))); },
      async openSqlite(b) { const init = (await import('sql.js')).default; const SQL = await init(); return new SQL.Database(b); },
      async readMdb(b) {
        const { default: MDBReader } = await import('mdb-reader');
        const r = new MDBReader(Buffer.from(b));
        const names = new Set(r.getTableNames());
        return (n) => (names.has(n) ? (r.getTable(n).getData() as Record<string, unknown>[]) : []);
      },
    };
    const out: string[] = [];
    for (const f of fs.readdirSync(dir!).sort()) {
      const b = new Uint8Array(fs.readFileSync(path.join(dir!, f)));
      try {
        const r = await parsePanelFile(f, b, deps);
        const types = r.detectors.reduce<Record<string, number>>((m, d) => ({ ...m, [d.type || '?']: (m[d.type || '?'] ?? 0) + 1 }), {});
        out.push(`== ${f}\n  ${r.format} | ${JSON.stringify(r.panel)}\n  detektorer ${r.detectors.length} ${JSON.stringify(types)} | styringer ${r.controls.length}\n  ${r.notes.join(' / ')}`);
        out.push(...r.detectors.slice(0, 3).map((d) => `  D ${JSON.stringify(d)}`));
        out.push(...r.detectors.filter((d) => !d.sone).slice(0, 2).map((d) => `  D-uten-sone ${JSON.stringify(d)}`));
        out.push(...r.controls.slice(0, 8).map((c) => `  S ${JSON.stringify(c)}`));
        // Tilgangskoder skal aldri komme med
        expect(JSON.stringify(r)).not.toMatch(/installer_code|master_code|service_codes|PASSWEB/i);
      } catch (e) { out.push(`== ${f}\n  FEIL: ${(e as Error).message}`); }
    }
    fs.writeFileSync(path.join(process.env.PANEL_OUT ?? dir!, '..', 'panel_summary.txt'), out.join('\n'));
  }, 120_000);
});
