import { renderToBuffer } from '@react-pdf/renderer';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import images from '../__fixtures__/images.json';
import { ReportDocument, registerReportFonts } from '../ReportDocument';
import type { ReportData, ReportDeviation } from '../types';

const require = createRequire(import.meta.url);
registerReportFonts(
  require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'),
  require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),
);

const base = { org_id: 'o', created_at: '2026-11-10T08:00:00Z', updated_at: null, client_updated_at: '', updated_by: null, deleted_at: null };
const items: [string, string, string | null, number | null, string | null, number | null][] = [
  ['Sentral', 'Brannalarmsentral uten feil eller utkoblinger; hendelseslogg gjennomgått', 'ok', null, null, null],
  ['Dokumentasjon', 'Kontrolljournal/driftsjournal er ført og tilgjengelig', 'ok', null, null, null],
  ['Dokumentasjon', 'Orienteringsplaner/branntegninger ved sentral er oppdaterte', 'avvik', null, 'Plan for 2. etg mangler', null],
  ['Detektorer', 'Utvalg av detektorer funksjonstestet (røyk/varme/multi)', 'avvik', 24, 'Detektor 1.034 i trapp A reagerte ikke', null],
  ['Detektorer', 'Detektorer er ikke tildekket, skadet eller feilplassert', 'ok', null, null, null],
  ['Manuelle meldere', 'Manuelle brannmeldere funksjonstestet og godt synlige', 'ok', null, null, null],
  ['Alarmorganer', 'Alarmorganer (sirener/blitz) gir tilstrekkelig lydnivå', 'avvik', 58.5, 'For lavt i kjeller (Ω-test: isolasjon 0,8 MΩ, ΔT 4 °C)', 65],
  ['Overføring', 'Overføring til alarmmottak/110-sentral testet og bekreftet', 'ik', null, 'Alarmmottak ikke tilgjengelig under kontrollen', null],
  ['Styringer', 'Styringer ved alarm fungerer (branndører, ventilasjon, heis, adgang)', 'ia', null, 'Ingen styringer på anlegget', null],
  ['Nødstrøm', 'Batteri/nødstrøm: spenning og alder kontrollert', null, null, null, null],
];

const dev = (o: Partial<ReportDeviation>): ReportDeviation => ({
  ...base, id: 'd', installation_id: 'i', inspection_id: 'k', inspection_result_id: null, number: 1, title: '', description: null,
  action_text: null, location: null, kind: 'avvik', severity: 2, cost_estimate: null, fromCheckpoint: null, formRow: null,
  form_id: null, form_row_id: null, work_order_id: null, created_by: null, responsible_profile_id: null, responsible_text: null,
  due_date: null, status: 'apen', closed_at: null, closed_by: null, responsibleName: null, photos: [], actions: [], ...o,
});

