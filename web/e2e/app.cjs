// Ende-til-ende-test av appen (PWA, #/m) mot falsk Supabase med ekte synk-semantikk:
// innlogging, synk, svar på sjekkpunkter, nytt avvik med bilde, måling, arbeid uten nett,
// automatisk sending når nettet er tilbake, fullføring og start av planlagt kontroll.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const DIST = process.env.E2E_DIST || path.join(ROOT, 'web', 'dist-e2e');
const OUT = process.env.E2E_OUT || '';
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const PORT = 5181;

const ORG = '00000000-0000-4000-8000-000000000001';
const ME = '11111111-1111-4111-8111-111111111111';
let clock = Date.parse('2026-11-20T10:00:00Z');
const ts = () => new Date(clock += 1000).toISOString().replace('Z', '123+00:00');
const c = (o) => ({ org_id: ORG, created_at: '2026-11-01T10:00:00Z', updated_at: ts(), client_updated_at: '2026-11-01T10:00:00Z', updated_by: ME, deleted_at: null, ...o });
const T = {
  organizations: [{ id: ORG, name: 'Avitell AS', created_at: null, updated_at: ts(), client_updated_at: '2026-11-01T10:00:00Z', deleted_at: null }],
  profiles: [c({ id: ME, org_id: ORG, full_name: 'Kari Tekniker', email: 'tek@firma.no', role: 'tekniker', active: true })],
  customers: [c({ id: 'c1', name: 'Testkunde Handel AS', contact_name: 'Kari', contact_phone: '99887766' }), c({ id: 'c2', name: 'Testkunde Eiendom AS' })],
  buildings: [c({ id: 'b1', customer_id: 'c1', name: 'Butikksenteret', address: 'Testveien 1', city: 'Testby' }), c({ id: 'b2', customer_id: 'c2', name: 'Lagerbygget' })],
  installations: [c({ id: 'i1', building_id: 'b1', discipline: 'nodlys', name: 'Nødlys sentralt' }), c({ id: 'i2', building_id: 'b2', discipline: 'brannalarm', name: 'Brannalarm' }), c({ id: 'i3', building_id: 'b1', discipline: 'brannalarm', name: 'Brannalarm senter' })],
  checklist_templates: [c({ id: 't1', discipline: 'brannalarm', name: 'Brannalarm', is_active: true, version: 1 })],
  checklist_items: [c({ id: 'ci8', template_id: 't1', sort_order: 1, text: 'Er signaldioden for batterifeil OK?', default_deviation_title: 'Signaldioden viser batterifeil', default_deviation_action: 'Bytt batteri', default_severity: 2, measurement_type: 'none' })],
  form_templates: [c({ id: 'ft1', name: 'Utstyr', kind: 'table', disciplines: ['brannalarm'], auto_add: false, sort_order: 10, is_active: true, definition: { columns: [{ key: 'type', label: 'Type', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }] } })],
  schedule_tasks: [],
  inspections: [
    c({ id: 'k1', installation_id: 'i2', template_id: 't1', title: 'Brannalarm', performed_by: ME, status: 'utkast', started_at: '2026-11-10T08:00:00Z', number: 12, planned_year: 2026, planned_month: 11 }),
    c({ id: 'k2', installation_id: 'i1', title: 'Nødlys', responsible_id: ME, status: 'planlagt', number: 13, planned_year: 2026, planned_month: 8, comment: 'Ta med stige' }),
    c({ id: 'k0', installation_id: 'i2', title: 'Brannalarm', performed_by: ME, status: 'fullfort', started_at: '2026-03-12T08:00:00Z', completed_at: '2026-03-12T12:00:00Z', number: 9 }),
    c({ id: 'k00', installation_id: 'i2', title: 'Brannalarm', performed_by: ME, status: 'fullfort', started_at: '2025-03-14T08:00:00Z', completed_at: '2025-03-14T12:00:00Z', number: 5 }),
    c({ id: 'k3', installation_id: 'i1', title: 'Andres kontroll', performed_by: 'x', status: 'utkast', number: 14 }),
    c({ id: 'k4', installation_id: 'i3', title: 'Brannalarm', performed_by: ME, status: 'utkast', started_at: '2026-11-11T08:00:00Z', number: 15 }),
    // Planlagte som skal starte av seg selv
    c({ id: 'k8', installation_id: 'i2', title: 'Planlagt med liste', responsible_id: ME, status: 'planlagt', number: 18, planned_year: 2027, planned_month: 1 }),
    c({ id: 'k9', installation_id: 'i2', title: 'Planlagt med punkt', responsible_id: ME, status: 'planlagt', number: 19, planned_year: 2027, planned_month: 1 }),
    c({ id: 'k10', installation_id: 'i2', title: 'Planlagt med avvik', responsible_id: ME, status: 'planlagt', number: 20, planned_year: 2027, planned_month: 1 }),
  ],
  inspection_results_extra: [],
  inspection_results: [
    ['BR5 Brannvarsling', 'Er brannalarmsentralen tilkoblet egen merket kurs?'], ['BR5 Brannvarsling', 'Gjennomføres det egenkontroll av brannalarmanlegget, iht. NS 3960?'],
    ['BR5 Brannvarsling', 'Er detektorer for brannvarslingsanlegget riktig plassert?'], [null, 'Er orienteringsplanen på plass?'],
    [null, 'Er branndetektorene fri for skade?'], [null, 'Er nettspenning på brannalarmsentral normal?'],
  ].map(([section, text], i) => c({ id: `r${i}`, inspection_id: 'k1', sort_order: i, section, item_text: text, measurement_type: 'none', result: i === 4 ? 'avvik' : null })),
  inspection_measurements: [], inspection_forms: [c({ id: 'fk', inspection_id: 'k2', template_id: null, title: 'Elektrokjele', kind: 'fields', sort_order: 8, include_in_report: true, data: { values: { fabrikat: 'Testkjel', total_effekt: '30', antall_elementer: '6', element_effekt: '5', element_spenning: '230', element_kobling: 'Trekant', nettsystem: '230 V IT', vern_type: 'Effektbryter', vern_strom: '2 x 63' } },
    definition: { fields: JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../supabase/migrations/20270111000053_elektrokjele.sql'), 'utf8').match(/'fields', '(\[[\s\S]*?\n\s*\])'::jsonb/)[1]) } }),
    c({ id: 'fo', inspection_id: 'k2', template_id: null, title: 'Brannøvelse', kind: 'checklist', sort_order: 9, include_in_report: true, data: { answers: {} },
    definition: { items: JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../supabase/migrations/20270110000052_brannovelse.sql'), 'utf8').match(/select '(\[[\s\S]*?\])'::jsonb/)[1]) } }),
    c({ id: 'fz', inspection_id: 'k1', template_id: null, title: 'Detektorliste', kind: 'detectors', sort_order: 1, include_in_report: false,
    definition: { fields: [{ key: 'adresse', label: 'Adresse', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'sone', label: 'Sone', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }] },
    data: { rows: [['10', 'Ansattkontor'], ['2', 'Korridor ved nybygg'], ['1', 'Gang ved toalett'], ['11', 'Pauserom'], ['3', 'Vaskerom/bøttekott']].map(([sone, plassering]) => ({ id: 'z' + sone, values: { adresse: '1', type: 'Røyk', sone, plassering }, tested: false, last_tested: null })) } }),
    c({ id: 'fn', inspection_id: 'k1', template_id: null, title: 'Nødlysliste', kind: 'table', sort_order: 2, include_in_report: true,
      definition: { columns: [{ key: 'nr', label: 'Nr', type: 'text' }, { key: 'etasje', label: 'Etg', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }, { key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }] },
      data: { rows: [{ id: 'n1', values: { nr: '1', etasje: '1', plassering: 'Vognrom' }, status: null }] } })], luminaires: [c({ id: 'lu1', produsent: 'Testlys', merke: '', modell: 'Modell A', variant: '', artnr: 'T-1', lystype: ['Ledelys'], batteri: { tekst: 'Testbatteri 6 V' }, active: true })], work_orders: [c({ id: 'o1', number: 7, title: 'Utbedring Lagerbygget', assignee_id: ME, status: 'apen', building_id: 'b2', due_date: '2026-12-15' })],
  deviations: [c({ id: 'd1', installation_id: 'i2', inspection_id: 'k1', inspection_result_id: 'r4', number: 21, title: 'Detektor skadet', kind: 'avvik', severity: 3, status: 'apen', work_order_id: 'o1' })],
  deviation_actions: [], asset_items: [],
  tenants: [c({ id: 'tn1', building_id: 'b2', name: 'Kiosken', area: '1. etg', active: true, previous_names: [], sort_order: 0 })],
  attachments: [c({ id: 'a1', building_id: 'b2', kind: 'forside', storage_path: `${ORG}/buildings/b2/a1.jpg`, mime_type: 'image/jpeg' })],
};
T.inspection_forms.push(c({ id: 'f8', inspection_id: 'k8', template_id: null, title: 'Nødlysliste', kind: 'table', sort_order: 1, include_in_report: true,
  definition: { columns: [{ key: 'nr', label: 'Nr', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }, { key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }, { key: 'kommentar', label: 'Kommentar', type: 'text' }] },
  data: { rows: [{ id: 'm1', values: { nr: '1', plassering: 'Bod' }, status: null }] } }));
// Bygg med avvik fra forrige kontroll
T.buildings.push(c({ id: 'b3', customer_id: 'c2', name: 'Testskolen' }));
T.installations.push(c({ id: 'i4', building_id: 'b3', discipline: 'brannalarm', name: 'Brannalarmanlegg' }));
T.inspections.push(c({ id: 'k19', installation_id: 'i4', title: 'Årskontroll', performed_by: ME, status: 'fullfort', started_at: '2025-11-12T08:00:00Z', completed_at: '2025-11-12T12:00:00Z', number: 30 }),
  c({ id: 'k20', installation_id: 'i4', title: 'Årskontroll brannalarm', performed_by: ME, status: 'utkast', started_at: '2026-11-11T08:00:00Z', number: 31, planned_year: 2026, planned_month: 11 }));
T.deviations.push(...[
  ['d20', 101, 'Detektor er dekket til med plast', 'Lager 1. etasje', 'Fjern tildekkingen og funksjonstest detektoren.', 2],
  ['d21', 102, 'Batteriene i brannsentralen er for gamle', 'Teknisk rom', 'Bytt batteriene og merk dem med dato.', 3],
  ['d22', 103, 'Orienteringsplanen mangler ved sentralen', 'Hovedinngang', 'Heng opp oppdatert orienteringsplan.', 1],
].map(([id, number, title, location, action_text, severity]) => c({ id, installation_id: 'i4', inspection_id: 'k19', number, title, location, action_text, severity, kind: 'avvik', status: 'apen', closed_at: null, created_at: '2025-11-12T09:00:00Z' })));
T.attachments.push(c({ id: 'a20', deviation_id: 'd21', kind: 'foto', storage_path: `${ORG}/deviations/d21/a20.jpg`, mime_type: 'image/jpeg' }));
T.inspection_results.push(...[['Brannsentral', 'Er sentralen fri for feil?', 'ok'], ['Brannsentral', 'Er batteriene merket med dato?', null],
  ['Talevarsling', 'Er talemeldingen tydelig i alle soner?', null], ['Talevarsling', 'Virker overvåkingen av høyttalerkursene?', null], ['Talevarsling', 'Er reservestrømmen til talevarslingen i orden?', 'ok'], ['Talevarsling', 'Er mikrofonen merket med bruksanvisning?', null], ['Aspirasjon', 'Er filteret i aspirasjonsdetektoren rent?', null], ['Aspirasjon', 'Er luftstrømmen innenfor grensene?', null],
].map(([section, item_text, result], n) => c({ id: 'g' + n, inspection_id: 'k20', sort_order: n, section, item_text, measurement_type: 'none', result })));
if (process.env.E2E_FORSLAG) {
  const P = [
    ['Detektorer', 'Er detektorene hele, rene og uten tildekking?', [
      ['Tildekket', 'Detektor er tildekket', 'Fjern tildekkingen og funksjonstest detektoren.', 2], ['Skitten', 'Detektor er tilsmusset', 'Rens eller bytt detektoren.', 1],
      ['Skadet', 'Detektor er skadet', 'Bytt detektoren.', 2], ['Løs', 'Detektor sitter løst i sokkelen', 'Fest detektoren og funksjonstest den.', 2],
      ['Mangler', 'Detektor mangler i sokkelen', 'Monter detektor og funksjonstest den.', 3], ['Feil plassert', 'Detektor er plassert feil', 'Flytt detektoren etter prosjektering.', 2]]],
    ['Brannsentral', 'Er sentralen fri for feil?', [['Sløyfefeil', 'Sentralen viser feil på sløyfe', 'Feilsøk sløyfen og rett feilen.', 3]]],
  ];
  P.forEach(([, text, o], n) => T.checklist_items.push(c({ id: 'cf' + n, template_id: 't1', sort_order: 50 + n, text, default_deviation_title: o[0][1], default_deviation_action: o[0][2], default_severity: o[0][3], measurement_type: 'none',
    deviation_options: o.map(([label, title, action, severity]) => ({ label, title, action, severity })) })));
  T.inspection_results.find((r) => r.id === 'g1').checklist_item_id = 'cf0'; Object.assign(T.inspection_results.find((r) => r.id === 'g1'), { section: 'Detektorer', item_text: P[0][1] });
}
for (const [id, k] of [['fb', 'k4'], ['fl', 'k2']]) T.inspection_forms.push(c({ id, inspection_id: k, template_id: null, title: 'Liste ' + k, kind: 'table', sort_order: 1, include_in_report: true,
  definition: { columns: [{ key: 'nr', label: 'Nr', type: 'text' }] }, data: { rows: [] } }));
T.inspection_results.push(
  c({ id: 'p8', inspection_id: 'k8', checklist_item_id: 'ci8', sort_order: 1, item_text: 'Er signaldioden for batterifeil OK?', measurement_type: 'none', result: null }),
  c({ id: 'p9', inspection_id: 'k9', sort_order: 1, item_text: 'Virker sentralen?', measurement_type: 'none', result: null }),
  c({ id: 'p1', inspection_id: 'k0', sort_order: 3, item_text: 'Er orienteringsplanen på plass?', measurement_type: 'none', result: 'ik', comment: 'Rom U-214 (tele) låst, vaktmester hadde ikke nøkkel.' }),
  c({ id: 'p2', inspection_id: 'k0', sort_order: 4, item_text: 'Er branndetektorene fri for skade?', measurement_type: 'none', result: 'ia' }),
  c({ id: 'p3', inspection_id: 'k0', sort_order: 5, item_text: 'Er nettspenning på brannalarmsentral normal?', measurement_type: 'none', result: 'ik', comment: 'Sentral låst' }),
  c({ id: 'p4', inspection_id: 'k00', sort_order: 3, item_text: 'Er orienteringsplanen på plass?', measurement_type: 'none', result: 'ik', comment: 'Låst' }),
);
const BANKJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/sjekklister/sjekkpunktbank_v2.json'), 'utf8')).items;
T.checkpoint_bank = BANKJ.map((it, i) => c({ id: 'bk-' + it.code, code: it.code, fag: it.fag, area: it.modul, sort_order: (i + 1) * 10, text: it.text,
  applies_when: it.gjelder, guidance: it.guidance, criterion: it.kriterium, regulation_ref: it.ref, default_deviation_title: it.dev,
  default_deviation_action: it.action, default_severity: it.sev, measurement_type: it.mt, measurement_unit: it.unit, limit_min: it.min, limit_max: it.max,
  keywords: it.keywords, origin: it.origin, source: it.kilde, status: it.status === 'Må verifiseres' ? 'verifiseres' : 'kandidat', proposed_by: null, proposal_note: null, version: 1 }));
const IMG = fs.readFileSync(path.join(ROOT, 'web/public/pwa-512.png'));
const log = { upserts: [], uploads: [], headers: new Set() };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIST, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' }[ext] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: Number(process.env.E2E_SCALE || 1), serviceWorkers: 'allow' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push('console: ' + m.text()); });
  // Bruker nr. 2 på samme telefon logger inn som ny@firma.no
  const who = (req) => (/ny@firma/.test(req.postData() || '') ? 'u2' : ME);
  await context.route('https://mock.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/v1/token')) {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: who(req), email: 'tek@firma.no', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } }) });
    }
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: ME, email: 'tek@firma.no' }) });
    if (url.pathname.startsWith('/storage/v1/object/attachments/') && req.method() === 'POST') { log.uploads.push(url.pathname); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"x"}' }); }
    if (url.pathname.startsWith('/storage/v1/object/')) return route.fulfill({ status: 200, contentType: 'image/png', body: IMG });
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.split('/')[3];
      const h = req.headers()['x-ik-client']; if (h) log.headers.add(h);
      if (table === 'rpc') {
        const fn = url.pathname.split('/')[4];
        const p = JSON.parse(req.postData() || '{}');
        log.rpc = (log.rpc || 0) + 1;
        if (fn === 'ik_mobile_scope') {
          const idsOf = (t) => (T[t] || []).map((r) => r.id);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ inspections: idsOf('inspections'), reference: [], deviations: idsOf('deviations'), orders: idsOf('work_orders'), buildings: idsOf('buildings') }) });
        }
        if (fn === 'ik_mobile_pull') {
          let rows = [...(T[p.p_table] || [])].sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)) || String(a.id).localeCompare(String(b.id)));
          if (p.p_after_ts) rows = rows.filter((r) => String(r.updated_at) > p.p_after_ts || (String(r.updated_at) === p.p_after_ts && (!p.p_after_id || String(r.id) > p.p_after_id)));
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows.slice(0, p.p_limit || 500)) });
        }
      }
      if (req.method() === 'POST') {
        const rows = JSON.parse(req.postData() || '[]');
        const out = (Array.isArray(rows) ? rows : [rows]).map((r) => {
          const saved = { ...r, updated_at: ts() };
          T[table] = [...(T[table] || []).filter((x) => x.id !== r.id), saved];
          return saved;
        });
        log.upserts.push(`${table}:${out.length}`);
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(out) });
      }
      let rows = T[table] || [];
      const gte = url.searchParams.get('updated_at');
      if (gte && gte.startsWith('gte.')) { const t = gte.slice(4); rows = rows.filter((r) => Date.parse(r.updated_at.replace('123+00:00', 'Z')) >= Date.parse(t.replace(/(\.\d{3})\d*Z$/, '$1Z'))); }
      const idIn = url.searchParams.get('id');
      if (idIn && idIn.startsWith('in.')) { const ids = idIn.slice(4, -1).split(','); rows = rows.filter((r) => ids.includes(r.id)); }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  const shot = (n) => OUT ? page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }) : null;
  const wait = (ms = 700) => page.waitForTimeout(ms);
  const step = (s) => console.log('·', s);

  step('innlogging');
  await page.goto('http://localhost:' + PORT + '/#/m'); await wait(1500);
  await shot('01-login');
  await page.getByLabel('E-post').fill('tek@firma.no');
  await page.getByLabel('Passord').fill('hemmelig');
  await page.getByRole('button', { name: 'Logg inn' }).click(); await wait(1500);
  await shot('02-tom');
  step('første synk');
  await page.getByRole('button', { name: 'Synkroniser' }).first().click(); await wait(800); if (await page.getByRole('dialog').count()) { await page.getByRole('dialog').getByRole('button', { name: 'Synkroniser' }).click(); } await wait(3500);
  await shot('03-kontroller');
  const homeText = await page.textContent('body');
  if (!homeText.includes('Brannalarm') || !homeText.includes('Nødlys')) throw new Error('Kontrollene mine vises ikke');
  if (homeText.includes('Andres kontroll')) throw new Error('Viser andres kontroll');


  const go = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await wait(1200); };
  const btn = (n) => page.getByRole('button', { name: n });
  const dlg = () => page.getByRole('dialog').last();
  const click = async (loc, what) => { try { await loc.click({ timeout: 5000 }); await wait(700); } catch { throw new Error('fant ikke ' + what); } };
  const menu = async (item) => { await click(btn('Meny').last(), 'Meny'); await click(page.getByText(item, { exact: true }).last(), 'menyvalg ' + item); };
  const sent = () => { const u = log.upserts.splice(0); const f = log.uploads.splice(0); return { tables: u.join(','), files: f.length }; };
  const failures = [];
  const check = async (name, fn) => {
    if (process.env.E2E_ONLY && !new RegExp(process.env.E2E_ONLY).test(name)) return;
    errors.length = 0;
    try { await fn(); if (errors.length) throw new Error('JS-feil: ' + errors.join(' | ').slice(0, 300)); console.log('✓', name); }
    catch (e) { console.log('✗', name, e.message.split('\n')[0]); failures.push(name + ': ' + e.message.split('\n')[0]); }
    await shot(name);
  };
  const result = (id) => T.inspection_results.find((r) => r.id === id);
  sent();

  await check('svar_ok', async () => { await go('/m/punkt/r0'); await click(btn(/^OK$/).first(), 'OK'); });
  await check('husker_ubesvart', async () => {
    const besvart = () => page.getByText('Er brannalarmsentralen tilkoblet egen merket kurs?').count();
    const apen = page.getByText('Er orienteringsplanen på plass?');
    await go('/m/kontroll/k1'); if (!(await besvart())) throw new Error('besvart punkt skal vises under «Alle»');
    await click(page.getByText(/^Ubesvart \(/), 'Ubesvart');
    if (await besvart()) throw new Error('besvart punkt vises under «Ubesvart»');
    await click(apen, 'punktet'); await page.goBack(); await wait(1000);
    if (await besvart() || !(await apen.count())) throw new Error('valget ble glemt etter et punkt');
    await page.reload(); await wait(1500);
    if (await besvart() || !(await apen.count())) throw new Error('valget ble glemt da appen ble åpnet på nytt');
    await shot('ubesvart_husket');
    await click(page.getByText(/^Alle \(/), 'Alle'); await page.reload(); await wait(1500);
    if (!(await besvart())) throw new Error('«Alle» ble ikke husket');
  });
  await check('svar_ikke_kontrollert', async () => {
    await go('/m/punkt/r1'); await click(btn(/Ikke kontrollert/).first(), 'Ikke kontrollert');
    await dlg().locator('textarea, input[type=text]').first().fill('Rom låst');
    await click(dlg().getByRole('button', { name: /Lagre|OK|Ferdig/ }).last(), 'lagre grunn');
  });
  await check('svar_avvik', async () => {
    await go('/m/punkt/r2');
    // Kameraet åpnes av seg selv når avviket registreres; bildet kan markeres før avviket er lagret
    const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
    await click(btn(/^Avvik$/).first(), 'Avvik');
    await (await chooser).setFiles({ name: 'bilde.png', mimeType: 'image/png', buffer: IMG });
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 }); await wait(500);
    const b = await page.getByLabel('Bilde som markeres').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.4); await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.55, { steps: 6 }); await page.mouse.up();
    await click(page.getByRole('button', { name: 'Ferdig' }), 'Ferdig');
    await page.getByRole('button', { name: 'Endre markering' }).waitFor({ timeout: 5000 });
    await shot('hurtigavvik_markert');
    await click(dlg().getByRole('button', { name: /Lagre/ }).last(), 'lagre avvik');
  });
  await check('svar_ikke_aktuelt', async () => { await go('/m/punkt/r3'); await click(btn(/Ikke aktuelt/).first(), 'Ikke aktuelt'); });
  await check('sjekkpunkter_sendes_automatisk', async () => {
    await wait(5000); sent();
    const got = ['r0', 'r1', 'r2', 'r3'].map((id) => result(id).result).join(',');
    if (got !== 'ok,ik,avvik,ia') throw new Error('serveren har ' + got);
    if (result('r1').comment !== 'Rom låst') throw new Error('grunn for «ikke kontrollert» mangler');
    const dv = T.deviations.find((d) => d.inspection_result_id === 'r2');
    const ph = dv && T.attachments.find((a) => a.deviation_id === dv.id);
    if (!ph || !ph.original_path || ph.annotations?.shapes?.length !== 1) throw new Error('markert bilde fra hurtigavviket mangler: ' + JSON.stringify(ph ?? null).slice(0, 200));
  });
  await check('nytt_avvik_med_bilde', async () => {
    await go('/m/kontroll/k1'); await menu('Nytt avvik');
    await page.getByLabel(/^Avvik/).first().fill('Manglende skilt\nSkilt over nødutgang mangler');
    await page.getByLabel('Lokasjon').first().fill('Trapp B');
    await page.locator('input[type=file][accept*="image"]').first().setInputFiles({ name: 'bilde.png', mimeType: 'image/png', buffer: IMG });
    // Markering åpnes rett etter bildet: hopp over her
    await click(page.getByRole('button', { name: 'Hopp over' }), 'Hopp over');
    await wait(1200); await click(btn(/^Lagre/).last(), 'Lagre');
    await wait(5000); const s = sent();
    if (!T.deviations.some((d) => d.title.startsWith('Manglende skilt') && d.location === 'Trapp B')) throw new Error('avviket kom ikke fram: ' + s.tables);
    if (s.files < 1) throw new Error('bildet ble ikke lastet opp');
  });
  await check('utkast_nytt_avvik', async () => {
    // Appen lukkes før avviket er lagret: tekst, bilde og markering skal ligge der når den åpnes igjen
    const n = T.deviations.length;
    await go('/m/punkt/r3');
    const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
    await click(btn(/^Avvik$/).first(), 'Avvik');
    await (await chooser).setFiles({ name: 'bilde.png', mimeType: 'image/png', buffer: IMG });
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 }); await wait(500);
    const b = await page.getByLabel('Bilde som markeres').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.4); await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.55, { steps: 6 }); await page.mouse.up();
    await click(page.getByRole('button', { name: 'Ferdig' }), 'Ferdig');
    await dlg().getByLabel(/^Sted/).fill('Teknisk rom 2');
    await wait(300); await page.reload(); await wait(2000);
    await page.getByText('Avvik påbegynt, ikke lagret').waitFor({ timeout: 5000 }); await shot('utkast_sjekkpunkt');
    await go('/m/kontroll/k1'); await page.getByText('Avvik påbegynt, ikke lagret').waitFor({ timeout: 5000 }); await shot('utkast_kontroll');
    await menu('Fullfør kontrollen'); await page.getByText('1 påbegynt avvik er ikke lagret og kommer ikke med.').waitFor({ timeout: 5000 }); await shot('utkast_fullfor');
    await page.keyboard.press('Escape'); await wait(500);
    await click(btn('Fortsett').first(), 'Fortsett');
    await page.getByText('Hentet fram det du ikke rakk å lagre.').waitFor({ timeout: 5000 });
    if (await dlg().getByLabel(/^Sted/).inputValue() !== 'Teknisk rom 2') throw new Error('teksten ble ikke hentet fram');
    await page.getByRole('button', { name: 'Endre markering' }).waitFor({ timeout: 5000 }); await shot('utkast_hentet');
    await click(dlg().getByRole('button', { name: /Lagre/ }).last(), 'lagre avvik'); await wait(5000); sent();
    const mine = T.deviations.filter((d) => d.location === 'Teknisk rom 2');
    if (mine.length !== 1 || T.deviations.length !== n + 1) throw new Error('forventet ett nytt avvik, fikk ' + mine.length);
    const ph = T.attachments.filter((a) => a.deviation_id === mine[0].id);
    if (ph.length !== 1 || ph[0].annotations?.shapes?.length !== 1) throw new Error('bildet med markering mangler');
    await page.reload(); await wait(1500);
    if (await page.getByText('Avvik påbegynt, ikke lagret').count()) throw new Error('utkastet ble ikke slettet etter lagring');
  });
  await check('utkast_forkast', async () => {
    await go('/m/punkt/r5');
    await click(btn(/^Avvik$/).first(), 'Avvik'); await wait(600);
    await dlg().getByLabel(/^Sted/).fill('Feil sted'); await wait(300);
    await page.keyboard.press('Escape'); await wait(700);
    await click(btn('Fortsett').first(), 'Fortsett');
    await click(dlg().getByRole('button', { name: 'Forkast' }), 'Forkast');
    await click(btn('Forkast utkastet'), 'Forkast utkastet');
    await page.keyboard.press('Escape'); await wait(700);
    if (await page.getByText('Avvik påbegynt, ikke lagret').count()) throw new Error('utkastet ble ikke forkastet');
  });
  await check('utkast_avviksside', async () => {
    await go('/m/avvik/d1'); await page.getByLabel('Lokasjon').fill('Plan 3'); await wait(300);
    await page.reload(); await wait(1500);
    await page.getByText('Hentet fram endringer du ikke rakk å lagre.').waitFor({ timeout: 5000 });
    if (await page.getByLabel('Lokasjon').inputValue() !== 'Plan 3') throw new Error('endringen ble ikke hentet fram');
    await shot('utkast_avviksside_hentet');
    await click(btn(/^Lagre/).last(), 'Lagre'); await wait(5000); sent();
    if (T.deviations.find((d) => d.id === 'd1').location !== 'Plan 3') throw new Error('endringen ble ikke lagret');
    if (await page.getByText('Hentet fram endringer du ikke rakk å lagre.').count()) throw new Error('utkastet henger igjen etter lagring');
  });
  await check('utkast_utbedring', async () => {
    const n = T.deviation_actions.length;
    await go('/m/avvik/d1'); await click(btn('Lukk avvik'), 'Lukk avvik');
    await dlg().locator('textarea').first().fill('Byttet detektor');
    await page.locator('input[type=file][capture]').last().setInputFiles({ name: 'etter.png', mimeType: 'image/png', buffer: IMG });
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 }); await wait(500);
    const b = await page.getByLabel('Bilde som markeres').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.4); await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.55, { steps: 6 }); await page.mouse.up();
    await click(page.getByRole('button', { name: 'Ferdig' }), 'Ferdig'); await wait(300);
    await page.reload(); await wait(1500);
    await page.getByText('Utbedring påbegynt, ikke lagret').waitFor({ timeout: 5000 }); await shot('utkast_utbedring_side');
    // «Registrer utbedring» skal ikke lukke avviket selv om utkastet var en lukking
    await click(btn('Registrer utbedring'), 'Registrer utbedring');
    if (await page.getByText('Avviket lukkes når du lagrer.').count()) throw new Error('«Registrer utbedring» ville lukket avviket');
    if (await dlg().locator('textarea').first().inputValue() !== 'Byttet detektor') throw new Error('kommentaren ble ikke hentet fram');
    await click(dlg().getByRole('combobox', { name: 'Ny status' }).or(dlg().getByRole('textbox', { name: 'Ny status' })).first(), 'status');
    await click(page.getByRole('option', { name: 'Utbedret' }), 'Utbedret');
    await click(dlg().getByRole('button', { name: 'Avbryt' }), 'Avbryt');
    await click(btn('Fortsett').first(), 'Fortsett');
    await page.getByText('Avviket lukkes når du lagrer.').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Endre markering' }).waitFor({ timeout: 5000 }); await shot('utkast_utbedring_hentet');
    await click(dlg().getByRole('button', { name: 'Lagre' }), 'Lagre'); await wait(5000); sent();
    const mine = T.deviation_actions.filter((a) => a.comment === 'Byttet detektor');
    if (mine.length !== 1 || T.deviation_actions.length !== n + 1 || mine[0].new_status !== 'utbedret') throw new Error('utbedringen ble feil: ' + JSON.stringify(mine).slice(0, 200));
    const ph = T.attachments.filter((a) => a.deviation_action_id === mine[0].id);
    if (ph.length !== 1 || ph[0].annotations?.shapes?.length !== 1) throw new Error('bildet med markering mangler');
    await page.reload(); await wait(1500);
    if (await page.getByText('Utbedring påbegynt, ikke lagret').count()) throw new Error('utkastet ble ikke slettet etter lagring');
  });
  await check('leietaker_i_appen', async () => {
    await go('/m/avvik/d1');
    await click(page.getByRole('textbox', { name: 'Leietaker' }), 'Leietaker');
    await click(page.getByRole('option', { name: '+ Ny leietaker' }), 'Ny leietaker');
    await dlg().getByLabel('Navn').fill('Bakeriet');
    await click(dlg().getByRole('button', { name: 'Lagre' }), 'Lagre leietaker');
    await wait(500); await click(btn(/^Lagre/).last(), 'Lagre avvik');
    await wait(5000); sent();
    const t = T.tenants.find((x) => x.name === 'Bakeriet');
    if (!t || t.building_id !== 'b2') throw new Error('leietakeren kom ikke fram');
    if (T.deviations.find((d) => d.id === 'd1').tenant_id !== t.id) throw new Error('avviket fikk ikke leietakeren');
  });
  await check('detektorliste_sone', async () => {
    // Hver detektor har egen sone og samme adresse: listen starter sortert på sone, med sonen uthevet
    await go('/m/vedlegg/fz'); await wait(500);
    const order = () => page.locator('input[type=checkbox][aria-label^="Testet"]').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label').slice(7)).join(','));
    if (await order() !== '1,2,3,10,11') throw new Error('feil rekkefølge: ' + await order());
    await shot('detektorliste_sone_start');
    await click(page.getByText('Adresse', { exact: true }).first(), 'Adresse');
    if (await order() !== '1,1,1,1,1') throw new Error('«Adresse» virker ikke: ' + await order());
    await click(page.getByText('Sone', { exact: true }).first(), 'Sone');
    if (await order() !== '1,2,3,10,11') throw new Error('«Sone» virker ikke: ' + await order());
  });
  await check('velg_armatur', async () => {
    // Velgeren må ligge foran fullskjermvisningen av raden (vanlige trykk, ikke force)
    await go('/m/vedlegg/fn'); await wait(500);
    await page.getByText('Vognrom', { exact: true }).click(); await wait(400);
    await page.getByRole('button', { name: 'Velg armatur' }).click(); await wait(400);
    await shot('velg_armatur_liste');
    await page.getByText('Testlys', { exact: true }).click({ timeout: 4000 }); await wait(200);
    await page.getByText('Modell A', { exact: true }).click({ timeout: 4000 }); await wait(400);
    if (await page.getByRole('textbox', { name: 'Armatur', exact: true }).inputValue() !== 'Testlys Modell A (T-1)') throw new Error('armaturen ble ikke fylt inn');
    if (await page.getByRole('textbox', { name: 'Batteri', exact: true }).inputValue() !== 'Testbatteri 6 V') throw new Error('batteriet ble ikke fylt inn');
    await shot('velg_armatur_valgt');
  });
  await check('starter_av_seg_selv', async () => {
    const st = (id) => T.inspections.find((k) => k.id === id).status;
    // Vedlegg: å fylle inn tekst starter ikke kontrollen, å krysse av gjør det
    await go('/m/vedlegg/f8'); await wait(500);
    await page.getByText('Bod', { exact: true }).click(); await wait(300);
    await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Byttes neste år');
    await click(btn('Til listen'), 'Til listen'); await wait(4000);
    if (st('k8') !== 'planlagt') throw new Error('kontrollen startet av å fylle inn tekst');
    await page.getByRole('button', { name: 'OK', exact: true }).first().click(); await wait(900);
    await shot('starter_vedlegg'); await wait(3500);
    if (st('k8') !== 'utkast' || !T.inspections.find((k) => k.id === 'k8').started_at) throw new Error('kontrollen startet ikke av kryss i vedlegget');
    // Avvik fra raden: standard tiltak er fylt inn, og «Lagre» går tilbake til listen (også uten endringer)
    await page.getByRole('button', { name: 'Avvik', exact: true }).first().click(); await wait(400);
    await page.getByRole('button', { name: /Er signaldioden for batterifeil OK/ }).click(); await wait(900);
    if (await page.getByLabel('Foreslått tiltak').inputValue() !== 'Bytt batteri') throw new Error('standard tiltak mangler');
    await shot('avvik_fra_rad_tiltak');
    await page.getByRole('button', { name: 'Lagre', exact: true }).first().click(); await wait(700);
    if (!page.url().endsWith('/m/vedlegg/f8')) throw new Error('«Lagre» gikk ikke tilbake til listen: ' + page.url());
    await shot('avvik_lagret_tilbake');
    // Med endring: lagres, og tilbake til listen
    await page.getByText('Bod', { exact: true }).click(); await wait(300);
    await page.getByRole('button', { name: /Signaldioden viser batterifeil/ }).click(); await wait(600);
    await page.getByLabel('Foreslått tiltak').fill('Bytt batteri og lader'); await wait(200);
    await page.getByRole('button', { name: 'Lagre', exact: true }).first().click(); await wait(4000);
    if (!page.url().endsWith('/m/vedlegg/f8')) throw new Error('«Lagre» med endring gikk ikke tilbake: ' + page.url());
    if (!T.deviations.some((d) => d.inspection_id === 'k8' && d.action_text === 'Bytt batteri og lader')) throw new Error('endringen i avviket ble ikke lagret');
    // Sjekkpunkt: svaret starter kontrollen
    await go('/m/kontroll/k9'); await wait(500); await shot('starter_planlagt');
    await page.getByText('Virker sentralen?', { exact: true }).click(); await wait(400);
    await page.getByRole('button', { name: /^OK/ }).first().click(); await wait(4500);
    if (st('k9') !== 'utkast') throw new Error('kontrollen startet ikke av svar på sjekkpunkt');
    if (T.inspection_results.find((r) => r.id === 'p9').result !== 'ok') throw new Error('svaret ble ikke lagret');
    // Nytt avvik fra menyen: både avviket og starten lagres
    await go('/m/kontroll/k10'); await wait(500); await menu('Ny observasjon'); await wait(4500);
    if (st('k10') !== 'utkast' || !T.deviations.some((d) => d.inspection_id === 'k10')) throw new Error('avvik på planlagt kontroll ble ikke lagret, eller kontrollen startet ikke');
    T.deviations = T.deviations.filter((d) => !['k8', 'k10'].includes(d.inspection_id));
    sent();
    // Ut av veien for de andre stegene
    for (const id of ['k8', 'k9', 'k10']) { const k = T.inspections.find((x) => x.id === id); k.status = 'fullfort'; k.completed_at = ts(); k.updated_at = ts(); }
  });
  await check('ny_maling', async () => {
    await go('/m/kontroll/k1'); await menu('Ny måling');
    await page.getByLabel(/Element/).first().fill('Kurs 3');
    await click(page.getByText('Isolasjonsmotstand', { exact: true }), 'måletype');
    await page.getByLabel(/^Resultat/).fill('0,5');
    await click(btn(/^Lagre/).last(), 'Lagre');
    await wait(5000); sent();
    if (!T.inspection_measurements.length) throw new Error('målingen kom ikke fram');
  });
  await check('varsel_ulagret_maling', async () => {
    const at = () => page.url().split('#')[1];
    const q = page.getByText('Vil du lagre før du går tilbake?');
    const felt = page.getByLabel(/^Resultat/);
    await go('/m'); await go('/m/kontroll/k1');
    // Uten endringer: ingen spørsmål
    await menu('Ny måling'); await wait(400); await page.goBack(); await wait(500);
    if (await q.count() || !at().startsWith('/m/kontroll/k1')) throw new Error('spurte uten endringer: ' + at());
    // Telefonens tilbakeknapp to ganger: verdien står fortsatt
    await menu('Ny måling'); await wait(400); await page.getByLabel(/Element/).first().fill('Varseltest'); await felt.fill('13,63');
    for (let n = 0; n < 2; n++) {
      await page.goBack().catch(() => null); await wait(500);
      if (!(await q.count()) || !at().startsWith('/m/maling') || await felt.inputValue() !== '13,63') throw new Error('tilbakeknappen varslet ikke: ' + at());
      if (n === 0) await shot('varsel_maling');
      await click(btn(/Fortsett å fylle ut/), 'fortsett');
    }
    // Pilen → Forkast
    await click(btn(/^Tilbake$/), 'pilen'); await click(btn(/Forkast/), 'forkast'); await wait(500);
    if (!at().startsWith('/m/kontroll/k1')) throw new Error('forkast gikk feil sted: ' + at());
    // Avbryt → Lagre: målingen kommer fram
    await menu('Ny måling'); await wait(400); await page.getByLabel(/Element/).first().fill('Varseltest lagret'); await felt.fill('13,62');
    await click(btn(/AVBRYT/), 'avbryt'); await click(dlg().getByRole('button', { name: 'Lagre' }), 'lagre'); await wait(5000); sent();
    if (!at().startsWith('/m/kontroll/k1')) throw new Error('lagre gikk feil sted: ' + at());
    const names = T.inspection_measurements.map((m) => m.element);
    if (!names.includes('Varseltest lagret') || names.includes('Varseltest')) throw new Error('feil måling lagret');
    // Tilbake derfra går rett til oversikten
    await page.goBack(); await wait(600); if (at() !== '/m') throw new Error('historikken er feil: ' + at());
    // Detaljer
    await go('/m/kontroll/k1'); await click(btn(/^Detaljer$/).first(), 'detaljer'); await page.getByLabel('Kommentar / oppsummering').fill('Ulagret'); await page.goBack().catch(() => null); await wait(500);
    if (!(await q.count())) throw new Error('Detaljer varslet ikke');
    await click(btn(/Forkast/), 'forkast');
  });
  await check('uten_nett_og_tilbake', async () => {
    await context.setOffline(true); await wait(500);
    await go('/m/punkt/r5'); await click(btn(/^OK$/).first(), 'OK');
    await go('/m'); await wait(4500);
    if (sent().tables) throw new Error('sendte mens telefonen var uten nett');
    if (result('r5').result === 'ok') throw new Error('serveren fikk svaret uten nett');
    await context.setOffline(false); await wait(6000); sent();
    if (result('r5').result !== 'ok') throw new Error('svaret ble ikke sendt da nettet kom tilbake');
  });
  await check('utlopt_innlogging_uten_nett', async () => {
    // Innloggingen gikk ut for en time siden, og telefonen har ikke nett: appen skal åpne som vanlig
    const id = await page.evaluate(() => { const k = 'sb-mock-auth-token', s = JSON.parse(localStorage.getItem(k)); s.expires_at = Math.floor(Date.now() / 1000) - 3600; localStorage.setItem(k, JSON.stringify(s)); return s.user.id; });
    await go('/m/punkt/r5'); await context.setOffline(true); await page.reload();
    await btn(/^OK$/).first().waitFor({ timeout: 5000 });
    await go('/m'); await page.getByText('Lagerbygget').first().waitFor({ timeout: 5000 });
    await wait(1000); if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/utlopt_uten_nett.png' });
    await context.setOffline(false); await page.reload(); await wait(2500);
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('sb-mock-auth-token')));
    if (s?.user?.id !== id || s.expires_at < Date.now() / 1000) throw new Error('innloggingen ble ikke fornyet da nettet kom tilbake');
  });
  await check('marker_bilde', async () => {
    // Ta bilde på et sjekkpunkt → markering åpnes med en gang → pil + nummer → Ferdig
    await go('/m/punkt/r2'); await wait(800); sent();
    // Nøytralt «foto» (grå vegg med detektor), så røde markeringer synes på skjermbildet
    const foto = Buffer.from((await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, '#d9d6cf'); g.addColorStop(1, '#a9a59c'); x.fillStyle = g; x.fillRect(0, 0, 1200, 900);
      x.fillStyle = '#8d887e'; x.fillRect(0, 640, 1200, 14);
      x.fillStyle = '#f4f4f2'; x.beginPath(); x.arc(720, 380, 95, 0, 7); x.fill(); x.strokeStyle = '#bdbab3'; x.lineWidth = 6; x.stroke();
      x.fillStyle = '#e2e1dd'; x.beginPath(); x.arc(720, 380, 55, 0, 7); x.fill();
      return c.toDataURL('image/jpeg', 0.85);
    })).split(',')[1], 'base64');
    await page.locator('input[type=file][capture]').first().setInputFiles({ name: 'bilde.jpg', mimeType: 'image/jpeg', buffer: foto });
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 });
    const cv = page.getByLabel('Bilde som markeres'); await wait(500);
    const b = await cv.boundingBox();
    // Bildet (4:3) ligger midt på lerretet
    const ih = b.width * 0.75, iy = b.y + (b.height - ih) / 2, P = (fx, fy) => [b.x + b.width * fx, iy + ih * fy];
    await page.mouse.move(...P(0.2, 0.15)); await page.mouse.down();
    await page.mouse.move(...P(0.47, 0.33), { steps: 6 }); await page.mouse.up();
    await click(page.getByRole('button', { name: 'Ring', exact: true }), 'Ring');
    await page.mouse.move(...P(0.5, 0.2)); await page.mouse.down();
    await page.mouse.move(...P(0.64, 0.5), { steps: 6 }); await page.mouse.up();
    // Ny figur er valgt: dra hjørnehåndtaket for å gjøre ringen større
    await wait(200); await page.mouse.move(...P(0.64, 0.5)); await page.mouse.down();
    await page.mouse.move(...P(0.71, 0.58), { steps: 6 }); await page.mouse.up();
    await shot('marker_bilde_valgt');
    await click(page.getByRole('button', { name: 'Nummer', exact: true }), 'Nummer');
    await page.mouse.click(...P(0.86, 0.2));
    await shot('marker_bilde_app');
    // Alle farger og knapper skal synes også på smale telefoner
    const size = page.viewportSize();
    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 700 }); await wait(250);
      for (const name of ['Hopp over', 'Ferdig', 'Pil', 'Nummer', 'Rød', 'Tynn', 'Tykk', 'Angre', 'Slett valgt figur']) {
        const q = await page.getByRole('button', { name, exact: true }).first().boundingBox();
        if (!q || q.x < 0 || q.x + q.width > width) throw new Error(name + ' kuttes på ' + width + ' px: ' + JSON.stringify(q));
      }
      await shot('marker_' + width);
    }
    await page.setViewportSize(size); await wait(250);
    await click(page.getByRole('button', { name: 'Ferdig' }), 'Ferdig');
    await page.getByText('Markeringen er lagret').waitFor({ timeout: 8000 });
    await wait(6000); const s = sent();
    const att = T.attachments.find((x) => x.inspection_result_id === 'r2' && x.original_path);
    if (!att) throw new Error('markert bilde kom ikke fram til serveren: ' + s.tables);
    const ring = att.annotations?.shapes?.find((x) => x.t === 'ellipse');
    if (!ring || Math.max(ring.p[0][0], ring.p[1][0]) / att.annotations.w < 0.69) throw new Error('ringen ble ikke større: ' + JSON.stringify(ring));
    if (!/-m\d+\.jpg$/.test(att.storage_path) || att.annotations?.shapes?.length !== 3) throw new Error('feil i markert bilde: ' + att.storage_path + ' ' + JSON.stringify(att.annotations).slice(0, 120));
    if (s.files < 2) throw new Error('både original og markert versjon skulle lastes opp, fikk ' + s.files);
  });
  await check('fullfor_kontroll', async () => {
    await go('/m/kontroll/k1'); await menu('Fullfør kontrollen');
    await dlg().locator('textarea').first().fill('Anlegget fungerer, ett avvik.');
    await dlg().getByLabel('Timer brukt').fill('6,5'); await shot('timer_ved_fullforing');
    await click(dlg().getByRole('button', { name: /Fullfør/ }).last(), 'Fullfør');
    await click(btn('Senere'), 'Senere');
    await wait(5000); sent();
    if (T.inspections.find((k) => k.id === 'k1').status !== 'fullfort') throw new Error('kontrollen er ikke fullført på serveren');
    if (T.inspections.find((k) => k.id === 'k1').hours_spent !== 6.5) throw new Error('timene kom ikke fram: ' + T.inspections.find((k) => k.id === 'k1').hours_spent);
  });
  await check('start_planlagt_kontroll', async () => {
    await go('/m/kontroll/k2'); await click(btn('Start kontroll').first(), 'Start kontroll');
    await wait(5000); sent();
    if (T.inspections.find((k) => k.id === 'k2').status !== 'utkast') throw new Error('kontrollen er ikke startet på serveren');
  });

  await check('bytt_kontroll', async () => {
    // k2 (nødlys) og k4 (brannalarm) er i gang på samme bygg: bryteren tar deg til siste sted i den andre
    await go('/m/kontroll/k4?tab=malinger'); await wait(1500);
    await go('/m/kontroll/k2'); await wait(1500);
    const sw = page.getByRole('radiogroup', { name: 'Bytt kontroll' });
    if (!(await sw.count())) throw new Error('fant ikke bryteren');
    await click(sw.getByText('Brannalarm'), 'Brannalarm');
    await wait(1500);
    await shot('bytt_kontroll_brannalarm');
    if (!/\/m\/kontroll\/k4\?tab=malinger/.test(page.url())) throw new Error('havnet ikke på siste sted i k4: ' + page.url());
    await click(page.getByRole('radiogroup', { name: 'Bytt kontroll' }).getByText('Nødlys'), 'Nødlys');
    await wait(1500);
    await shot('bytt_kontroll_nodlys');
    if (!/\/m\/kontroll\/k2$/.test(page.url())) throw new Error('kom ikke tilbake til k2: ' + page.url());
    await go('/m/kontroll/k1'); await wait(1000);
    if (await page.getByRole('radiogroup', { name: 'Bytt kontroll' }).count()) throw new Error('bryter vist uten to kontroller på bygget');
  });
  await check('brannovelse', async () => {
    await go('/m/vedlegg/fo'); await wait(500);
    if (await page.getByRole('radio', { name: 'Nei', exact: true }).count() !== 18) throw new Error('ventet 18 Ja/Nei-spørsmål');
    await page.getByText('Ja', { exact: true }).first().click();
    const tid = page.getByRole('textbox', { name: 'Evakueringstid' });
    await tid.fill('Ca. 1:30 min'); await wait(900); await shot('brannovelse_tid');
    await page.evaluate(() => window.scrollTo(0, 0)); await wait(200); await shot('brannovelse'); await wait(3500);
    const a = T.inspection_forms.find((f) => f.id === 'fo').data.answers;
    if (a.brannvesen_varslet?.answer !== 'ja' || a.evakueringstid?.comment !== 'Ca. 1:30 min') throw new Error('svarene ble ikke synket: ' + JSON.stringify(a));
  });
  await check('elektrokjele', async () => {
    await go('/m/vedlegg/fk'); await wait(500); await shot('kjel_vedlegg');
    await go('/m/maling?inspectionId=k2'); await wait(500);
    await page.getByRole('textbox', { name: 'Type' }).fill('Elementmotstand'); await page.getByRole('textbox', { name: 'Enhet' }).fill('Ω'); await wait(300);
    if (await page.getByRole('textbox', { name: /^K\d: verdi$/ }).count() !== 6) throw new Error('ventet én linje per element');
    if (!await page.getByText(/Forventet ca\. 10,6 Ω/).count()) throw new Error('mangler forventet verdi frakoblet');
    await page.getByText('Målt tilkoblet').click(); await wait(200);
    if (!await page.getByText(/Forventet ca\. 7,1 Ω/).count()) throw new Error('mangler forventet verdi i trekant');
    const vals = ['7,2', '7,3', '7,4', '7,4', '7,6', '10,6'];
    for (let i = 0; i < 6; i++) await page.getByRole('textbox', { name: `K${i + 1}: verdi` }).fill(vals[i]);
    await wait(300);
    if (await page.getByText(/kontroller elementet/).count() !== 1) throw new Error('ventet ett varsel om motstand');
    await page.getByText('Motstand per element').scrollIntoViewIfNeeded(); await shot('kjel_maling');
    await click(page.getByRole('button', { name: 'Lagre', exact: true }), 'Lagre'); await wait(4000);
    const m = T.inspection_measurements.find((x) => x.type === 'Elementmotstand');
    if (!m || m.result_values?.connected !== true || m.result_values.lines.length !== 6) throw new Error('målingen ble ikke synket: ' + JSON.stringify(m));
  });
  await check('bytt_kontroll_vedlegg', async () => {
    // Begge står i et vedlegg: bryteren skal veksle fram og tilbake, ikke bli stående
    await go('/m/kontroll/k4'); await wait(400); await go('/m/vedlegg/fb'); await wait(500);
    await go('/m/kontroll/k2'); await wait(400); await go('/m/vedlegg/fl'); await wait(500);
    const tap = async (label, to) => {
      await page.getByRole('radiogroup', { name: 'Bytt kontroll' }).getByText(label).click(); await wait(700);
      if (!page.url().endsWith('/m/vedlegg/' + to)) throw new Error(`${label}: havnet på ${page.url().split('#')[1]}`);
    };
    for (let n = 0; n < 2; n++) { await tap('Brannalarm', 'fb'); await tap('Nødlys', 'fl'); }
    // Feil sted som alt er lagret på telefonen rettes også
    await page.evaluate(() => localStorage.setItem('ik.m.sted.k4', '/m/vedlegg/fl'));
    await page.getByRole('radiogroup', { name: 'Bytt kontroll' }).getByText('Brannalarm').click(); await wait(700);
    if (!page.url().endsWith('/m/kontroll/k4')) throw new Error('lagret feil sted ble brukt: ' + page.url());
  });
  await check('tilbake_etter_mange_bytter', async () => {
    // Telefonens tilbakeknapp: vedlegg → sjekkliste → oversikt, også etter mange bytter
    const at = () => page.url().split('#')[1];
    const back = async (want) => { await page.goBack(); await wait(500); if (at() !== want) throw new Error(`tilbake: ventet ${want}, fikk ${at()}`); };
    const tap = async (label, to) => { await page.getByRole('radiogroup', { name: 'Bytt kontroll' }).getByText(label).click(); await wait(600); if (at() !== to) throw new Error(`${label}: havnet på ${at()}`); };
    // Åpnes ved å trykke i listen, slik at historikken blir som på telefonen
    const open = async () => { await page.getByRole('button', { name: 'Søk' }).click(); await page.getByPlaceholder('Søk').fill('Brannalarm senter'); await wait(300); await page.getByText('Brannalarm', { exact: true }).first().click(); await wait(700); if (at().split('?')[0] !== '/m/kontroll/k4') throw new Error('åpnet feil kontroll: ' + at()); };
    await go('/m'); await wait(500);
    await open(); await page.getByRole('tab', { name: /Vedlegg/ }).click(); await wait(400); await page.getByText('Liste k4').click(); await wait(600);
    if (at() !== '/m/vedlegg/fb') throw new Error('åpnet ikke vedlegget: ' + at());
    await page.evaluate(() => localStorage.setItem('ik.m.sted.k2', '/m/vedlegg/fl'));
    for (let n = 0; n < 4; n++) { await tap('Nødlys', '/m/vedlegg/fl'); await tap('Brannalarm', '/m/vedlegg/fb'); }
    await tap('Nødlys', '/m/vedlegg/fl');
    await back('/m/kontroll/k2'); await back('/m');
    // Pilen i appen: samme vei, og oversikten legges ikke på nytt oppå
    await open(); await tap('Nødlys', '/m/kontroll/k2');
    const len = await page.evaluate(() => history.state?.idx);
    await page.getByRole('button', { name: 'Tilbake' }).click(); await wait(500);
    if (at() !== '/m' || await page.evaluate(() => history.state?.idx) >= len) throw new Error('pilen gikk ikke tilbake til oversikten: ' + at());
  });
  // Sist: legger til egne kontroller
  await check('flytt_avvik', async () => {
    // Egne kontroller, så steget ikke avhenger av hva andre steg har fullført
    T.inspections.push(c({ id: 'kfa', installation_id: 'i2', title: 'Brannalarm', performed_by: ME, status: 'utkast', started_at: '2026-11-12T08:00:00Z', number: 91 }),
      c({ id: 'kfb', installation_id: 'i3', title: 'Brannalarm', performed_by: ME, status: 'utkast', started_at: '2026-11-12T08:00:00Z', number: 92 }));
    T.inspection_results.push(...[['rfa', 'Er detektorene hele?', 'avvik'], ['rfb', 'Er sentralen uten feil?', 'ok']].map(([id, item_text, result], n) =>
      c({ id, inspection_id: 'kfa', checklist_item_id: null, sort_order: n + 1, section: 'Flytting', item_text, measurement_type: 'none', result })));
    const d = c({ id: 'dfl', installation_id: 'i2', inspection_id: 'kfa', inspection_result_id: 'rfa', number: 77, title: 'Feilført avvik', kind: 'avvik', severity: 2, grade_code: 'AG2', status: 'apen', location: 'Gang', tenant_id: 'tn1', work_order_id: 'o1', created_by: ME });
    T.deviations.push(d); await go('/m'); await page.getByRole('button', { name: 'Synkroniser' }).first().click(); await wait(800); if (await dlg().count()) await dlg().getByRole('button', { name: 'Synkroniser' }).click(); await wait(3500); sent();
    await go('/m/avvik/dfl'); await wait(500); await page.getByLabel('Lokasjon').fill('Kjeller');
    // Først til et annet sjekkpunkt i samme kontroll
    const other = T.inspection_results.find((r) => r.id === 'rfb');
    await click(btn('Flytt avvik'), 'Flytt avvik');
    await click(dlg().getByRole('textbox', { name: 'Sjekkpunkt' }), 'Sjekkpunkt'); await click(page.getByRole('option', { name: other.item_text }).first(), 'sjekkpunktet');
    await click(dlg().getByRole('button', { name: 'Flytt avviket' }), 'Flytt avviket'); await wait(5000); sent();
    if (await dlg().count()) throw new Error('vinduet ble ikke lukket');
    if (T.deviations.find((y) => y.id === 'dfl').inspection_result_id !== other.id || T.inspection_results.find((r) => r.id === other.id).result !== 'avvik') throw new Error('sjekkpunktet ble ikke byttet');
    // Så til et annet bygg
    await click(btn('Flytt avvik'), 'Flytt avvik');
    await click(dlg().getByRole('textbox', { name: 'Bygg' }), 'Bygg'); await click(page.getByRole('option', { name: /Butikksenteret/ }), 'annet bygg');
    await click(dlg().getByRole('textbox', { name: 'Flytt til' }), 'Flytt til');
    if (await page.getByRole('option', { name: /id 14/ }).count()) throw new Error('andres kontroll skal ikke vises');
    await click(page.getByRole('option', { name: /id 92/ }), 'kontrollen'); await wait(300);
    await dlg().getByText(/flyttes til en annen kunde: Testkunde Handel AS/).waitFor({ timeout: 3000 });
    await shot('flytt_app');
    await click(dlg().getByRole('button', { name: 'Flytt avviket' }), 'Flytt avviket'); await wait(5000); sent();
    const x = T.deviations.find((y) => y.id === 'dfl');
    if (T.inspection_results.find((r) => r.id === other.id).result !== null) throw new Error('det gamle sjekkpunktet ble ikke ubesvart'); if (x.inspection_id !== 'kfb' || x.installation_id !== 'i3' || x.inspection_result_id !== null || x.tenant_id !== null || x.work_order_id !== null || x.location !== 'Kjeller' || x.grade_code !== 'AG2') throw new Error('feil flytting: ' + JSON.stringify(x));
  });

  // Åpne avvik fra før, inne i kontrollen: «Fortsatt åpent» eller «Utbedret»
  await check('avvik_fra_for', async () => {
    const gjennom = (t) => page.getByText(t).waitFor({ timeout: 5000 });
    const kort = (t) => page.getByRole('button', { name: 'Åpne avvik ' + t }).locator('xpath=..');
    await go('/m'); await go('/m/kontroll/k20'); await gjennom('Er de fortsatt åpne, eller utbedret?'); await shot('fra_for_1_kontroll');
    await click(page.getByText('3 avvik fra før'), 'linjen med avvik fra før'); await gjennom('0 av 3 er gått gjennom.'); await wait(600); await shot('fra_for_2_liste');
    const titler = await page.getByRole('button', { name: /^Åpne avvik / }).evaluateAll((l) => l.map((x) => x.getAttribute('aria-label')));
    if (!/Batteriene/.test(titler[0]) || !/Orienteringsplanen/.test(titler[2])) throw new Error('høyeste grad skal stå først: ' + titler);
    const apent = kort('Detektor er dekket').getByRole('button', { name: 'Fortsatt åpent' });
    await click(apent, 'Fortsatt åpent'); await gjennom('1 av 3 er gått gjennom.');
    await click(apent, 'angre'); await gjennom('0 av 3 er gått gjennom.');
    await click(apent, 'Fortsatt åpent'); await gjennom('1 av 3 er gått gjennom.');
    await click(kort('Batteriene').getByRole('button', { name: 'Utbedret' }), 'Utbedret');
    await dlg().getByLabel(/Kommentar ved lukking/).fill('Nye batterier montert.'); await shot('fra_for_3_utbedret');
    await click(dlg().getByRole('button', { name: 'Lagre' }), 'Lagre'); await gjennom('2 av 3 er gått gjennom.'); await wait(3000); await shot('fra_for_4_besvart');
    // Åpne avviket og tilbake: samme liste
    await click(page.getByRole('button', { name: /^Åpne avvik Orienteringsplanen/ }), 'avviket'); await gjennom('Foreslått tiltak'); await page.goBack(); await gjennom('2 av 3 er gått gjennom.');
    await page.goBack(); await gjennom('2 av 3 er gått gjennom'); await shot('fra_for_5_kontroll');
    await menu('Fullfør kontrollen'); await dlg().getByText('1 avvik fra før er ikke gått gjennom.').waitFor({ timeout: 4000 }); await click(dlg().getByRole('button', { name: 'Avbryt' }), 'Avbryt');
    for (let n = 0; n < 20 && T.deviations.find((d) => d.id === 'd21').status === 'apen'; n++) await wait(500);
    const a = T.deviation_actions.filter((x) => x.deviation_id === 'd20' && x.deleted_at == null);
    if (a.length !== 1 || a[0].new_status !== 'apen' || !/^Fortsatt åpent ved kontroll/.test(a[0].comment)) throw new Error('svaret kom ikke til serveren: ' + JSON.stringify(a));
    if (T.deviations.find((d) => d.id === 'd21').status !== 'utbedret' || T.deviations.find((d) => d.id === 'd20').status !== 'apen') throw new Error('feil status på serveren');
    if (T.deviations.some((d) => ['d20', 'd21', 'd22'].includes(d.id) && d.inspection_id !== 'k19')) throw new Error('avviket ble flyttet til ny kontroll');
  });
  // Resten av sjekklisten eller av en gruppe settes til OK eller Ikke aktuelt samlet, med angre
  await check('svar_paa_resten', async () => {
    const svar = async () => (await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('internkontroll'); r.onsuccess = () => { const q = r.result.transaction('inspection_results').objectStore('inspection_results').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })))
      .filter((r) => r.inspection_id === 'k20').sort((a, b) => a.sort_order - b.sort_order).map((r) => r.result ?? '-').join(' ');
    const ring = (g) => page.getByText(g, { exact: true }).locator('xpath=../..').getByRole('button').first();
    const resten = btn('Svar på resten av sjekklisten');
    const satt = (t) => page.getByRole('status').getByText(t).waitFor({ timeout: 4000 });
    await go('/m'); await go('/m/kontroll/k20'); await shot('resten_1_knapp');
    // Ringen på en gruppe: bare den gruppen
    await page.getByText('Talevarsling', { exact: true }).scrollIntoViewIfNeeded(); await wait(400);
    await click(ring('Talevarsling'), 'ringen på gruppen'); await dlg().getByText('3 ubesvarte punkter. Punkter som er besvart, endres ikke.').waitFor({ timeout: 4000 });
    await click(dlg().getByRole('button', { name: 'Resten er ikke aktuelt' }), 'Ikke aktuelt'); await satt('3 punkter satt til Ikke aktuelt');
    if (await svar() !== 'ok - ia ia ok ia - -') throw new Error('feil svar: ' + await svar());
    await click(page.getByRole('button', { name: 'Angre' }), 'Angre'); if (await svar() !== 'ok - - - ok - - -') throw new Error('angre virket ikke: ' + await svar());
    if (await page.getByRole('status').count()) throw new Error('linjen med «Angre» ble stående');
    // En gruppe med bare «Ikke aktuelt» får grå ring, ikke grønn
    await click(ring('Aspirasjon'), 'ringen på Aspirasjon'); await click(dlg().getByRole('button', { name: 'Resten er ikke aktuelt' }), 'Ikke aktuelt'); await wait(500);
    if (await ring('Aspirasjon').getAttribute('aria-label') !== 'Ikke aktuelt') throw new Error('gruppen vises ikke som «Ikke aktuelt»');
    // Knappen nederst: resten av hele sjekklisten, OK eller Ikke aktuelt
    await click(resten, 'Resten'); await dlg().getByText('4 ubesvarte punkter i 2 grupper.').waitFor({ timeout: 4000 }); await wait(400); await shot('resten_2_valg');
    await click(dlg().getByRole('button', { name: 'Resten er ikke aktuelt' }), 'Ikke aktuelt'); await satt('4 punkter satt til Ikke aktuelt'); await wait(400); await shot('resten_3_satt');
    if (await svar() !== 'ok ia ia ia ok ia ia ia') throw new Error('feil svar for resten: ' + await svar());
    await click(page.getByRole('button', { name: 'Angre' }), 'Angre'); if (await svar() !== 'ok - - - ok - ia ia') throw new Error('angre på resten virket ikke: ' + await svar());
    await click(resten, 'Resten'); await click(dlg().getByRole('button', { name: 'Resten er OK' }), 'OK'); await satt('4 punkter satt til OK');
    if (await svar() !== 'ok ok ok ok ok ok ia ia') throw new Error('feil svar for OK: ' + await svar());
    await page.getByRole('status').waitFor({ state: 'detached', timeout: 10000 });
  });
  if (process.env.E2E_FORSLAG) await check('avviksforslag', async () => {
    await go('/m'); await go('/m/punkt/g1'); await wait(600); await shot('p3_1_punkt');
    const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
    await click(btn(/^Avvik$/).first(), 'Avvik'); await (await chooser).setFiles({ name: 'bilde.png', mimeType: 'image/png', buffer: IMG });
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 }); await click(page.getByRole('button', { name: /Ferdig|Hopp over|Uten markering/ }).first(), 'Ferdig');
    await dlg().getByText('Hva er galt?').waitFor({ timeout: 5000 }); await wait(900); await page.screenshot({ path: OUT + '/p3_2_valg.png' });
    await click(dlg().getByRole('button', { name: 'Tildekket' }), 'Tildekket'); await wait(300); await page.screenshot({ path: OUT + '/p3_3_valgt.png' });
    if (await dlg().getByLabel('Tittel').inputValue() !== 'Detektor er tildekket') throw new Error('tittelen ble ikke fylt ut');
    await click(dlg().getByRole('button', { name: 'Lagre og neste' }), 'Lagre'); await go('/m/kontroll/k20'); await shot('p3_4_lagret');
  });
  await check('gjenapne_beholder_dato', async () => {
    const k = () => T.inspections.find((x) => x.id === 'k0');
    const before = k().completed_at;
    await go('/m/kontroll/k0'); await click(btn('Gjenåpne for å endre'), 'Gjenåpne'); await wait(5000); sent();
    if (k().status !== 'utkast' || k().completed_at !== before) throw new Error('gjenåpning endret datoen: ' + k().status + ' ' + k().completed_at);
    await menu('Fullfør kontrollen');
    if (await dlg().getByLabel('Kontrolldato').inputValue() !== '2026-03-12') throw new Error('foreslår ikke datoen fra sist');
    await shot('fullfor_igjen_app');
    await click(dlg().getByRole('button', { name: /Fullfør/ }).last(), 'Fullfør'); await click(btn('Senere'), 'Senere'); await wait(5000); sent();
    if (k().status !== 'fullfort' || new Date(k().completed_at).getTime() !== new Date(before).getTime()) throw new Error('kontrolldatoen ble endret til ' + k().completed_at);
  });

  await check('bytte_bruker', async () => {
    // En annen logger inn på nettsiden på samme telefon og åpner appen: det første brukeren ikke har sendt, skal ikke slettes eller sendes
    const as = (id) => page.evaluate((u) => { const k = 'sb-mock-auth-token', s = JSON.parse(localStorage.getItem(k)); s.user.id = u; localStorage.setItem(k, JSON.stringify(s)); }, id);
    await go('/m/avvik/d1'); await context.setOffline(true);
    await page.getByLabel('Lokasjon').fill('Loft'); await click(btn('Lagre').first(), 'Lagre'); await wait(500);
    await as('u2'); sent(); await context.setOffline(false); await page.reload();
    await page.getByText(/Ikke sendt fra/).waitFor({ timeout: 8000 }); await wait(4500); await shot('bytte_bruker_usendt');
    if (sent().tables) throw new Error('sendte forrige brukers endringer som en annen bruker');
    await click(btn('Slett det som ikke er sendt'), 'Slett'); await page.getByText('Dette kan ikke angres').waitFor({ timeout: 3000 }); await shot('bytte_bruker_bekreft');
    await click(btn('Avbryt'), 'Avbryt'); await click(btn(/^Logg inn som/), 'Logg inn som');
    const login = async (mail) => { await page.getByLabel('E-post').fill(mail); await page.getByLabel('Passord').fill('hemmelig'); await click(btn('Logg inn'), 'Logg inn'); await wait(6000); };
    await login('tek@firma.no');
    if (!/deviations/.test(sent().tables) || T.deviations.find((d) => d.id === 'd1').location !== 'Loft') throw new Error('endringen ble ikke sendt da riktig bruker logget inn');
    // Alt er sendt: neste bruker får en tom telefon uten spørsmål
    await as('u2'); await go('/m'); await page.reload(); await wait(2500);
    const body = await page.textContent('body');
    if (/Ikke sendt fra/.test(body) || /Lagerbygget/.test(body)) throw new Error('forrige brukers data ligger igjen');
    await as(ME); await page.reload(); await wait(1500);
  });

  await browser.close(); server.close();
  if (failures.length) { console.error('\n' + failures.length + ' steg feilet:\n- ' + failures.join('\n- ')); process.exit(1); }
  console.log('\nAlle appsteg OK');
})().catch((e) => { console.error('TEST FEILET:', e.message); process.exit(1); });
