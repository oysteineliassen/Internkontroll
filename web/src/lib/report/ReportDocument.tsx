import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import { categoryInfo, categoryOf, disciplineLabel, fmtMoney, statusLabel } from '../labels';
import { displayValue, fieldsOf } from '../forms';
import type { ReportData, ReportDeviation, ReportForm, ReportPerson, ReportPhoto } from './types';
import type { InspectionMeasurement } from '../types';

/*
 * Kontrollrapport – oppbygd som rapportene fra Norik:
 *   1. Forside (forsidebilde av bygget, type kontroll, kunde/bygg, kontrollør, kontrollnummer, logo)
 *   2. Opplysninger (oppdragsgiver, objekt, kontrollforetak, kontrollør, kontroll, sammendrag) – tomme felt utelates.
 *      Anleggsinformasjon er et eget vedlegg (trinn B).
 *   3. Oversikt (avvik per kategori, lukket/åpne)
 *   4. Avvik – ett per side
 *   5. Sjekkliste
 *   6. Vedlegg (skjema/tabell/sjekkliste – tomme utelates; brede tabeller liggende), opplastede bilder.
 *      Opplastede PDF-er flettes inn bakerst (generate.ts).
 * «UTKAST» på skrå over alle sider når kontrollen ikke er fullført.
 */

/** DejaVu Sans dekker æøå og tegn som Ω, ≥, ≤, °, Δ (standardfontene i PDF gjør ikke det). */
export function registerReportFonts(regular: string, bold: string) {
  Font.register({ family: 'DejaVu', fonts: [{ src: regular }, { src: bold, fontWeight: 'bold' }] });
  Font.registerHyphenationCallback((word) => [word]); // ikke del ord
}

const C = { primary: '#1b4f72', text: '#1f2933', dim: '#6b7280', line: '#d9dee3', soft: '#f2f5f8', row: '#f7f8fa', ok: '#2e7d32', avvik: '#c62828', ia: '#616161' };
const CAT_COLOR: Record<string, string> = { '3': '#c62828', '2': '#e65100', '1': '#b7950b', annet: '#616161', observasjon: '#1565c0', anbefaling: '#00796b' };

const s = StyleSheet.create({
  page: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, paddingTop: 96, paddingBottom: 50, paddingHorizontal: 40 },
  // Topptekst (sider etter forsiden): seksjonstittel + kunde/bygg til venstre, logo til høyre
  header: { position: 'absolute', top: 28, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerTitle: { fontSize: 22, color: C.text },
  headerSub: { fontSize: 8.5, color: C.dim, marginTop: 2 },
  logo: { maxHeight: 34, maxWidth: 150, objectFit: 'contain' },
  logoText: { fontSize: 12, fontWeight: 'bold', color: C.primary },
  // A4 = 841,89 pt høy; «bottom» virker ikke for faste elementer, derfor «top»
  footer: { position: 'absolute', top: 808, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: '#9aa1a9', borderTopWidth: 0.5, borderTopColor: C.line, paddingTop: 5 },
  watermark: { position: 'absolute', top: 360, left: 90, fontSize: 96, color: '#e53935', opacity: 0.35, transform: 'rotate(-40deg)' },
  // Forside
  coverPage: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, padding: 0 },
  coverImage: { width: '100%', height: 360, objectFit: 'cover' },
  coverBand: { width: '100%', height: 360, backgroundColor: C.primary, justifyContent: 'center', alignItems: 'center' },
  coverBody: { paddingHorizontal: 40, paddingTop: 70 },
  coverKicker: { fontSize: 17, color: '#9aa1a9' },
  coverTitle: { fontSize: 30, marginTop: 2 },
  coverPlace: { fontSize: 16, color: C.dim, marginTop: 14 },
  coverMeta: { marginTop: 50, borderTopWidth: 0.5, borderTopColor: C.line, borderStyle: 'dashed', paddingTop: 10, fontSize: 8.5, color: C.dim },
  coverLogo: { position: 'absolute', top: 750, left: 40, width: 180, height: 44, objectFit: 'contain', objectPosition: 'left' },
  // Innhold
  h2: { fontSize: 13, marginTop: 14, marginBottom: 4 },
  section: { borderBottomWidth: 0.5, borderBottomColor: C.line, paddingBottom: 3, marginTop: 14, marginBottom: 6, fontSize: 10 },
  kvRow: { flexDirection: 'row', marginBottom: 5 },
  kvKey: { width: 170, color: C.dim },
  kvVal: { flex: 1 },
  table: { borderTopWidth: 0.5, borderTopColor: C.line },
  th: { flexDirection: 'row', paddingVertical: 4, fontSize: 8, color: C.dim, borderBottomWidth: 0.5, borderBottomColor: C.line },
  tr: { flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: C.line },
  groupRow: { flexDirection: 'row', paddingVertical: 4, backgroundColor: C.soft, borderBottomWidth: 0.5, borderBottomColor: C.line },
  totalRow: { flexDirection: 'row', paddingVertical: 5, backgroundColor: '#dfe3e8', fontWeight: 'bold' },
  num: { width: 46, textAlign: 'center' },
  badge: { fontSize: 7.5, fontWeight: 'bold', color: '#fff', paddingVertical: 1.5, paddingHorizontal: 4, borderRadius: 2, alignSelf: 'flex-start' },
  small: { fontSize: 8, color: C.dim },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  photo: { width: 250, height: 188, objectFit: 'cover', borderRadius: 2 },
});

