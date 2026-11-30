import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import { categoryInfo, categoryOf, disciplineLabel, fmtMoney, statusLabel } from '../labels';
import { displayValue, fieldsOf } from '../forms';
import type { ReportData, ReportDeviation, ReportForm, ReportPerson, ReportPhoto } from './types';
import type { InspectionMeasurement } from '../types';

/*
 * Kontrollrapport (eget oppsett):
 *   1. Forside – forsidebilde, fag, faktapanel (kunde, adresse, dato, rapportnr, kontrollør)
 *   2. Sammendrag – resultat og konklusjon, parter, kontrollgrunnlag, tabell per sjekklisteavsnitt,
 *      avvik per kategori
 *   3. Sjekkliste – nummererte kontrollpunkter (1.1, 1.2 …) med resultat, merknad, målinger og avvikshenvisning
 *   4. Vedlegg (skjema/tabell/sjekkliste – tomme utelates; brede tabeller liggende)
 *   5. Avvikslogg og tiltaksplan – ett kort per avvik med bilder; deretter åpne avvik fra tidligere kontroller
 *   6. Utbedret siden forrige kontroll
 *   7. Merknader og målinger
 *   8. Erklæring og underskrift
 *   9. Dokumenter (opplastede bilder). Opplastede PDF-er flettes inn bakerst (generate.ts).
 * «UTKAST» på skrå over alle sider når kontrollen ikke er fullført.
 */

/** DejaVu Sans dekker æøå og tegn som Ω, ≥, ≤, °, Δ (standardfontene i PDF gjør ikke det). */
export function registerReportFonts(regular: string, bold: string) {
  Font.register({ family: 'DejaVu', fonts: [{ src: regular }, { src: bold, fontWeight: 'bold' }] });
  Font.registerHyphenationCallback((word) => [word]); // ikke del ord
}

const C = {
  navy: '#16324a', accent: '#1f8a8a', text: '#1f2933', dim: '#667085', line: '#dfe3e8', soft: '#eef3f6', row: '#f8fafb',
  ok: '#2e7d32', avvik: '#c62828', ia: '#616161', ik: '#b9770e',
};
const CAT_COLOR: Record<string, string> = { '3': '#c62828', '2': '#e65100', '1': '#b7950b', annet: '#616161', observasjon: '#1565c0', anbefaling: '#00796b' };
const RES: Record<string, [string, string]> = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia], ik: ['Ikke kontr.', C.ik] };

const s = StyleSheet.create({
  page: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, paddingTop: 88, paddingBottom: 54, paddingHorizontal: 40 },
  // Topptekst: farget strek, firma til venstre, rapport/kunde i midten, nr/dato til høyre
  topRule: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: C.navy },
  header: { position: 'absolute', top: 24, left: 40, right: 40, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.75, borderBottomColor: C.line, paddingBottom: 8 },
  logo: { maxHeight: 30, maxWidth: 120, objectFit: 'contain' },
  logoText: { fontSize: 11, fontWeight: 'bold', color: C.navy },
  headerMid: { flex: 1, paddingHorizontal: 14 },
  headerTitle: { fontSize: 10, fontWeight: 'bold', color: C.navy },
  headerSub: { fontSize: 7.5, color: C.dim, marginTop: 1 },
  headerRight: { fontSize: 7.5, color: C.dim, textAlign: 'right' },
  // A4 = 841,89 pt høy; «bottom» virker ikke for faste elementer, derfor «top»
  footer: { position: 'absolute', top: 806, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#98a2b3' },
  watermark: { position: 'absolute', top: 360, left: 90, fontSize: 96, color: '#e53935', opacity: 0.3, transform: 'rotate(-40deg)' },
  // Forside
  coverPage: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, padding: 0 },
  coverPhoto: { width: '100%', height: 430, objectFit: 'cover' },
  coverNoPhoto: { width: '100%', height: 430, backgroundColor: C.navy },
  coverBand: { position: 'absolute', top: 330, left: 0, right: 0, height: 100, backgroundColor: C.navy, opacity: 0.88 },
  coverBandText: { position: 'absolute', top: 348, left: 40, right: 40 },
  coverKicker: { fontSize: 10, color: '#9fd3d3', letterSpacing: 2 },
  coverTitle: { fontSize: 28, color: '#ffffff', fontWeight: 'bold', marginTop: 4 },
  coverFacts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 34, marginHorizontal: 40, borderTopWidth: 2, borderTopColor: C.accent },
  fact: { width: '50%', paddingVertical: 10, paddingRight: 14, borderBottomWidth: 0.5, borderBottomColor: C.line },
  factLabel: { fontSize: 7.5, color: C.dim, letterSpacing: 0.8 },
  factValue: { fontSize: 11, marginTop: 2 },
  coverFooter: { position: 'absolute', top: 770, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  // Innhold
  h1: { fontSize: 15, fontWeight: 'bold', color: C.navy, marginBottom: 10 },
  h2: { fontSize: 10.5, fontWeight: 'bold', color: C.navy, marginTop: 14, marginBottom: 6 },
  card: { borderWidth: 0.75, borderColor: C.line, borderRadius: 3, padding: 10 },
  kvRow: { flexDirection: 'row', marginBottom: 3 },
  kvKey: { width: 110, color: C.dim },
  kvVal: { flex: 1 },
  th: { flexDirection: 'row', paddingVertical: 4, fontSize: 7.5, color: '#ffffff', backgroundColor: C.navy },
  tr: { flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: C.line },
  sectionRow: { flexDirection: 'row', paddingVertical: 5, backgroundColor: C.soft, borderBottomWidth: 0.5, borderBottomColor: C.line, fontWeight: 'bold' },
  num: { width: 44, textAlign: 'center' },
  badge: { fontSize: 7, fontWeight: 'bold', color: '#fff', paddingVertical: 1.5, paddingHorizontal: 4, borderRadius: 2, alignSelf: 'flex-start' },
  small: { fontSize: 7.5, color: C.dim },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  thumb: { width: 120, height: 90, objectFit: 'cover', borderRadius: 2 },
  photo: { width: 250, height: 188, objectFit: 'cover', borderRadius: 2 },
});

