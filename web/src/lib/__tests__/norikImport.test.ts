import { describe, expect, it } from 'vitest';
import { normSeverity, parseNorik, toLines } from '../norikImport/parse';
import { deviationRow, gradeFields, shortTitle } from '../norikImport/map';

// Fiktiv rapport (ingen ekte kundedata)
const foot = (n: number, t: number) => `01.02.2026 10:00:00 - www.norik.no ${n}/${t}`;
const pages = [
  ['Internkontroll', 'Brannalarm årskontroll', 'Eksempel AS', 'Testveien 1', 'Kontrollnummer: 4711', 'Utført: 15.01.2026', foot(1, 4)],
  ['Oversikt', 'Eksempel AS', 'Testveien 1', 'Totalt antall avvik 1 1 0 1 1', foot(2, 4)],
  ['Avvik', 'Eksempel AS', 'Testveien 1',
    '2. etg, bod', 'Id: 17 2 - Må utbedres', 'Detektor mangler i bod. Bør monteres.', 'Tiltak', 'Monter detektor', 'Prisestimat', 'kr 2 000,00',
    'Lukkingsfrist 01.03.2026',
    'Kjeller', 'Id: 18 Utbedret 20.01.2026 Ola Tekniker', 'Sirene ute av drift', foot(3, 4)],
  ['Anbefalinger', 'Eksempel AS', 'Testveien 1', 'Hele bygget', 'Id: 3', 'Vurder talevarsling', 'Nr: 01.003', foot(4, 4)],
];

describe('Norik-import', () => {
  it('leser forside, avvik, anbefaling og sjekker mot oversikten', () => {
    const r = parseNorik(pages);
    expect(r).toMatchObject({ isNorik: true, template: 'internkontroll', controlNo: '4711', performed: '2026-01-15', customerName: 'Eksempel AS', buildingName: 'Testveien 1', title: 'Brannalarm årskontroll', discipline: 'brannalarm' });
    expect(r.findings).toHaveLength(3);
    const [a, b, c] = r.findings;
    expect(a).toMatchObject({ id: '17', kind: 'avvik', severity: 'G2', status: 'apen', location: '2. etg, bod', action: 'Monter detektor', estimate: 2000, deadline: '2026-03-01' });
    expect(b).toMatchObject({ id: '18', status: 'utbedret', statusDate: '2026-01-20', severity: null, location: 'Kjeller' });
    expect(c).toMatchObject({ id: '3', kind: 'anbefaling', equipment: { Nr: '01.003' } });
    expect(r.warnings).toEqual([]);
  });
  it('varsler når antallet ikke stemmer med oversikten, og for andre PDF-er', () => {
    const p = pages.map((x) => [...x]); p[1][3] = 'Totalt antall avvik 2 2 0 2 2';
    expect(parseNorik(p).warnings.join()).toMatch(/Oversikten sier 4 avvik, men 2/);
    expect(parseNorik([['Rapport', 'Noe annet']]).isNorik).toBe(false);
  });
  it('normaliserer grader og mapper til appens kategorier', () => {
    expect(['3 - HASTER', 'TG2 - Viktig avvik', 'AG0 - Merknad', 'HASTER', 'x'].map(normSeverity)).toEqual(['G3', 'TG2', 'AG0', 'G3', null]);
    expect(gradeFields({ kind: 'avvik', severity: 'G3' })).toEqual({ kind: 'avvik', severity: 3 });
    expect(gradeFields({ kind: 'avvik', severity: 'AG2' })).toEqual({ kind: 'avvik', severity: 2, grade_code: 'AG2' });
    expect(gradeFields({ kind: 'avvik', severity: 'TG0' })).toMatchObject({ kind: 'observasjon', severity: null });
    expect(gradeFields({ kind: 'avvik', severity: null })).toEqual({ kind: 'avvik', severity: null });
    expect(gradeFields({ kind: 'anbefaling', severity: null })).toEqual({ kind: 'anbefaling', severity: null });
  });
  it('lager avviksrad med tittel, status og kilde', () => {
    const r = parseNorik(pages);
    const row = deviationRow(r.findings[1], r, 'inst', 'insp');
    expect(row).toMatchObject({ title: 'Sirene ute av drift', status: 'utbedret', closed_at: '2026-01-20', inspection_id: 'insp' });
    expect(row.description).toMatch(/Importert fra Norik kontroll 4711, Id 18/);
    expect(shortTitle({ kind: 'avvik', id: '1', description: 'a'.repeat(100) })).toHaveLength(78);
  });
  it('slår sammen tekstbiter til linjer og hopper over dobbelt tegnet fet tekst', () => {
    const items = [{ str: 'Id:', x: 10, y: 700, w: 12 }, { str: '17', x: 25, y: 700.5, w: 8 }, { str: 'Id:', x: 10.3, y: 700.2, w: 12 }, { str: 'Neste', x: 10, y: 680, w: 20 }];
    expect(toLines(items)).toEqual(['Id: 17', 'Neste']);
  });
});

import { looksLikeAddress, normName, suggestPlacement } from '../norikImport/match';
import { guessDiscipline } from '../norikImport/parse';