const d = (v: string | null | undefined) => (v ? dayjs(v).format('DD.MM.YYYY') : null);
const dt = (v: string | null | undefined) => (v ? dayjs(v).format('DD.MM.YYYY HH:mm') : null);
const nr = (n: number | null | undefined) => (n != null ? String(n) : 'Ny');
const RES = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia], ik: ['Ikke kontr.', C.dim] } as const;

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

/** Nøkkel/verdi-rad – utelates når verdien er tom (som i Norik). */
function KV({ k, v }: { k: string; v: string | number | null | undefined }) {
  if (v == null || String(v).trim() === '') return null;
  return (
    <View style={s.kvRow} wrap={false}>
      <Text style={s.kvKey}>{k}:</Text>
      <View style={s.kvVal}><Lines text={String(v)} /></View>
    </View>
  );
}

/** Seksjon som bare vises når minst én rad har verdi. */
function KVSection({ title, rows }: { title: string; rows: [string, string | number | null | undefined][] }) {
  const filled = rows.filter(([, v]) => v != null && String(v).trim() !== '');
  if (!filled.length) return null;
  // Korte seksjoner holdes samlet (ikke overskrift alene nederst på siden)
  return (
    <View wrap={filled.length > 12}>
      <Text style={s.section} minPresenceAhead={40}>{title}</Text>
      {filled.map(([k, v]) => <KV key={k} k={k} v={v} />)}
    </View>
  );
}

function Photos({ photos }: { photos: ReportPhoto[] }) {
  if (!photos.length) return null;
  return <View style={s.photos}>{photos.map((p, i) => <Image key={i} src={p.src} style={s.photo} />)}</View>;
}