const d = (v: string | null | undefined) => (v ? dayjs(v).format('DD.MM.YYYY') : null);
const nr = (n: number | null | undefined) => (n != null ? String(n) : 'ny');
const reportNo = (data: ReportData) => `${data.inspection.controlNumber}-${nr(data.inspection.number)}`;
const reportDate = (data: ReportData) => d(data.inspection.completedAt ?? data.inspection.startedAt ?? data.inspection.plannedDate) ?? '–';

/** «Sentral · Spenning: 230 V (min 207, maks 253)» */
const measLine = (m: InspectionMeasurement) => {
  const what = [m.element, m.type].filter(Boolean).join(' · ');
  const lim = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  const val = [m.result, m.unit].filter(Boolean).join(' ') || '–';
  return `${what ? `${what}: ` : ''}${val}${lim ? ` (${lim})` : ''}`;
};

/** Fritekst med linjeskift: én <Text> per linje (react-pdf feiler på «\n» med egendefinert font). */
function Lines({ text, style }: { text: string | null | undefined; style?: Style | Style[] }) {
  if (!text) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  return <View>{lines.map((l, i) => <Text key={i} style={style}>{l === '' ? ' ' : l}</Text>)}</View>;
}

/** Nøkkel/verdi-rad – utelates når verdien er tom. */
function KV({ k, v, w }: { k: string; v: string | number | null | undefined; w?: number }) {
  if (v == null || String(v).trim() === '') return null;
  return (
    <View style={s.kvRow} wrap={false}>
      <Text style={w ? [s.kvKey, { width: w }] : s.kvKey}>{k}</Text>
      <View style={s.kvVal}><Lines text={String(v)} /></View>
    </View>
  );
}

const hasAny = (rows: [string, unknown][]) => rows.some(([, v]) => v != null && String(v).trim() !== '');

/** Kort med tittel og nøkkel/verdi-rader; vises bare når noe er fylt ut. */
function InfoCard({ title, rows, style }: { title: string; rows: [string, string | number | null | undefined][]; style?: Style }) {
  if (!hasAny(rows)) return null;
  return (
    <View style={[s.card, style ?? {}]} wrap={false}>
      <Text style={{ fontWeight: 'bold', color: C.navy, marginBottom: 5 }}>{title}</Text>
      {rows.map(([k, v]) => <KV key={k} k={k} v={v} w={86} />)}
    </View>
  );
}

function Photos({ photos, big }: { photos: ReportPhoto[]; big?: boolean }) {
  if (!photos.length) return null;
  return <View style={s.photos}>{photos.map((p, i) => <Image key={i} src={p.src} style={big ? s.photo : s.thumb} />)}</View>;
}

const personText = (p: ReportPerson | null) => (p ? [p.name, p.certificate].filter(Boolean).join(', ') : null);