const fixture: ReportData = {
  org: { name: 'Testfirma Elektro AS', orgNo: '912 345 678', address: 'Verkstedveien 1, 4630 Kristiansand', phone: '38 00 00 00', email: 'post@testfirma.no', logo: images.logo },
  customer: { name: 'Storgata Borettslag', orgNo: '987 654 321', address: 'Postboks 12\n0101 Oslo', contactName: 'Kari Nordmann', contactPhone: '998 87 766', contactEmail: null },
  building: { name: 'Blokk A', address: 'Storgata 1', postal: '0155 Oslo', gnrBnr: null },
  cover: images.cover,
  installation: { name: 'Brannalarm, AutroSafe', discipline: 'brannalarm', manufacturer: 'Autronica', model: 'AutroSafe 4', serialNo: 'AS-2015-0042', location: 'Kjeller, tekn. rom', installedYear: 2015, description: null },
  inspection: {
    number: 8717, controlNumber: '2611', title: 'Brannalarm', status: 'fullfort', startedAt: '2026-11-10T08:00:00Z', completedAt: '2026-11-10T11:30:00Z', plannedDate: null,
    isSelfCheck: false, purpose: 'Årlig kontroll iht. NS 3960', conclusion: 'Anlegget fungerer, med avvik som må utbedres.', condition: 'God',
    comment: 'Ett avvik som haster (detektor) må utbedres snarest.', regulationLevel: 'NS 3960:2019, TEK17', declaration: null,
    performedBy: { name: 'Øystein Eliassen', certificate: 'NEMKO-sertifikat nr 804.15-6564', phone: '922 63 030', email: 'oystein@testfirma.no' },
    observer: null, intervalMonths: 12, nextPlanned: 'Q4 2027',
  },
  measurements: [
    { ...base, id: 'm1', inspection_id: 'k', inspection_result_id: 'r0', element: 'Sentral', type: 'Spenning', unit: 'V', result: '230', min_result: '207', max_result: '253', sort_order: 10 },
    { ...base, id: 'm2', inspection_id: 'k', inspection_result_id: null, element: 'Kurs 3', type: 'Isolasjon', unit: 'MΩ', result: '> 999', min_result: '0,5', max_result: null, sort_order: 20 },
  ],
  results: items.map(([section, text, result, value, comment, min], i) => ({
    ...base, id: `r${i}`, inspection_id: 'k', checklist_item_id: null, sort_order: i, section, item_text: text, regulation_ref: 'NS 3960',
    measurement_type: value != null ? 'number' : 'none', measurement_unit: i === 3 ? 'stk testet' : 'dB(A)', limit_min: min, limit_max: null,
    result: result as 'ok' | 'avvik' | 'ia' | null, measured_value: value, measured_text: null, comment,
    deviationNumbers: i === 3 ? [12] : i === 6 ? [13] : i === 2 ? [14] : [],
  })),
  deviations: [
    dev({ id: 'd1', number: 12, title: 'Detektor feilet ved funksjonstest', severity: 3, fromCheckpoint: 'Utvalg av detektorer funksjonstestet (røyk/varme/multi)', description: 'Detektor 1.034 i trapp A, 2. etg reagerte ikke på testgass.', action_text: 'Skifte detektor', location: 'Trapp A, 2. etg', cost_estimate: 2500, due_date: '2026-11-24', responsibleName: 'Øystein Eliassen', photos: [{ src: images.red }],
      actions: [{ performedAt: '2026-11-21T09:00:00Z', by: 'Øystein Eliassen', comment: 'Ny detektor bestilt.', newStatus: null, photos: [] }] }),
    dev({ id: 'd2', number: 13, title: 'For lavt lydnivå i kjeller', severity: 2, description: 'Målt 58,5 dB(A), krav ≥ 65 dB(A).', action_text: 'Supplere med sirene i kjellergang', cost_estimate: 6800, responsible_text: 'Driftsleder Kari Nordmann', photos: [{ src: images.blue }] }),
    dev({ id: 'd3', number: 14, title: 'Orienteringsplan ikke oppdatert', severity: null, status: 'utbedret', responsible_text: 'Styret',
      actions: [{ performedAt: '2026-11-12T10:00:00Z', by: 'Øystein Eliassen', comment: 'Ny plan hengt opp ved sentralen.', newStatus: 'utbedret', photos: [{ src: images.green }] }] }),
    dev({ id: 'd5', number: 16, title: 'Nødlysliste: 2 · 2 · Korridor øst', severity: 2, form_id: 'f2', form_row_id: 'n2',
      formRow: { formTitle: 'Nødlysliste', values: [['Nr', '2'], ['Etg', '2'], ['Plassering', 'Korridor øst'], ['Lystype', 'Markeringslys'], ['Batteri', 'NiMH 2019'], ['Kommentar', 'Brenntid 40 min']] } }),
    dev({ id: 'd4', number: 15, kind: 'anbefaling', severity: null, title: 'Vurder oppgradering til adresserbare detektorer i kjeller', description: 'Eldre konvensjonelle detektorer i kjeller bør byttes ved neste oppgradering.' }),
  ],
  previousOpen: [
    dev({ id: 'd0', number: 7, title: 'Manglende merking av sløyfer i sentral', severity: 1, inspection_id: 'gammel', created_at: '2025-11-02T10:00:00Z', due_date: '2026-03-01', description: 'Registrert ved forrige årskontroll.' }),
  ],
  carryover: {
    previousDate: '2025-11-02T10:00:00Z', total: 3, checkedNow: 1, stillNot: 1,
    byResult: {
      r1: { comment: 'Journal ikke tilgjengelig', dates: ['2025-11-02T10:00:00Z'] },
      r7: { comment: 'Alarmmottak stengt', dates: ['2025-11-02T10:00:00Z', '2024-11-05T10:00:00Z'] },
      r9: { comment: null, dates: ['2025-11-02T10:00:00Z'] },
    },
  },
  recentlyClosed: [
    dev({ id: 'd9', number: 5, title: 'Sirene i trapp B defekt', severity: 2, status: 'lukket', closed_at: '2026-06-02T10:00:00Z', inspection_id: 'gammel',
      actions: [{ performedAt: '2026-06-02T10:00:00Z', by: 'Øystein Eliassen', comment: 'Sirene byttet og testet.', newStatus: 'lukket', photos: [] }] }),
  ],
  forms: [
    { title: 'Brannalarmsentral', kind: 'fields', rowDeviations: {}, rowPhotos: {},
      definition: { fields: [{ key: 'fabrikat', label: 'Fabrikat', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }, { key: 'tom', label: 'Tomt felt', type: 'text' },
        { key: 'grunnlag', label: 'Anlegget kontrolleres iht.', type: 'heading' }, { key: 'brannkonsept', label: 'Brannkonsept', type: 'text' },
        { key: 'brannkonsept_laget_av', label: 'Laget av', type: 'text' }, { key: 'brannkonsept_dato', label: 'Dato brannkonsept er laget', type: 'date' },
        { key: 'brannkonsept_gjelder', label: 'Gjelder for', type: 'text' }, { key: 'forskrift_norm', label: 'Forskrift/standard', type: 'text' },
        { key: 'kategori', label: 'Brannalarmkategori', type: 'text' }, { key: 'risikoklasse', label: 'Byggets risikoklasse', type: 'select' },
        { key: 'tomdel', label: 'Tom del', type: 'heading' }, { key: 'x', label: 'X', type: 'text' }] },
      data: { values: { fabrikat: 'Autronica', plassering: 'Ved hovedinngang', tom: '', brannkonsept: 'Brannkonsept Blokk A rev. C', brannkonsept_laget_av: 'Rådgiver AS',
        brannkonsept_dato: '03.2019', brannkonsept_gjelder: 'Hele bygget', forskrift_norm: 'NS 3960:2019', kategori: 'Kategori 2', risikoklasse: 'Risikoklasse 5' } } },
    { title: 'Nødlysliste', kind: 'table', rowDeviations: { n2: 16 }, rowPhotos: { n2: [{ src: images.red, caption: 'IR' }, { src: images.blue, caption: 'Foto' }] },
      definition: { columns: ['Nr', 'Etg', 'Plassering', 'Lystype', 'Armatur', 'Spenning', 'Fordeling', 'Kurs', 'Batteri', 'Kommentar'].map((l) => ({ key: l.toLowerCase(), label: l, type: 'text' as const })) },
      data: { rows: [
        { id: 'n1', values: { nr: '1', etg: '1', plassering: 'Trapp A ved utgang', lystype: 'Ledelys', armatur: 'LED-X', spenning: '230V', fordeling: 'U1', kurs: '12', batteri: 'NiMH 2024', kommentar: '' }, status: 'ok' },
        { id: 'n2', values: { nr: '2', etg: '2', plassering: 'Korridor øst', lystype: 'Markeringslys', armatur: 'LED-Y', spenning: '230V', fordeling: 'U1', kurs: '12', batteri: 'NiMH 2019', kommentar: 'Brenntid 40 min' }, status: 'avvik' },
      ] } },
    { title: 'Brannøvelse', kind: 'checklist', rowDeviations: {}, rowPhotos: {},
      definition: { items: [{ key: 'a', text: 'Er det gjennomført brannøvelse de siste 12 månedene?' }, { key: 'b', text: 'Er rømningsveier frie?' }, { key: 'tid', text: 'Evakueringstid', type: 'text' as const }] },
      data: { answers: { tid: { answer: null, comment: 'Ca. 1:30 min' }, a: { answer: 'nei', comment: 'Planlagt i januar' }, b: { answer: 'ja', comment: '' } } } },
  ],
  documents: [{ src: images.green }],
  generatedAt: '2026-11-29T12:00:00Z',
};