const personLine = (p: ReportPerson | null) =>
  p ? [p.name, p.certificate, [p.phone && `Tlf: ${p.phone}`, p.email && `E-post: ${p.email}`].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : null;

/** Felles ramme for innholdssider: topptekst, bunntekst og evt. «UTKAST». */
function ContentPage({ data, title, children, landscape }: { data: ReportData; title: string; children: ReactNode; landscape?: boolean }) {
  const draft = data.inspection.status !== 'fullfort';
  return (
    <Page size="A4" orientation={landscape ? 'landscape' : 'portrait'} style={s.page}>
      <View style={s.header} fixed>
        <View>
          <Text style={s.headerTitle}>{title}</Text>
          <Text style={s.headerSub}>{data.customer?.name ?? ''}</Text>
          <Text style={s.headerSub}>{data.building?.name ?? ''}</Text>
        </View>
        {data.org.logo ? <Image src={data.org.logo} style={s.logo} /> : <Text style={s.logoText}>{data.org.name}</Text>}
      </View>
      <View style={landscape ? [s.footer, { top: 560 }] : s.footer} fixed>
        <Text>{dt(data.generatedAt)} · {data.org.name}</Text>
        <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
      </View>
      {children}
      {draft && <Text style={landscape ? [s.watermark, { top: 230, left: 200 }] : s.watermark} fixed>UTKAST</Text>}
    </Page>
  );
}

function CoverPage({ data }: { data: ReportData }) {
  const k = data.inspection;
  return (
    <Page size="A4" style={s.coverPage}>
      {data.cover
        ? <Image src={data.cover} style={s.coverImage} />
        : <View style={s.coverBand}><Text style={{ color: '#ffffff', fontSize: 22 }}>{data.org.name}</Text></View>}
      <View style={s.coverBody}>
        <Text style={s.coverKicker}>Kontrollrapport</Text>
        <Text style={s.coverTitle}>{k.title}</Text>
        <Text style={s.coverPlace}>{data.customer?.name ?? ''}</Text>
        <Text style={{ fontSize: 16, color: C.dim }}>{data.building?.name ?? ''}</Text>
        <View style={s.coverMeta}>
          {k.performedBy && <Text>Kontrollør: {personLine(k.performedBy)}</Text>}
          <Text style={{ marginTop: 6 }}>Kontrollnummer: {k.controlNumber} Id: {nr(k.number)}{d(k.completedAt ?? k.startedAt ?? k.plannedDate) ? ` · Dato: ${d(k.completedAt ?? k.startedAt ?? k.plannedDate)}` : ''}</Text>
        </View>
      </View>
      {data.org.logo
        ? <Image src={data.org.logo} style={s.coverLogo} />
        : <Text style={[s.logoText, { position: 'absolute', top: 770, left: 40 }]}>{data.org.name}</Text>}
      {k.status !== 'fullfort' && <Text style={s.watermark}>UTKAST</Text>}
    </Page>
  );
}

function InfoPage({ data }: { data: ReportData }) {
  const { customer: c, building: b, installation: i, org, inspection: k } = data;
  return (
    <ContentPage data={data} title="Opplysninger">
      <Text style={s.h2}>{placeTitle(data)}</Text>
      <KVSection title="Oppdragsgiver" rows={[
        ['Navn', c?.name], ['Org.nr', c?.orgNo], ['Adresse', c?.address],
        ['Kontaktperson', c?.contactName], ['Telefon', c?.contactPhone], ['E-post', c?.contactEmail],
      ]} />
      <KVSection title="Kontrollobjekt" rows={[['Bygg', b?.name], ['Adresse', b?.address], ['Postnr/sted', b?.postal], ['Gnr/bnr', b?.gnrBnr]]} />
      <KVSection title="Kontrollforetak" rows={[['Navn', org.name], ['Org.nr', org.orgNo], ['Adresse', org.address], ['Telefon', org.phone], ['E-post', org.email]]} />
      <KVSection title="Kontrollør" rows={[
        ['Navn', k.performedBy?.name], ['Sertifikat', k.performedBy?.certificate], ['E-post', k.performedBy?.email],
        ['Telefonnr', k.performedBy?.phone], ['Observatør', k.observer?.name],
      ]} />
      {/* Anleggsinformasjon kommer som eget vedlegg (trinn B), ikke her */}
      <KVSection title="Kontroll" rows={[
        ['Type kontroll', disciplineLabel(i.discipline)],
        ['Kontrollnummer', k.controlNumber], ['Id', nr(k.number)], ['Kontrolldato', d(k.completedAt ?? k.startedAt ?? k.plannedDate)],
        ['Referansenivå forskrift/norm', k.regulationLevel],
        ['Egenkontroll', k.isSelfCheck ? 'Ja' : null],
      ]} />
      <KVSection title="Sammendrag/konklusjon på kontrollen" rows={[
        ['Formål/hensikt', k.purpose], ['Konklusjon', k.conclusion], ['Tilstand', k.condition], ['Kommentar', k.comment],
      ]} />
      {k.declaration && (
        <View>
          <Text style={s.section} minPresenceAhead={40}>Kontrollerklæring</Text>
          <Lines text={k.declaration} />
        </View>
      )}
    </ContentPage>
  );
}

/** Oversikt: grad 3/2/1 og «Annet» (ikke gradert + observasjoner + anbefalinger). */
const CAT_COLS = [
  { value: '3', label: 'Haster', cats: ['3'] },
  { value: '2', label: 'Må utb.', cats: ['2'] },
  { value: '1', label: 'Bør utb.', cats: ['1'] },
  { value: 'annet', label: 'Annet', cats: ['annet', 'observasjon', 'anbefaling'] },
];

/** «Brannalarm, AutroSafe» – unngå å gjenta faget når anleggsnavnet allerede starter med det. */
const placeTitle = (data: ReportData) => {
  const fag = disciplineLabel(data.installation.discipline);
  return data.installation.name.toLowerCase().startsWith(fag.toLowerCase()) ? data.installation.name : `${fag}, ${data.installation.name}`;
};

function OverviewPage({ data }: { data: ReportData }) {
  const all = [...data.deviations, ...data.previousOpen];
  const count = (list: ReportDeviation[], cats: string[]) => list.filter((x) => cats.includes(categoryOf(x))).length;
  const closed = (list: ReportDeviation[]) => list.filter((x) => x.status === 'lukket').length;
  const open = (list: ReportDeviation[]) => list.length - closed(list);
  const counts = { ok: 0, avvik: 0, ia: 0, none: 0 };
  data.results.forEach((r) => { counts[r.result === 'ik' || !r.result ? 'none' : r.result]++; });
  const Row = ({ label, list, style, indent }: { label: string; list: ReportDeviation[]; style: Style; indent?: boolean }) => (
    <View style={style}>
      <Text style={{ flex: 1, paddingLeft: indent ? 10 : 4 }}>{label}</Text>
      {CAT_COLS.map((c) => <Text key={c.value} style={s.num}>{count(list, c.cats)}</Text>)}
      <Text style={s.num}>{closed(list)}</Text>
      <Text style={s.num}>{open(list)}</Text>
    </View>
  );
  return (
    <ContentPage data={data} title="Oversikt">
      <Text style={s.h2}>Avvik</Text>
      <View style={s.table}>
        <View style={s.th}>
          <Text style={{ flex: 1, paddingLeft: 4 }} />
          {CAT_COLS.map((c) => <Text key={c.value} style={[s.num, { color: CAT_COLOR[c.value] }]}>{c.label}</Text>)}
          <Text style={s.num}>Lukket</Text>
          <Text style={s.num}>Åpne</Text>
        </View>
        <Row label={disciplineLabel(data.installation.discipline)} list={all} style={s.groupRow} />
        <Row label={data.installation.name} list={all} style={s.tr} indent />
        <Row label="Totalt antall avvik" list={all} style={s.totalRow} />
      </View>
      <Text style={[s.small, { marginTop: 6 }]}>
        Haster = grad 3 · Må utb. = må utbedres (grad 2) · Bør utb. = bør utbedres (grad 1) · Annet = ikke gradert, observasjoner og anbefalinger
      </Text>
      {data.previousOpen.length > 0 && (
        <Text style={[s.small, { marginTop: 4 }]}>
          Inkluderer {data.previousOpen.length} åpne avvik fra tidligere kontroller.
        </Text>
      )}
      <Text style={s.h2}>Sjekkliste</Text>
      <View style={s.table}>
        <View style={s.th}>
          <Text style={{ flex: 1, paddingLeft: 4 }}>Sjekkpunkter</Text>
          <Text style={s.num}>OK</Text><Text style={s.num}>Avvik</Text><Text style={s.num}>IA</Text><Text style={s.num}>Ikke kontr./besvart</Text>
        </View>
        <View style={s.tr}>
          <Text style={{ flex: 1, paddingLeft: 4 }}>{data.installation.name}</Text>
          <Text style={s.num}>{counts.ok}</Text><Text style={s.num}>{counts.avvik}</Text><Text style={s.num}>{counts.ia}</Text><Text style={s.num}>{counts.none}</Text>
        </View>
      </View>
    </ContentPage>
  );
}

function DeviationPage({ data, dev, previous }: { data: ReportData; dev: ReportDeviation; previous?: boolean }) {
  const cat = categoryInfo(dev);
  const kindTitle = dev.kind === 'observasjon' ? 'Observasjon' : dev.kind === 'anbefaling' ? 'Anbefaling' : 'Avvik';
  return (
    <ContentPage data={data} title={kindTitle}>
      <Text style={s.h2}>{placeTitle(data)}</Text>
      {previous && <Text style={[s.small, { marginBottom: 6 }]}>Åpent avvik fra tidligere kontroll (registrert {d(dev.created_at)})</Text>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 }}>
        <Text>Id: {nr(dev.number)}</Text>
        <Text style={[s.badge, { backgroundColor: CAT_COLOR[cat.value] }]}>{cat.label}</Text>
      </View>
      <Text style={{ fontSize: 11, fontWeight: 'bold', marginBottom: 4 }}>{dev.title.replace(/\s*\n\s*/g, ' ')}</Text>
      <Lines text={dev.description} />
      <View style={{ marginTop: 8 }}>
        <KV k="Status" v={statusLabel(dev.status)} />
        <KV k="Frist" v={d(dev.due_date)} />
        <KV k="Ansvarlig" v={dev.responsibleName ?? dev.responsible_text} />
        <KV k="Kostnadsestimat" v={dev.cost_estimate != null ? fmtMoney(dev.cost_estimate) : null} />
        <KV k="Lokasjon" v={dev.location} />
        <KV k="Sjekkpunkt" v={dev.fromCheckpoint} />
        <KV k="Vedlegg" v={dev.formRow?.formTitle} />
        {dev.formRow?.values.map(([k, v]) => <KV key={k} k={k} v={v} />)}
        <KV k="Registrert" v={d(dev.created_at)} />
        <KV k="Lukket" v={d(dev.closed_at)} />
      </View>
      {dev.action_text && (
        <View style={{ marginTop: 6 }}>
          <Text style={{ fontWeight: 'bold' }}>Tiltak</Text>
          <Lines text={dev.action_text} />
        </View>
      )}
      <Photos photos={dev.photos} />
      {dev.actions.length > 0 && <Text style={s.section}>Utbedringer</Text>}
      {dev.actions.map((a, i) => (
        <View key={i} style={{ marginBottom: 8 }} wrap={false}>
          <Text style={s.small}>{dt(a.performedAt)} · {a.by}{a.newStatus ? ` · status → ${statusLabel(a.newStatus)}` : ''}</Text>
          <Lines text={a.comment} />
          <Photos photos={a.photos} />
        </View>
      ))}
    </ContentPage>
  );
}