/** Felles ramme for innholdssider: topptekst, bunntekst og evt. «UTKAST». */
function ContentPage({ data, children, landscape }: { data: ReportData; children: ReactNode; landscape?: boolean }) {
  const draft = data.inspection.status !== 'fullfort';
  return (
    <Page size="A4" orientation={landscape ? 'landscape' : 'portrait'} style={s.page}>
      <View style={s.topRule} fixed />
      <View style={s.header} fixed>
        {data.org.logo ? <Image src={data.org.logo} style={s.logo} /> : <Text style={s.logoText}>{data.org.name}</Text>}
        <View style={s.headerMid}>
          <Text style={s.headerTitle}>Kontrollrapport – {disciplineLabel(data.installation.discipline)}</Text>
          <Text style={s.headerSub}>{[data.customer?.name, data.building?.name].filter(Boolean).join(' · ')}</Text>
        </View>
        <View>
          <Text style={s.headerRight}>Rapportnr. {reportNo(data)}</Text>
          <Text style={s.headerRight}>Dato {reportDate(data)}</Text>
        </View>
      </View>
      <View style={landscape ? [s.footer, { top: 560 }] : s.footer} fixed>
        <Text>{[data.org.name, data.org.orgNo && `Org.nr. ${data.org.orgNo}`, data.org.phone].filter(Boolean).join(' · ')}</Text>
        <Text render={({ pageNumber, totalPages }) => `Side ${pageNumber} av ${totalPages}`} />
      </View>
      {children}
      {draft && <Text style={landscape ? [s.watermark, { top: 230, left: 200 }] : s.watermark} fixed>UTKAST</Text>}
    </Page>
  );
}

// ------------------------------------------------------------------ nummerering

interface NumberedSection { no: number; title: string; items: (ReportData['results'][number] & { code: string })[] }

/** Avsnitt nummereres 1, 2, 3 … og punktene 1.1, 1.2 … (punkter uten avsnitt samles under «Generelt»). */
function numbered(data: ReportData): NumberedSection[] {
  const out: NumberedSection[] = [];
  for (const r of data.results) {
    const title = r.section?.trim() || 'Generelt';
    let sec = out.find((x) => x.title === title);
    if (!sec) { sec = { no: out.length + 1, title, items: [] }; out.push(sec); }
    sec.items.push({ ...r, code: `${sec.no}.${sec.items.length + 1}` });
  }
  return out;
}

// ------------------------------------------------------------------ 1. forside

function CoverPage({ data }: { data: ReportData }) {
  const k = data.inspection;
  const address = [data.building?.address, data.building?.postal].filter(Boolean).join(', ');
  const facts: [string, string | null | undefined][] = [
    ['KUNDE', data.customer?.name],
    ['KONTROLLOBJEKT', [data.building?.name, address].filter(Boolean).join(', ')],
    ['ANLEGG', data.installation.name],
    ['KONTROLLDATO', reportDate(data)],
    ['RAPPORTNUMMER', reportNo(data)],
    ['KONTROLLØR', personText(k.performedBy)],
  ];
  return (
    <Page size="A4" style={s.coverPage}>
      {data.cover ? <Image src={data.cover} style={s.coverPhoto} /> : <View style={s.coverNoPhoto} />}
      <View style={s.coverBand} />
      <View style={s.coverBandText}>
        <Text style={s.coverKicker}>KONTROLLRAPPORT{k.isSelfCheck ? ' · EGENKONTROLL' : ''}</Text>
        <Text style={s.coverTitle}>{disciplineLabel(data.installation.discipline)}{k.title && k.title.toLowerCase() !== disciplineLabel(data.installation.discipline).toLowerCase() ? ` – ${k.title}` : ''}</Text>
      </View>
      <View style={s.coverFacts}>
        {facts.filter(([, v]) => v).map(([label, v]) => (
          <View key={label} style={s.fact}>
            <Text style={s.factLabel}>{label}</Text>
            <Text style={s.factValue}>{v}</Text>
          </View>
        ))}
      </View>
      <View style={s.coverFooter}>
        <View>
          {data.org.logo ? <Image src={data.org.logo} style={{ width: 160, height: 40, objectFit: 'contain', objectPosition: 'left' }} /> : <Text style={s.logoText}>{data.org.name}</Text>}
        </View>
        <View>
          {[data.org.address, data.org.phone, data.org.email].filter(Boolean).map((v) => <Text key={v} style={[s.small, { textAlign: 'right' }]}>{v}</Text>)}
        </View>
      </View>
      {k.status !== 'fullfort' && <Text style={s.watermark}>UTKAST</Text>}
    </Page>
  );
}

// ------------------------------------------------------------------ 2. sammendrag

const CAT_COLS = [
  { value: '3', label: 'Haster', cats: ['3'] },
  { value: '2', label: 'Må utb.', cats: ['2'] },
  { value: '1', label: 'Bør utb.', cats: ['1'] },
  { value: 'annet', label: 'Annet', cats: ['annet', 'observasjon', 'anbefaling'] },
];