describe('Norik-import: plassering', () => {
  const customers = [{ id: 'c1', name: 'Eksempel AS' }, { id: 'c2', name: 'Annen Kunde' }];
  const buildings = [{ id: 'b1', name: 'Blokk A', customer_id: 'c1', address: 'Testveien 1' }, { id: 'b2', name: 'Blokk B', customer_id: 'c1' }];
  const inst = [{ id: 'i1', name: 'Brannalarm', building_id: 'b1', discipline: 'brannalarm' }];
  it('finner eksisterende kunde, bygg (navn eller adresse) og anlegg', () => {
    expect(suggestPlacement({ customerName: 'EKSEMPEL as', buildingName: 'Testveien 1', discipline: 'brannalarm' }, customers, buildings, inst))
      .toMatchObject({ customerId: 'c1', buildingId: 'b1', installationId: 'i1', confirmed: false });
  });
  it('foreslår nytt bygg og nytt anlegg når de ikke finnes', () => {
    expect(suggestPlacement({ customerName: 'Eksempel AS', buildingName: 'Blokk C', discipline: 'nodlys' }, customers, buildings, inst))
      .toMatchObject({ customerId: 'c1', buildingId: null, buildingName: 'Blokk C', installationId: null, discipline: 'nodlys' });
  });
  it('foreslår ny kunde når navnet ikke finnes', () => {
    expect(suggestPlacement({ customerName: 'Helt Ny', buildingName: 'X', discipline: null }, customers, buildings, inst))
      .toMatchObject({ customerId: null, customerName: 'Helt Ny', buildingId: null, discipline: 'brannalarm' });
  });
  it('hjelpere', () => {
    expect(normName('Eksempel AS')).toBe(normName('eksempel'));
    expect(looksLikeAddress('Testveien 12B')).toBe(true);
    expect(looksLikeAddress('Blokk A')).toBe(false);
    expect(guessDiscipline('Nødlys årskontroll Avvik')).toBe('nodlys');
    expect(guessDiscipline('Kontrollrapport NEK 405-3')).toBe('elektro');
  });
});

import { assignImages } from '../norikImport/parse';

describe('Norik-import: bilder', () => {
  it('knytter bilder til nærmeste Id over, fortsettelse til forrige side, og hopper over logo', () => {
    const p = [
      ['Internkontroll', 'Tittel', 'Eksempel AS', 'Testveien 1', foot(1, 3)],
      ['Avvik', 'Eksempel AS', 'Testveien 1', 'Sted', 'Id: 1 2 - Må utbedres', 'Første', 'Sted', 'Id: 2 1 - Bør utbedres', 'Andre', foot(2, 3)],
      ['Avvik', 'Eksempel AS', 'Testveien 1', 'Fortsatt tekst', foot(3, 3)],
    ];
    const r = parseNorik(p);
    assignImages(r, [
      { idYs: [], images: [{ x: 444, y: 780, w: 123, h: 48 }] },
      { idYs: [700, 400], images: [{ x: 325, y: 500, w: 180, h: 180 }, { x: 325, y: 200, w: 180, h: 180 }, { x: 325, y: 200, w: 180, h: 180 }, { x: 444, y: 780, w: 123, h: 48 }] },
      { idYs: [], images: [{ x: 325, y: 550, w: 180, h: 180 }] },
    ]);
    expect(r.findings.map((f) => f.images.map((i) => i.page))).toEqual([[2], [2, 3]]);
  });
});

describe('forsidebilde fra Norik', () => {
  it('tar det største bildet på side 1 og klipper bort bølgebåndet nederst', async () => {
    const { coverImage, COVER_WAVE } = await import('../norikImport/parse');
    const photo = { x: 0, y: 351.92, w: 595.2, h: 490.08 }; // 1280×1054 px
    const logo = { x: 30, y: 67, w: 123, h: 48 };
    const c = coverImage([{ idYs: [], images: [logo, photo] }])!;
    expect(c.page).toBe(1);
    expect(c.box.w).toBe(595.2);
    expect(c.box.y).toBeCloseTo(351.92 + 595.2 * COVER_WAVE, 3); // bunnen flyttes opp
    expect(c.box.y + c.box.h).toBeCloseTo(351.92 + 490.08, 3);   // toppen beholdes
    // Lavere bilde: samme bånd målt fra bunnen
    const low = coverImage([{ idYs: [], images: [{ x: 0, y: 400, w: 595.2, h: 435 }] }])!;
    expect(low.box.y - 400).toBeCloseTo(595.2 * COVER_WAVE, 3);
  });
  it('ingen forside uten stort bilde, eller hvis lite blir igjen', async () => {
    const { coverImage } = await import('../norikImport/parse');
    expect(coverImage([{ idYs: [], images: [{ x: 30, y: 67, w: 123, h: 48 }] }])).toBeNull();
    expect(coverImage([{ idYs: [], images: [{ x: 0, y: 0, w: 595, h: 220 }] }])).toBeNull();
    expect(coverImage([])).toBeNull();
  });
});

describe('ukjent seksjon', () => {
  it('gir varsel og blandes ikke med seksjonen foran', () => {
    const foot = (i: number) => `01.02.2026 10:00:00 - www.norik.no ${i}/3`;
    const r = parseNorik([['Servicerapport', foot(1)], ['Brannøvelse', 'Eksempel AS', 'Testveien 1', 'x', foot(2)], ['Noe nytt', 'Eksempel AS', 'Testveien 1', 'y', foot(3)]]);
    expect(r.sections.map((x) => [x.type, x.from, x.to])).toEqual([['Forside', 1, 1], ['Brannøvelse', 2, 2], ['Noe nytt', 3, 3]]);
    expect(r.warnings.join()).toContain('Noe nytt');
  });
});