function ChecklistPage({ data }: { data: ReportData }) {
  let lastSection: string | null = null;
  return (
    <ContentPage data={data} title="Sjekkliste">
      <Text style={s.h2}>{placeTitle(data)}</Text>
      <View style={s.th} fixed>
        <Text style={{ flex: 1, paddingLeft: 4 }}>Prosedyre</Text>
        <Text style={{ width: 110 }}>Måling</Text>
        <Text style={{ width: 50, textAlign: 'right', paddingRight: 4 }}>Status</Text>
      </View>
      {data.results.map((r, idx) => {
        const header = r.section && r.section !== lastSection ? r.section : null;
        lastSection = r.section;
        const res = r.result ? RES[r.result] : null;
        const meas = r.measurement_type === 'none' ? null
          : r.measurement_type === 'number'
            ? (r.measured_value != null ? `${String(r.measured_value).replace('.', ',')} ${r.measurement_unit ?? ''}` : null)
            : r.measured_text;
        const lim = [r.limit_min != null ? `≥ ${r.limit_min}` : null, r.limit_max != null ? `≤ ${r.limit_max}` : null].filter(Boolean).join(', ');
        return (
          <View key={r.id}>
            {header && <Text style={[s.groupRow, { paddingLeft: 4 }]} minPresenceAhead={40}>{header}</Text>}
            <View style={[s.tr, idx % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
              <View style={{ flex: 1, paddingLeft: 4, paddingRight: 6 }}>
                <Lines text={r.item_text} />
                {r.regulation_ref && <Text style={s.small}>{r.regulation_ref}</Text>}
                {r.comment && <Lines text={`Kommentar: ${r.comment}`} style={s.small} />}
                {r.deviationNumbers.length > 0 && <Text style={[s.small, { fontStyle: 'normal' }]}>Avvik id: {r.deviationNumbers.join(', ')}</Text>}
                {data.measurements.filter((m) => m.inspection_result_id === r.id).map((m) => (
                  <Text key={m.id} style={[s.small, { fontStyle: 'normal' }]}>Måling: {measLine(m)}</Text>
                ))}
              </View>
              <View style={{ width: 110 }}>
                {meas && <Text>{meas}</Text>}
                {meas && lim && <Text style={s.small}>krav {lim}</Text>}
              </View>
              <Text style={{ width: 50, textAlign: 'right', paddingRight: 4, color: res ? res[1] : C.dim, fontWeight: res?.[0] === 'Avvik' ? 'bold' : 'normal' }}>
                {res ? res[0] : '–'}
              </Text>
            </View>
          </View>
        );
      })}
      {data.measurements.some((m) => !m.inspection_result_id) && (
        <View style={{ marginTop: 8 }} wrap={false}>
          <Text style={[s.groupRow, { paddingLeft: 4 }]}>Målinger</Text>
          {data.measurements.filter((m) => !m.inspection_result_id).map((m) => (
            <Text key={m.id} style={{ paddingLeft: 4, paddingVertical: 2 }}>{measLine(m)}</Text>
          ))}
        </View>
      )}
      <Text style={[s.small, { marginTop: 10 }]}>OK = i orden · Avvik = mangel registrert · IA = ikke aktuelt · Ikke kontr. = ikke kontrollert</Text>
    </ContentPage>
  );
}

const STATUS_TXT: Record<string, [string, string]> = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia] };