function SummaryPage({ data, sections }: { data: ReportData; sections: NumberedSection[] }) {
  const { customer: c, building: b, installation: i, org, inspection: k } = data;
  const all = [...data.deviations, ...data.previousOpen];
  const openDevs = all.filter((x) => x.status !== 'lukket' && x.kind === 'avvik');
  const severe = openDevs.filter((x) => x.severity === 3).length;
  const verdict = severe > 0 ? ['Alvorlige avvik – utbedres omgående', C.avvik]
    : openDevs.length > 0 ? ['Avvik registrert – se tiltaksplan', '#e65100'] : ['Ingen åpne avvik', C.ok];
  const count = (list: ReportDeviation[], cats: string[]) => list.filter((x) => cats.includes(categoryOf(x))).length;
  const resCount = (items: NumberedSection['items'], v: string | null) => items.filter((r) => (v === null ? !r.result : r.result === v)).length;

  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Sammendrag</Text>
      <View style={[s.card, { borderLeftWidth: 4, borderLeftColor: verdict[1], flexDirection: 'row' }]} wrap={false}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: 'bold', color: verdict[1] }}>{verdict[0]}</Text>
          <Text style={{ marginTop: 3 }}>
            {data.results.length} kontrollpunkter · {data.results.filter((r) => r.result === 'avvik').length} med avvik · {all.filter((x) => x.status !== 'lukket').length} åpne avvik/merknader
          </Text>
          <View style={{ marginTop: 6 }}>
            <KV k="Tilstand" v={k.condition} />
            <KV k="Konklusjon" v={k.conclusion} />
            <KV k="Formål" v={k.purpose} />
            <KV k="Kommentar" v={k.comment} />
          </View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <InfoCard style={{ flex: 1 }} title="Oppdragsgiver" rows={[
          ['Navn', c?.name], ['Org.nr.', c?.orgNo], ['Adresse', c?.address], ['Kontakt', c?.contactName], ['Telefon', c?.contactPhone], ['E-post', c?.contactEmail],
        ]} />
        <InfoCard style={{ flex: 1 }} title="Kontrollforetak" rows={[
          ['Navn', org.name], ['Org.nr.', org.orgNo], ['Adresse', org.address], ['Telefon', org.phone], ['E-post', org.email],
        ]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <InfoCard style={{ flex: 1 }} title="Kontrollobjekt" rows={[
          ['Bygg', b?.name], ['Adresse', b?.address], ['Postnr./sted', b?.postal], ['Gnr./bnr.', b?.gnrBnr],
          ['Anlegg', i.name], ['Fabrikat', [i.manufacturer, i.model].filter(Boolean).join(' ')], ['Installert', i.installedYear], ['Plassering', i.location],
        ]} />
        <InfoCard style={{ flex: 1 }} title="Kontrollgrunnlag" rows={[
          ['Kontroll', disciplineLabel(i.discipline)], ['Kontrolldato', reportDate(data)], ['Rapportnr.', reportNo(data)],
          ['Forskrift/norm', k.regulationLevel], ['Egenkontroll', k.isSelfCheck ? 'Ja' : null],
          ['Kontrollør', personText(k.performedBy)], ['Telefon', k.performedBy?.phone], ['E-post', k.performedBy?.email], ['Observatør', k.observer?.name],
        ]} />
      </View>

      {sections.length > 0 && <>
        <Text style={s.h2} minPresenceAhead={60}>Resultat per avsnitt</Text>
        <View style={s.th}>
          <Text style={{ width: 26, paddingLeft: 4 }}>Nr.</Text><Text style={{ flex: 1 }}>Avsnitt</Text>
          <Text style={s.num}>Punkter</Text><Text style={s.num}>OK</Text><Text style={s.num}>Avvik</Text><Text style={s.num}>IA</Text><Text style={[s.num, { width: 56 }]}>Ikke kontr.</Text>
        </View>
        {sections.map((sec) => (
          <View key={sec.no} style={s.tr} wrap={false}>
            <Text style={{ width: 26, paddingLeft: 4 }}>{sec.no}</Text><Text style={{ flex: 1 }}>{sec.title}</Text>
            <Text style={s.num}>{sec.items.length}</Text>
            <Text style={[s.num, { color: C.ok }]}>{resCount(sec.items, 'ok') || ''}</Text>
            <Text style={[s.num, { color: C.avvik, fontWeight: 'bold' }]}>{resCount(sec.items, 'avvik') || ''}</Text>
            <Text style={s.num}>{resCount(sec.items, 'ia') || ''}</Text>
            <Text style={[s.num, { width: 56 }]}>{(resCount(sec.items, 'ik') + resCount(sec.items, null)) || ''}</Text>
          </View>
        ))}
      </>}

      {all.length > 0 && <>
        <Text style={s.h2} minPresenceAhead={60}>Avvik per kategori</Text>
        <View style={s.th}>
          <Text style={{ flex: 1, paddingLeft: 4 }} />
          {CAT_COLS.map((cc) => <Text key={cc.value} style={s.num}>{cc.label}</Text>)}
          <Text style={s.num}>Sum</Text>
        </View>
        {([['Nye fra denne kontrollen', data.deviations], ['Åpne fra tidligere kontroller', data.previousOpen]] as const).map(([label, list]) => list.length > 0 && (
          <View key={label} style={s.tr} wrap={false}>
            <Text style={{ flex: 1, paddingLeft: 4 }}>{label}</Text>
            {CAT_COLS.map((cc) => <Text key={cc.value} style={[s.num, { color: count(list, cc.cats) ? CAT_COLOR[cc.value] : C.dim }]}>{count(list, cc.cats)}</Text>)}
            <Text style={[s.num, { fontWeight: 'bold' }]}>{list.length}</Text>
          </View>
        ))}
        <Text style={[s.small, { marginTop: 4 }]}>Haster = grad 3, utbedres omgående · Må utb. = grad 2 · Bør utb. = grad 1 · Annet = ikke gradert, observasjoner og anbefalinger</Text>
      </>}
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 3. sjekkliste

function ChecklistPage({ data, sections }: { data: ReportData; sections: NumberedSection[] }) {
  if (!sections.length) return null;
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Sjekkliste</Text>
      <View style={s.th} fixed>
        <Text style={{ width: 34, paddingLeft: 4 }}>Nr.</Text>
        <Text style={{ flex: 1 }}>Kontrollpunkt</Text>
        <Text style={{ width: 120 }}>Måling</Text>
        <Text style={{ width: 54, textAlign: 'right', paddingRight: 4 }}>Resultat</Text>
      </View>
      {sections.map((sec) => (
        <View key={sec.no}>
          <View style={s.sectionRow} minPresenceAhead={30}>
            <Text style={{ width: 34, paddingLeft: 4 }}>{sec.no}</Text><Text style={{ flex: 1 }}>{sec.title}</Text>
          </View>
          {sec.items.map((r) => {
            const res = r.result ? RES[r.result] : null;
            const meas = r.measurement_type === 'none' ? null
              : r.measurement_type === 'number'
                ? (r.measured_value != null ? `${String(r.measured_value).replace('.', ',')} ${r.measurement_unit ?? ''}` : null)
                : r.measured_text;
            const lim = [r.limit_min != null ? `≥ ${r.limit_min}` : null, r.limit_max != null ? `≤ ${r.limit_max}` : null].filter(Boolean).join(', ');
            const ms = data.measurements.filter((m) => m.inspection_result_id === r.id);
            return (
              <View key={r.id} style={[s.tr, r.result === 'avvik' ? { backgroundColor: '#fdecea' } : {}]} wrap={false}>
                <Text style={{ width: 34, paddingLeft: 4, color: C.dim }}>{r.code}</Text>
                <View style={{ flex: 1, paddingRight: 6 }}>
                  <Lines text={r.item_text} />
                  {r.regulation_ref && <Text style={s.small}>Henvisning: {r.regulation_ref}</Text>}
                  {r.comment && <Lines text={`Merknad: ${r.comment}`} style={s.small} />}
                  {r.deviationNumbers.length > 0 && <Text style={[s.small, { color: C.avvik }]}>Se avvik nr. {r.deviationNumbers.join(', ')}</Text>}
                </View>
                <View style={{ width: 120 }}>
                  {meas && <Text>{meas}</Text>}
                  {meas && lim && <Text style={s.small}>krav {lim}</Text>}
                  {ms.map((m) => <Text key={m.id} style={{ fontSize: 8 }}>{measLine(m)}</Text>)}
                </View>
                <Text style={{ width: 54, textAlign: 'right', paddingRight: 4, color: res ? res[1] : C.dim, fontWeight: r.result === 'avvik' ? 'bold' : 'normal' }}>
                  {res ? res[0] : '–'}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
      <Text style={[s.small, { marginTop: 8 }]}>OK = i orden · Avvik = mangel, se avvikslogg · IA = ikke aktuelt · Ikke kontr. = ikke kontrollert · – = ikke besvart</Text>
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 4. vedlegg

const STATUS_TXT: Record<string, [string, string]> = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia] };

function FormPage({ data, form }: { data: ReportData; form: ReportForm }) {
  const fields = fieldsOf(form.kind, form.definition);
  if (form.kind === 'fields') {
    return (
      <ContentPage data={data}>
        <Text style={s.h1}>{form.title}</Text>
        <View style={s.card}>
          {fields.map((f) => <KV key={f.key} k={f.label} v={displayValue(f, form.data.values?.[f.key])} w={170} />)}
        </View>
      </ContentPage>
    );
  }
  if (form.kind === 'checklist') {
    return (
      <ContentPage data={data}>
        <Text style={s.h1}>{form.title}</Text>
        <View style={s.th}>
          <Text style={{ flex: 1, paddingLeft: 4 }}>Spørsmål</Text><Text style={{ width: 32, textAlign: 'center' }}>Ja</Text>
          <Text style={{ width: 32, textAlign: 'center' }}>Nei</Text><Text style={{ width: 180 }}>Kommentar</Text>
        </View>
        {(form.definition.items ?? []).map((it, i) => {
          const a = form.data.answers?.[it.key];
          return (
            <View key={it.key} style={[s.tr, i % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
              <View style={{ flex: 1, paddingLeft: 4, paddingRight: 6 }}><Lines text={it.text} /></View>
              <Text style={{ width: 32, textAlign: 'center' }}>{a?.answer === 'ja' ? '✓' : ''}</Text>
              <Text style={{ width: 32, textAlign: 'center', color: C.avvik }}>{a?.answer === 'nei' ? '✓' : ''}</Text>
              <View style={{ width: 180 }}><Lines text={a?.comment} /></View>
            </View>
          );
        })}
      </ContentPage>
    );
  }
  // Tabell: liggende når mange kolonner
  const rows = form.data.rows ?? [];
  const landscape = fields.length > 6;
  const wide = (f: { type: string; label: string }) => f.type === 'textarea' || /kommentar|plassering/i.test(f.label);
  return (
    <ContentPage data={data} landscape={landscape}>
      <Text style={s.h1}>{form.title}</Text>
      <View style={[s.th, { fontSize: 7 }]} fixed>
        <Text style={{ width: 22, paddingLeft: 3 }}>#</Text>
        {fields.map((f) => <Text key={f.key} style={{ flex: wide(f) ? 2 : 1, paddingHorizontal: 3 }}>{f.label}{f.unit ? ` (${f.unit})` : ''}</Text>)}
        <Text style={{ width: 62, paddingHorizontal: 3 }}>Status</Text>
      </View>
      {rows.map((r, i) => {
        const st = r.status ? STATUS_TXT[r.status] : null;
        const devNr = form.rowDeviations[r.id];
        return (
          <View key={r.id} style={[s.tr, { fontSize: 8 }, r.status === 'avvik' ? { backgroundColor: '#fdecea' } : i % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
            <Text style={{ width: 22, paddingLeft: 3, color: C.dim }}>{i + 1}</Text>
            {fields.map((f) => (
              <View key={f.key} style={{ flex: wide(f) ? 2 : 1, paddingHorizontal: 3 }}><Lines text={displayValue(f, r.values[f.key])} /></View>
            ))}
            <Text style={{ width: 62, paddingHorizontal: 3, color: st ? st[1] : C.dim }}>
              {st ? st[0] : ''}{devNr != null ? ` (nr. ${devNr})` : ''}
            </Text>
          </View>
        );
      })}
      <Text style={[s.small, { marginTop: 6 }]}>{rows.length} rader · «nr.» viser til avvikslogg</Text>
      {rows.some((r) => form.rowPhotos[r.id]?.length) && <Text style={s.h2} minPresenceAhead={120}>Bilder</Text>}
      {rows.map((r, i) => {
        const photos = form.rowPhotos[r.id];
        if (!photos?.length) return null;
        return (
          <View key={`p-${r.id}`} style={{ marginBottom: 10 }} wrap={false}>
            <Text style={{ fontWeight: 'bold' }}>Rad {i + 1}: {fields.map((f) => displayValue(f, r.values[f.key])).filter(Boolean).slice(0, 4).join(' · ')}</Text>
            <View style={s.photos}>
              {photos.map((p, j) => (
                <View key={j}>
                  <Image src={p.src} style={landscape ? [s.photo, { width: 300, height: 225 }] : s.photo} />
                  {p.caption && <Text style={s.small}>{p.caption}</Text>}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 5. avvikslogg og tiltaksplan

function DeviationCard({ dev, codeOf }: { dev: ReportDeviation; codeOf: (resultId: string | null) => string | null }) {
  const cat = categoryInfo(dev);
  const color = CAT_COLOR[cat.value] ?? C.dim;
  const kind = dev.kind === 'observasjon' ? 'Observasjon' : dev.kind === 'anbefaling' ? 'Anbefaling' : 'Avvik';
  const code = codeOf(dev.inspection_result_id);
  const lastAction = dev.actions[dev.actions.length - 1];
  return (
    <View style={[s.card, { borderLeftWidth: 4, borderLeftColor: color, marginBottom: 8 }]} wrap={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontWeight: 'bold' }}>{kind} nr. {nr(dev.number)}{code ? ` · kontrollpunkt ${code}` : ''}</Text>
        <Text style={[s.badge, { backgroundColor: color }]}>{cat.label}</Text>
      </View>
      <Text style={{ fontSize: 10, fontWeight: 'bold', marginBottom: 3 }}>{dev.title.replace(/\s*\n\s*/g, ' ')}</Text>
      <Lines text={dev.description} />
      {dev.action_text && (
        <View style={{ marginTop: 4, flexDirection: 'row' }}>
          <Text style={{ fontWeight: 'bold', width: 52 }}>Tiltak:</Text>
          <View style={{ flex: 1 }}><Lines text={dev.action_text} /></View>
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 5 }}>
        {([
          ['Status', statusLabel(dev.status)], ['Registrert', d(dev.created_at)], ['Utbedres innen', d(dev.due_date)],
          ['Ansvarlig', dev.responsibleName ?? dev.responsible_text], ['Plassering', dev.location],
          ['Kostnadsestimat', dev.cost_estimate != null ? fmtMoney(dev.cost_estimate) : null],
          ['Vedlegg', dev.formRow?.formTitle], ['Lukket', d(dev.closed_at)],
        ] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => (
          <View key={k} style={{ width: '33%', marginBottom: 3 }}>
            <Text style={s.small}>{k}</Text><Text>{v}</Text>
          </View>
        ))}
      </View>
      {dev.formRow && dev.formRow.values.length > 0 && (
        <Text style={s.small}>{dev.formRow.values.map(([k, v]) => `${k}: ${v}`).join(' · ')}</Text>
      )}
      {lastAction && (
        <Text style={[s.small, { marginTop: 3 }]}>Siste utbedring {d(lastAction.performedAt)} ({lastAction.by}){lastAction.comment ? `: ${lastAction.comment.replace(/\n/g, ' ')}` : ''}</Text>
      )}
      <Photos photos={[...dev.photos, ...dev.actions.flatMap((a) => a.photos)].slice(0, 8)} />
    </View>
  );
}

function DeviationLogPage({ data, codeOf }: { data: ReportData; codeOf: (id: string | null) => string | null }) {
  if (!data.deviations.length && !data.previousOpen.length) return null;
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Avvikslogg og tiltaksplan</Text>
      <Text style={[s.small, { marginBottom: 8 }]}>
        Eier av anlegget er ansvarlig for at avvik utbedres innen fristen. Haster (grad 3) skal utbedres omgående. Kontakt kontrollforetaket ved spørsmål.
      </Text>
      {data.deviations.map((dev) => <DeviationCard key={dev.id} dev={dev} codeOf={codeOf} />)}
      {data.previousOpen.length > 0 && (
        <>
          <Text style={s.h2} minPresenceAhead={80}>Åpne avvik fra tidligere kontroller</Text>
          {data.previousOpen.map((dev) => <DeviationCard key={dev.id} dev={dev} codeOf={() => null} />)}
        </>
      )}
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 6. utbedret

function ClosedPage({ data }: { data: ReportData }) {
  const list = data.recentlyClosed ?? [];
  if (!list.length) return null;
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Utbedret siden forrige kontroll</Text>
      <View style={s.th}>
        <Text style={{ width: 36, paddingLeft: 4 }}>Nr.</Text><Text style={{ flex: 1 }}>Avvik</Text>
        <Text style={{ flex: 1 }}>Hva er gjort</Text><Text style={{ width: 62 }}>Utbedret</Text><Text style={{ width: 80 }}>Av</Text>
      </View>
      {list.map((dev) => {
        const last = dev.actions[dev.actions.length - 1];
        return (
          <View key={dev.id} style={s.tr} wrap={false}>
            <Text style={{ width: 36, paddingLeft: 4 }}>{nr(dev.number)}</Text>
            <View style={{ flex: 1, paddingRight: 6 }}><Text>{dev.title}</Text><Text style={s.small}>{categoryInfo(dev).label}</Text></View>
            <View style={{ flex: 1, paddingRight: 6 }}><Lines text={last?.comment ?? '–'} /></View>
            <Text style={{ width: 62 }}>{d(dev.closed_at ?? last?.performedAt) ?? '–'}</Text>
            <Text style={{ width: 80 }}>{last?.by ?? '–'}</Text>
          </View>
        );
      })}
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 7. merknader og målinger

function NotesPage({ data, sections }: { data: ReportData; sections: NumberedSection[] }) {
  const notes = sections.flatMap((sec) => sec.items.filter((r) => r.comment?.trim()).map((r) => ({ code: r.code, text: r.item_text, comment: r.comment! })));
  const codeOf = new Map(sections.flatMap((sec) => sec.items.map((r) => [r.id, r.code] as const)));
  if (!notes.length && !data.measurements.length) return null;
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Merknader og målinger</Text>
      {notes.length > 0 && <>
        <Text style={s.h2}>Merknader til kontrollpunkter</Text>
        {notes.map((n) => (
          <View key={n.code} style={s.tr} wrap={false}>
            <Text style={{ width: 34, paddingLeft: 4, color: C.dim }}>{n.code}</Text>
            <View style={{ flex: 1 }}><Text style={s.small}>{n.text}</Text><Lines text={n.comment} /></View>
          </View>
        ))}
      </>}
      {data.measurements.length > 0 && <>
        <Text style={s.h2} minPresenceAhead={60}>Målinger</Text>
        <View style={s.th}>
          <Text style={{ width: 34, paddingLeft: 4 }}>Pkt.</Text><Text style={{ flex: 1 }}>Element</Text><Text style={{ flex: 1 }}>Type</Text>
          <Text style={{ width: 70 }}>Resultat</Text><Text style={{ width: 50 }}>Min</Text><Text style={{ width: 50 }}>Maks</Text>
        </View>
        {data.measurements.map((m) => (
          <View key={m.id} style={s.tr} wrap={false}>
            <Text style={{ width: 34, paddingLeft: 4, color: C.dim }}>{(m.inspection_result_id && codeOf.get(m.inspection_result_id)) || '–'}</Text>
            <Text style={{ flex: 1 }}>{m.element ?? ''}</Text><Text style={{ flex: 1 }}>{m.type ?? ''}</Text>
            <Text style={{ width: 70, fontWeight: 'bold' }}>{[m.result, m.unit].filter(Boolean).join(' ')}</Text>
            <Text style={{ width: 50 }}>{m.min_result ?? ''}</Text><Text style={{ width: 50 }}>{m.max_result ?? ''}</Text>
          </View>
        ))}
      </>}
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 8. erklæring

function SignaturePage({ data }: { data: ReportData }) {
  const k = data.inspection;
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Erklæring</Text>
      <View style={s.card} wrap={false}>
        <Lines text={k.declaration ?? `Kontrollen er utført i henhold til ${k.regulationLevel ?? 'gjeldende forskrifter og normer'}. Resultatet gjelder anlegget slik det var på kontrolltidspunktet.`} />
        <View style={{ flexDirection: 'row', marginTop: 40, gap: 30 }}>
          <View style={{ flex: 1, borderTopWidth: 0.75, borderTopColor: C.text, paddingTop: 4 }}>
            <Text>{personText(k.performedBy) ?? 'Kontrollør'}</Text>
            <Text style={s.small}>Kontrollør · {reportDate(data)}</Text>
          </View>
          <View style={{ flex: 1, borderTopWidth: 0.75, borderTopColor: C.text, paddingTop: 4 }}>
            <Text>{data.customer?.contactName ?? ' '}</Text>
            <Text style={s.small}>For oppdragsgiver (mottatt)</Text>
          </View>
        </View>
      </View>
    </ContentPage>
  );
}

function DocumentsPage({ data }: { data: ReportData }) {
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Dokumenter</Text>
      <Photos photos={data.documents} big />
    </ContentPage>
  );
}

export function ReportDocument({ data }: { data: ReportData }) {
  const sections = numbered(data);
  const codes = new Map(sections.flatMap((sec) => sec.items.map((r) => [r.id, r.code] as const)));
  const codeOf = (id: string | null) => (id ? codes.get(id) ?? null : null);
  return (
    <Document title={`Kontrollrapport ${reportNo(data)} – ${data.installation.name}`} author={data.org.name} creator="Internkontroll" language="nb">
      <CoverPage data={data} />
      <SummaryPage data={data} sections={sections} />
      <ChecklistPage data={data} sections={sections} />
      {data.forms.map((f, i) => <FormPage key={i} data={data} form={f} />)}
      <DeviationLogPage data={data} codeOf={codeOf} />
      <ClosedPage data={data} />
      <NotesPage data={data} sections={sections} />
      <SignaturePage data={data} />
      {data.documents.length > 0 && <DocumentsPage data={data} />}
    </Document>
  );
}