describe('kontrollrapport (PDF)', () => {
  it('lager en gyldig PDF med alle deler', async () => {
    const buf = await renderToBuffer(<ReportDocument data={fixture} />);
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    expect(buf.length).toBeGreaterThan(20_000);
    if (process.env.REPORT_OUT) writeFileSync(process.env.REPORT_OUT, buf);
  }, 30_000);

  it('demo: utkast med blandede svar, nytt og overført avvik', async () => {
    const buf = await renderToBuffer(<ReportDocument data={{ ...fixture, inspection: { ...fixture.inspection, status: 'utkast', completedAt: null } }} />);
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.REPORT_OUT) writeFileSync(process.env.REPORT_OUT.replace('.pdf', '-demo-utkast.pdf'), buf);
  }, 30_000);

  it('utkast uten logo, avvik eller bilder', async () => {
    const buf = await renderToBuffer(
      <ReportDocument data={{ ...fixture, org: { ...fixture.org, logo: null }, cover: null, inspection: { ...fixture.inspection, status: 'utkast', completedAt: null, purpose: null, conclusion: null, condition: null, comment: null },
        deviations: [], previousOpen: [], forms: [], documents: [], results: fixture.results.map((r) => ({ ...r, deviationNumbers: [] })) }} />,
    );
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.REPORT_OUT) writeFileSync(process.env.REPORT_OUT.replace('.pdf', '-utkast.pdf'), buf);
  }, 30_000);

  /** Teksten i PDF-en, side for side. */
  async function pagesOf(data: ReportData): Promise<string[][]> {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await getDocument({ data: new Uint8Array(await renderToBuffer(<ReportDocument data={data} />)), verbosity: 0 }).promise;
    const pages: string[][] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const { items: t } = await (await pdf.getPage(p)).getTextContent();
      pages.push(t.map((x) => ('str' in x ? x.str.trim() : '')).filter(Boolean));
    }
    return pages;
  }

  it('hvert vedlegg begynner øverst på en ny side', async () => {
    const pages = await pagesOf(fixture);
    for (const f of fixture.forms) {
      const page = pages.filter((t) => t.includes(f.title)).pop(); // vedleggene ligger sist, avviksloggen kan nevne samme navn
      expect(page, f.title).toBeDefined();
      // Bare topptekst og bunntekst kan komme før vedleggets navn
      const before = page!.slice(0, page!.indexOf(f.title)).join(' ');
      expect(before).not.toMatch(/Registrert|Kontrollpunkt|Spørsmål/);
      for (const other of fixture.forms) if (other !== f) expect(page).not.toContain(other.title);
    }
  }, 60_000);

  it('«Overført»-overskriften står sammen med det første avviket, uansett hvor på siden den havner', async () => {
    const small = { ...fixture, results: [], measurements: [], forms: [], documents: [], recentlyClosed: [], cover: null };
    for (let n = 6; n <= 10; n++) {
      const list = Array.from({ length: n }, (_, i) => dev({ id: `s${i}`, number: 20 + i, title: 'Kort avvik', action_text: i % 2 ? 'Rettes.' : null }));
      const carried = (await pagesOf({ ...small, deviations: list })).find((t) => t.some((x) => x.startsWith('Overført fra tidligere kontroller (')))!;
      expect(carried.join(' '), `${n} avvik foran`).toContain('Manglende merking av sløyfer i sentral');
    }
  }, 60_000);

  it('«Fortsatt åpent» ved en ny kontroll står på egen linje, ikke som en utbedring', async () => {
    const seen = { performedAt: '2026-11-20T10:00:00Z', by: 'Kari', comment: 'Fortsatt åpent ved kontroll 2026-11-7', newStatus: 'apen', photos: [] };
    const text = (await pagesOf({ ...fixture, results: [], measurements: [], forms: [], documents: [], recentlyClosed: [], deviations: [], cover: null, previousOpen: [dev({ id: 's', status: 'apen', actions: [seen] })] })).flat().join('').replace(/\s+/g, '');
    expect(text).toContain('Kontrollertigjen');
    expect(text).toContain('(Kari):fortsattåpent');
    expect(text).not.toContain('Sisteutbedring');
  }, 60_000);

  it('avvikskort: hver opplysning én gang, ingen «Ikke satt», og svært lang tekst kommer med i sin helhet', async () => {
    const long = Array.from({ length: 160 }, (_, i) => `Linje ${i + 1} beskriver funnet nærmere.`).join('\n');
    const text = (await pagesOf({ ...fixture, results: [], measurements: [], forms: [], documents: [], recentlyClosed: [], previousOpen: [], cover: null, deviations: [
      dev({ id: 'a', number: 99, title: 'Signaldioden viser batterifeil', location: '1.etg · Gang', action_text: 'Batteriskift.', description: 'Nødlysliste nr 150A – 1.etg · Gang\nArmatur: LED-X',
        formRow: { formTitle: 'Nødlysliste', values: [['Nr', '150A'], ['Etg', '1.etg'], ['Plassering', 'Gang'], ['Armatur', 'LED-X']] }, photos: [{ src: images.red }] }),
      dev({ id: 'b', number: 100, title: 'Lang beskrivelse', description: long, photos: [{ src: images.blue }] }),
    ] })).flat();
    // Uten mellomrom: PDF-en deler noen ord i flere biter
    const card = text.join('').replace(/\s+/g, '').split('Avviksloggogtiltaksplan').pop()!;
    for (const t of ['Gang', '150A', 'LED-X', 'Batteriskift.']) expect(card.split(t).length - 1, t).toBe(1);
    expect(text.join(' ')).not.toContain('Ikke satt');
    expect(card.match(/Linje\d+beskriverfunnet/g)).toHaveLength(160);
  }, 60_000);
});