function FormPage({ data, form }: { data: ReportData; form: ReportForm }) {
  const fields = fieldsOf(form.kind, form.definition);
  if (form.kind === 'fields') {
    return (
      <ContentPage data={data} title={form.title}>
        <Text style={s.h2}>{placeTitle(data)}</Text>
        <Text style={s.section}>{form.title.toUpperCase()}</Text>
        {fields.map((f) => <KV key={f.key} k={f.label} v={displayValue(f, form.data.values?.[f.key])} />)}
      </ContentPage>
    );
  }
  if (form.kind === 'checklist') {
    return (
      <ContentPage data={data} title={form.title}>
        <Text style={s.h2}>{placeTitle(data)}</Text>
        <View style={s.th}>
          <Text style={{ flex: 1, paddingLeft: 4 }}>Sjekkpunkt</Text><Text style={{ width: 32, textAlign: 'center' }}>Ja</Text>
          <Text style={{ width: 32, textAlign: 'center' }}>Nei</Text><Text style={{ width: 180 }}>Kommentar</Text>
        </View>
        {(form.definition.items ?? []).map((it, i) => {
          const a = form.data.answers?.[it.key];
          return (
            <View key={it.key} style={[s.tr, i % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
              <View style={{ flex: 1, paddingLeft: 4, paddingRight: 6 }}><Lines text={it.text} /></View>
              <Text style={{ width: 32, textAlign: 'center' }}>{a?.answer === 'ja' ? 'X' : ''}</Text>
              <Text style={{ width: 32, textAlign: 'center', color: C.avvik }}>{a?.answer === 'nei' ? 'X' : ''}</Text>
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
  return (
    <ContentPage data={data} title={form.title} landscape={landscape}>
      <Text style={s.h2}>{placeTitle(data)}</Text>
      <View style={[s.th, { fontSize: 7.5 }]} fixed>
        {fields.map((f) => <Text key={f.key} style={{ flex: f.type === 'textarea' || /kommentar|plassering/i.test(f.label) ? 2 : 1, paddingHorizontal: 3 }}>{f.label}{f.unit ? ` (${f.unit})` : ''}</Text>)}
        <Text style={{ width: 62, paddingHorizontal: 3 }}>Status</Text>
      </View>
      {rows.map((r, i) => {
        const st = r.status ? STATUS_TXT[r.status] : null;
        const devNr = form.rowDeviations[r.id];
        return (
          <View key={r.id} style={[s.tr, { fontSize: 8 }, i % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
            {fields.map((f) => (
              <View key={f.key} style={{ flex: f.type === 'textarea' || /kommentar|plassering/i.test(f.label) ? 2 : 1, paddingHorizontal: 3 }}>
                <Lines text={displayValue(f, r.values[f.key])} />
              </View>
            ))}
            <Text style={{ width: 62, paddingHorizontal: 3, color: st ? st[1] : C.dim }}>
              {st ? st[0] : ''}{devNr != null ? ` ${devNr}` : ''}
            </Text>
          </View>
        );
      })}
      <Text style={[s.small, { marginTop: 6 }]}>{rows.length} rader · status med tall viser til avvikets id</Text>
      {rows.some((r) => form.rowPhotos[r.id]?.length) && <Text style={s.section} minPresenceAhead={120}>Bilder</Text>}
      {rows.map((r, i) => {
        const photos = form.rowPhotos[r.id];
        if (!photos?.length) return null;
        return (
          <View key={`p-${r.id}`} style={{ marginBottom: 10 }} wrap={false}>
            <Text style={{ fontWeight: 'bold' }}>{i + 1}. {fields.map((f) => displayValue(f, r.values[f.key])).filter(Boolean).slice(0, 4).join(' · ')}</Text>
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

function DocumentsPage({ data }: { data: ReportData }) {
  return (
    <ContentPage data={data} title="Dokumenter">
      <Text style={s.h2}>{placeTitle(data)}</Text>
      <Photos photos={data.documents} />
    </ContentPage>
  );
}

export function ReportDocument({ data }: { data: ReportData }) {
  return (
    <Document title={`Kontrollrapport ${data.inspection.controlNumber} – ${data.installation.name}`} author={data.org.name} creator="Internkontroll" language="nb">
      <CoverPage data={data} />
      <InfoPage data={data} />
      <OverviewPage data={data} />
      {data.deviations.map((dev) => <DeviationPage key={dev.id} data={data} dev={dev} />)}
      {data.previousOpen.map((dev) => <DeviationPage key={dev.id} data={data} dev={dev} previous />)}
      <ChecklistPage data={data} />
      {data.forms.map((f, i) => <FormPage key={i} data={data} form={f} />)}
      {data.documents.length > 0 && <DocumentsPage data={data} />}
    </Document>
  );
}
