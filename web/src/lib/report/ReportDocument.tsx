import { Document, Font, Image, Link, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
import { boilerInfo, expectedText } from '../elkjel';
import type { Style } from '@react-pdf/types';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import { categoryInfo, categoryOf, disciplineLabel, fmtMoney, gradeInfo, intervalLabel, statusLabel } from '../labels';
import { asDetectors, columnOrder, displayValue, fieldsOf, statusLabels } from '../forms';
import { coverage, detectorIdentity, sortDetectors } from '../detectors';
import { Q_MARK_PATH } from './qmark';
import { batteryCalc, fmtAh, lineKindFor, linesText, type MultiValue, parseCapacityAh, readMulti, withUnit } from '../multiValue';
import type { ReportData, ReportDeviation, ReportForm, ReportPerson, ReportPhoto } from './types';
import type { InspectionMeasurement } from '../types';

/*
 * Kontrollrapport (eget oppsett):
 *   1. Forside – forsidebilde, fag, faktapanel (kunde, adresse, dato, rapportnr, kontrollør)
 *   2. Sammendrag – resultat og konklusjon, parter, kontrollgrunnlag, tabell per sjekklisteavsnitt,
 *      avvik per kategori
 *   3. Avvikslogg og tiltaksplan – ett kort per avvik med bilder; deretter åpne avvik fra tidligere kontroller
 *   4. Sjekkliste – nummererte kontrollpunkter (1.1, 1.2 …) med resultat, merknad, målinger og avvikshenvisning
 *   5. Vedlegg (skjema/tabell/sjekkliste – tomme utelates; brede tabeller liggende)
 *   6. Utbedret siden forrige kontroll
 *   7. Merknader og målinger
 *   8. Dokumenter (opplastede bilder). Opplastede PDF-er flettes inn bakerst (generate.ts).
 * «UTKAST»-etikett i toppteksten på hver side når kontrollen ikke er fullført.
 */

/** DejaVu Sans dekker æøå og tegn som Ω, ≥, ≤, °, Δ (standardfontene i PDF gjør ikke det). */
export function registerReportFonts(regular: string, bold: string) {
  Font.register({ family: 'DejaVu', fonts: [{ src: regular }, { src: bold, fontWeight: 'bold' }] });
  Font.registerHyphenationCallback((word) => [word]); // ikke del ord
}

// Farger fra profilen: marineblå hovedfarge og rød aksent
const C = {
  navy: '#2B2D42', accent: '#eb1846', text: '#221F22', dim: '#6b6b72', line: '#e2e2e6', soft: '#f1f1f3', row: '#fafafa',
  ok: '#2e7d32', avvik: '#c62828', ia: '#616161', ik: '#b9770e',
};
const CAT_COLOR: Record<string, string> = { '3': '#c62828', '2': '#e65100', '1': '#b7950b', annet: '#616161', observasjon: '#1565c0', anbefaling: '#00796b' };
const RES: Record<string, [string, string]> = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['Ikke aktuelt', C.ia], ik: ['Ikke kontrollert', C.ik] };
const NOT_ANSWERED: [string, string] = ['Ikke besvart', '#98a2b3'];

const s = StyleSheet.create({
  page: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, paddingTop: 88, paddingBottom: 54, paddingHorizontal: 40 },
  // Topptekst: firma til venstre, rapport/kunde i midten, nr/dato til høyre
  header: { position: 'absolute', top: 24, left: 40, right: 40, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.75, borderBottomColor: C.line, paddingBottom: 8 },
  logo: { maxHeight: 30, maxWidth: 120, objectFit: 'contain' },
  logoText: { fontSize: 11, fontWeight: 'bold', color: C.navy },
  headerMid: { flex: 1, paddingHorizontal: 14 },
  headerTitle: { fontSize: 10, fontWeight: 'bold', color: C.navy },
  headerSub: { fontSize: 7.5, color: C.dim, marginTop: 1 },
  headerRight: { fontSize: 7.5, color: C.dim, textAlign: 'right' },
  // A4 = 841,89 pt høy; «bottom» virker ikke for faste elementer, derfor «top»
  footer: { position: 'absolute', top: 806, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#98a2b3' },
  draftTag: { fontSize: 8, fontWeight: 'bold', color: '#ffffff', backgroundColor: C.accent, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 2, alignSelf: 'flex-end', marginBottom: 3 },
  // Forside
  coverPage: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, padding: 0 },
  coverKicker: { fontSize: 9.5, color: '#F4708C', letterSpacing: 2 },
  coverTitle: { fontSize: 26, color: '#ffffff', fontWeight: 'bold', marginTop: 4 },
  coverSub: { fontSize: 12, color: '#c9c9cf', marginTop: 4 },
  coverFacts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 26, marginHorizontal: 40 },
  fact: { width: '50%', paddingVertical: 10, paddingRight: 14, borderBottomWidth: 0.5, borderBottomColor: C.line },
  factLabel: { fontSize: 7.5, color: C.accent, letterSpacing: 0.8 },
  factValue: { fontSize: 11, marginTop: 2 },
  // Innhold
  h1: { fontSize: 15, fontWeight: 'bold', color: C.navy, marginBottom: 10, borderLeftWidth: 3, borderLeftColor: C.accent, paddingLeft: 7 },
  h2: { fontSize: 10.5, fontWeight: 'bold', color: C.navy, marginTop: 12, marginBottom: 5 },
  card: { borderWidth: 0.75, borderColor: C.line, borderRadius: 3, padding: 8 },
  kvRow: { flexDirection: 'row', marginBottom: 2 },
  kvKey: { width: 110, color: C.dim },
  kvVal: { flex: 1 },
  th: { flexDirection: 'row', paddingVertical: 4, fontSize: 7.5, color: '#ffffff', backgroundColor: C.navy },
  tr: { flexDirection: 'row', paddingVertical: 3.5, borderBottomWidth: 0.5, borderBottomColor: C.line },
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

/** Måleverdi som tekst: flere verdier som «Batteri 1: 13,8 V · Batteri 2: 13,7 V», ellers verdi + enhet. */
const measValue = (m: InspectionMeasurement) => {
  const mv = readMulti(m.result_values);
  return mv ? linesText(mv.lines, m.unit) || '–' : withUnit(m.result, m.unit) || '–';
};
/** «Krav C20 > 6 Ah (NS 3960), installert 7,5 Ah – OK» for strømtrekk, ellers null. */
const batteryLine = (mv: MultiValue | null, unit: string | null, text: string, capacity: number | null) => {
  if (!mv || lineKindFor(text) !== 'current') return null;
  const c = batteryCalc(mv, unit, capacity);
  if (!c) return null;
  return `Batterikapasitet etter NS 3960 (${c.hours} t): krav C20 > ${fmtAh(c.required)}`
    + (c.capacity != null ? `, installert ${fmtAh(c.capacity)} – ${c.ok ? 'OK' : 'for lite'}` : '')
    + (c.i2FromI1 ? ' (alarm ikke målt, regnet som hvile)' : '');
};

/** «Forventet ca. 10,6 Ω per element (…)» for elementmotstand, ellers null. */
const elementLine = (mv: MultiValue | null, text: string, data: ReportData) => {
  const b = mv && lineKindFor(text) === 'element' ? boilerInfo(data.forms) : null;
  return b ? expectedText(b, !!mv!.connected) : null;
};

/** Batterikapasitet (Ah) fra vedlegget «Brannalarmsentral» (f.eks. «12V/7,5Ah»). */
const capacityOf = (data: ReportData) =>
  data.forms.map((f) => (f.kind === 'fields' ? parseCapacityAh(f.data?.values?.batterikapasitet ?? null) : null)).find((x) => x != null) ?? null;

/** «Sentral · Spenning: 230 V (min 207, maks 253)» */
const measLine = (m: InspectionMeasurement) => {
  const what = [m.element, m.type].filter(Boolean).join(' · ');
  const lim = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  const val = measValue(m);
  return `${what ? `${what}: ` : ''}${val}${lim ? ` (${lim})` : ''}`;
};

/** Fritekst med linjeskift: én <Text> per linje (react-pdf feiler på «\n» med egendefinert font). */
function Lines({ text, style }: { text: string | null | undefined; style?: Style | Style[] }) {
  if (!text) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // Lange ord med skråstrek («Branndører/holdemagneter») kan brytes etter skråstreken i stedet for å flyte inn i neste kolonne
  return <View>{lines.map((l, i) => <Text key={i} style={style}>{l === '' ? ' ' : l.replace(/\//g, '/\u200B')}</Text>)}</View>;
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
    <View style={[s.card, { fontSize: 8.5 }, style ?? {}]} wrap={false}>
      <Text style={{ fontWeight: 'bold', color: C.navy, marginBottom: 5 }}>{title}</Text>
      {rows.map(([k, v]) => <KV key={k} k={k} v={v} w={86} />)}
    </View>
  );
}

function Photos({ photos, big }: { photos: ReportPhoto[]; big?: boolean }) {
  if (!photos.length) return null;
  return <View style={s.photos}>{photos.map((p, i) => <Image key={i} src={p.src} style={big ? s.photo : s.thumb} />)}</View>;
}

const personText = (p: ReportPerson | null) => (p ? [p.name, p.certificate].filter((x): x is string => !!x) : null);

/** Felles ramme for innholdssider: topptekst, bunntekst og evt. «UTKAST». */
function ContentPage({ data, children, landscape }: { data: ReportData; children: ReactNode; landscape?: boolean }) {
  const draft = data.inspection.status !== 'fullfort';
  return (
    <Page size="A4" orientation={landscape ? 'landscape' : 'portrait'} style={s.page}>
      <View style={s.header} fixed>
        {data.org.logo ? <Image src={data.org.logo} style={s.logo} /> : <Text style={s.logoText}>{data.org.name}</Text>}
        <View style={s.headerMid}>
          <Text style={s.headerTitle}>Kontrollrapport – {disciplineLabel(data.installation.discipline)}</Text>
          <Text style={s.headerSub}>{[data.customer?.name, data.building?.name].filter(Boolean).join(' · ')}</Text>
        </View>
        <View>
          {draft && <Text style={s.draftTag}>UTKAST</Text>}
          <Text style={s.headerRight}>Rapportnr. {reportNo(data)}</Text>
          <Text style={s.headerRight}>Dato {reportDate(data)}</Text>
        </View>
      </View>
      <View style={landscape ? [s.footer, { top: 560 }] : s.footer} fixed>
        <Text>{[data.org.name, data.org.orgNo && `Org.nr. ${data.org.orgNo}`, data.org.phone].filter(Boolean).join(' · ')}</Text>
        <Text render={({ pageNumber, totalPages }) => `Side ${pageNumber} av ${totalPages}`} />
      </View>
      {children}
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
  const fag = disciplineLabel(data.installation.discipline);
  const clean = (v: string | null | undefined) => (v ?? '').replace(/\s+,/g, ',').trim();
  const address = [clean(data.building?.address), clean(data.building?.postal)].filter(Boolean).join(', ');
  // Tittel = faget. «Type kontroll» bare når kontrollen har et annet navn enn faget,
  // og «Anlegg» bare når navnet sier mer enn faget (f.eks. «Brannalarm, AutroSafe»).
  const norm = (v: string | null | undefined) => (v ?? '').toLowerCase().replace(/anlegg$/, '').replace(/[^a-zæøå0-9]/g, '');
  const sameAsFag = (v: string | null | undefined) => !v?.trim() || norm(v) === norm(fag);
  const facts: [string, string | string[] | null | undefined][] = [
    ['KONTROLLOBJEKT', clean(data.building?.name) || address],
    ['LEIETAKER', data.tenant ? [data.tenant.name, data.tenant.area].filter(Boolean).join(', ') + (data.tenant.withCommon ? ' (med fellesareal)' : '') : null],
    ['TYPE KONTROLL', sameAsFag(k.title) ? null : k.title],
    ['ADRESSE', clean(data.building?.name) ? address : null],
    ['KUNDE', data.customer?.name],
    ['ANLEGG', sameAsFag(data.installation.name) ? null : data.installation.name],
    ['KONTROLLDATO', reportDate(data)],
    ['RAPPORTNUMMER', reportNo(data)],
    ['PROSJEKTNUMMER', k.projectNumber],
    ['KONTROLLØR', personText(k.performedBy)],
  ];
  // Forside «10b»: lys og luftig, logo øverst, stor tittel, innrammet bilde og en stor grå Q nederst til høyre
  const kicker = `KONTROLLRAPPORT${data.tenant ? ' · LEIETAKER' : ''}${k.isSelfCheck ? ' · EGENKONTROLL' : ''}${k.status !== 'fullfort' ? '   ·   UTKAST' : ''}`;
  return (
    <Page size="A4" style={s.coverPage}>
      <Svg viewBox="0 0 100 100" style={{ position: 'absolute', width: 440, height: 440, right: -50, bottom: -40 }}>
        <Path d={Q_MARK_PATH} fill={C.soft} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 36, marginHorizontal: 40 }}>
        <View>{data.org.logo ? <Image src={data.org.logo} style={{ width: 150, height: 38, objectFit: 'contain', objectPosition: 'left' }} /> : <Text style={s.logoText}>{data.org.name}</Text>}</View>
        <View>{[data.org.address, data.org.phone, data.org.email].filter(Boolean).map((v) => <Text key={v} style={[s.small, { textAlign: 'right' }]}>{v}</Text>)}</View>
      </View>
      <View style={{ marginTop: 44, marginHorizontal: 40 }}>
        <Text style={[s.coverKicker, { color: C.accent }]}>{kicker}</Text>
        <Text style={[s.coverTitle, { color: C.navy, fontSize: 30 }]}>{fag}</Text>
        <View style={{ width: 46, height: 4, backgroundColor: C.accent, marginTop: 12 }} />
      </View>
      {data.cover ? <Image src={data.cover} style={{ height: 300, objectFit: 'cover', marginTop: 24, marginHorizontal: 40, borderRadius: 2 }} /> : null}
      <View style={[s.coverFacts, { marginTop: 16 }]}>
        {facts.filter(([, v]) => v).map(([label, v]) => (
          <View key={label} style={s.fact}>
            <Text style={s.factLabel}>{label}</Text>
            {(Array.isArray(v) ? v : [v]).map((line, i) => <Text key={i} style={s.factValue}>{line}</Text>)}
          </View>
        ))}
      </View>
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

/** Avsnitt som vises enkeltvis i sammendraget: har avvik, ikke kontrollerte eller ubesvarte punkter. */
const needsAttention = (sec: NumberedSection) => sec.items.some((r) => !r.result || r.result === 'avvik' || r.result === 'ik');

function SummaryPage({ data, sections }: { data: ReportData; sections: NumberedSection[] }) {
  const { customer: c, building: b, inspection: k } = data;
  // Åpent ved rapportdato = status «åpen». «Utbedret» er et funn ved kontrollen, men ikke lenger åpent.
  const isOpen = (x: ReportDeviation) => x.status === 'apen';
  const fixedNow = [...data.deviations, ...data.previousOpen].filter((x) => x.kind === 'avvik' && x.status === 'utbedret').length;
  const newOpen = data.deviations.filter(isOpen);
  const carried = data.previousOpen.filter(isOpen);
  const open = [...newOpen, ...carried];
  const count = (list: ReportDeviation[], cats: string[]) => list.filter((x) => cats.includes(categoryOf(x))).length;
  const resCount = (items: NumberedSection['items'], v: string | null) => items.filter((r) => (v === null ? !r.result : r.result === v)).length;
  const allItems = sections.flatMap((sec) => sec.items);
  const tally = { ok: resCount(allItems, 'ok'), avvik: resCount(allItems, 'avvik'), ia: resCount(allItems, 'ia'), ik: resCount(allItems, 'ik'), none: resCount(allItems, null) };
  const answered = allItems.length - tally.none;

  // Linje 1: status på denne kontrollen (hva er kontrollert)
  const ctrl: [string, string, string] = allItems.length === 0 ? ['Ingen kontrollpunkter', 'Kontrollen har ingen sjekkliste.', C.dim]
    : answered === 0 ? ['Ikke gjennomført', `Ingen av ${allItems.length} kontrollpunkter er besvart.`, C.dim]
      : tally.none > 0 ? ['Delvis gjennomført', `${answered} av ${allItems.length} kontrollpunkter besvart.`, C.ik]
        : ['Gjennomført', `Alle ${allItems.length} kontrollpunkter er besvart.`, C.ok];
  const ctrlParts = [tally.ok && `${tally.ok} OK`, tally.avvik && `${tally.avvik} avvik`, tally.ia && `${tally.ia} ikke aktuelt`,
    tally.ik && `${tally.ik} ikke kontrollert`, tally.none && `${tally.none} ikke besvart`].filter(Boolean).join(' · ');
  // Linje 2: åpne avvik som må følges opp (nye og overført fra tidligere)
  const isAvvik = (x: ReportDeviation) => x.kind === 'avvik';
  const openAvvik = open.filter(isAvvik);
  const otherOpen = open.length - openAvvik.length;
  const severe = openAvvik.filter((x) => x.severity === 3).length;
  const devColor = severe ? C.avvik : openAvvik.length ? '#e65100' : C.ok;
  const devTitle = openAvvik.length === 0 ? 'Ingen åpne avvik' : `${openAvvik.length} åpne avvik å følge opp${severe ? ` – ${severe} haster` : ''}`;
  const grades = CAT_COLS.slice(0, 3).map((cc) => [cc.label, count(openAvvik, cc.cats)] as const).filter(([, n]) => n > 0)
    .map(([l, n]) => `${l} ${n}`).join(' · ');
  const ungraded = openAvvik.filter((x) => x.severity == null).length;
  const devText = openAvvik.length === 0 && otherOpen === 0 ? 'Ingen avvik krever oppfølging.'
    : [
      `${newOpen.filter(isAvvik).length} nye fra denne kontrollen · ${carried.filter(isAvvik).length} overført fra tidligere kontroller.`,
      [grades, ungraded && `ikke gradert ${ungraded}`].filter(Boolean).join(' · ') + '.',
      fixedNow ? `${fixedNow} utbedret, venter på kontroll.` : '',
      otherOpen ? `I tillegg ${otherOpen} anbefaling${otherOpen === 1 ? '' : 'er'}/observasjon${otherOpen === 1 ? '' : 'er'}.` : '',
    ].filter(Boolean).join(' ');
  // Det viktigste å følge opp: åpne avvik, mest alvorlige først (maks 3), med lenke til kortet
  const priority = byPriority(openAvvik).slice(0, 3);
  const sevWord = (x: ReportDeviation) => gradeInfo(x.grade_code)?.label ?? (x.severity === 3 ? 'Haster' : x.severity === 2 ? 'Må utbedres' : x.severity === 1 ? 'Bør utbedres' : 'Avvik');
  // Gjenstår å kontrollere: ikke kontrollert og ikke besvart
  const remaining = allItems.filter((r) => !r.result || r.result === 'ik');

  const StatusLine = ({ label, title, text, color }: { label: string; title: string; text: string; color: string }) => (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: C.line }}>
      <Text style={{ width: 92, fontSize: 7.5, color: C.dim, paddingTop: 2 }}>{label}</Text>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, marginTop: 3, marginRight: 7 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 10.5, fontWeight: 'bold', color }}>{title}</Text>
        <Text>{text}</Text>
      </View>
    </View>
  );

  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Sammendrag</Text>
      <View style={s.card} wrap={false}>
        {/* Når alle punkter er besvart, trengs ikke linjen («Gjennomført») */}
        {(!data.tenant || allItems.length > 0) && (allItems.length === 0 || tally.none > 0) && <StatusLine label="DENNE KONTROLLEN" title={ctrl[0]} text={[ctrl[1], ctrlParts].filter(Boolean).join(' ')} color={ctrl[2]} />}
        <StatusLine label="ÅPNE AVVIK" title={devTitle} text={devText} color={devColor} />
        {data.carryover && data.carryover.total > 0 && (() => {
          const co = data.carryover;
          const unanswered = co.total - co.checkedNow - co.stillNot;
          return <StatusLine label="FORRIGE KONTROLL" color={co.stillNot ? C.avvik : unanswered ? C.ik : C.ok}
            title={`Ikke kontrollert sist (${d(co.previousDate)}): ${co.total} punkt${co.total === 1 ? '' : 'er'}`}
            text={[`Kontrollert nå: ${co.checkedNow}`, co.stillNot && `fortsatt ikke kontrollert: ${co.stillNot}`, unanswered && `ikke besvart: ${unanswered}`]
              .filter(Boolean).join(' · ') + '.'} />;
        })()}
        {priority.length > 0 && (
          <View style={{ paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: C.line }}>
            <Text style={{ fontSize: 7.5, color: C.dim, marginBottom: 3 }}>FØLG OPP FØRST</Text>
            {priority.map((x) => (
              <Link key={x.id} src={`#avvik-${x.id}`} style={{ textDecoration: 'none', color: C.text }}>
                <Text style={{ marginBottom: 2 }}>
                  <Text style={{ fontWeight: 'bold', color: CAT_COLOR[categoryInfo(x).value] }}>{sevWord(x)}: </Text>
                  {x.title.replace(/\s*\n\s*/g, ' ')}{x.due_date ? ` (frist ${d(x.due_date)})` : ''}. <Text style={{ color: C.accent }}>Se avvik nr. {nr(x.number)} →</Text>
                </Text>
              </Link>
            ))}
          </View>
        )}
        {remaining.length > 0 && answered > 0 && (
          <View style={{ paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: C.line }}>
            <Text style={{ fontSize: 7.5, color: C.dim, marginBottom: 3 }}>GJENSTÅR Å KONTROLLERE</Text>
            {remaining.slice(0, 5).map((r) => (
              <Text key={r.id} style={{ marginBottom: 1 }}>{r.code} {r.item_text} <Text style={{ color: r.result === 'ik' ? C.ik : C.dim }}>({r.result === 'ik' ? 'ikke kontrollert' : 'ikke besvart'})</Text></Text>
            ))}
            {remaining.length > 5 && <Text style={s.small}>… og {remaining.length - 5} til, se sjekklisten.</Text>}
          </View>
        )}
        {hasAny([['', k.condition], ['', k.conclusion], ['', k.purpose], ['', k.comment], ['', k.declaration]]) && (
          <View style={{ marginTop: 6 }}>
            <KV k="Tilstand" v={k.condition} />
            <KV k="Konklusjon" v={k.conclusion} />
            <KV k="Formål" v={k.purpose} />
            <KV k="Kommentar" v={k.comment} />
            <KV k="Erklæring" v={k.declaration} />
          </View>
        )}
      </View>

      {/* Kontrollforetaket står på forsiden og i bunnteksten; her bare kunde/objekt og grunnlag */}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <InfoCard style={{ flex: 1 }} title="Oppdragsgiver og kontrollobjekt" rows={[
          ['Kunde', c?.name],
          ...((b?.contactName || b?.contactPhone
            ? [['Kontakt', [b.contactName, b.contactPhone].filter(Boolean).join(', ')], ['E-post', b.contactEmail]]
            : [['Kontakt', [c?.contactName, c?.contactPhone].filter(Boolean).join(', ')], ['E-post', c?.contactEmail]]) as [string, string | null | undefined][]),
          ['Bygg', b?.name], ['Adresse', [b?.address, b?.postal].filter(Boolean).join(', ')], ['Gnr./bnr.', b?.gnrBnr],
        ]} />
        <InfoCard style={{ flex: 1 }} title="Kontrollgrunnlag" rows={[
          ['Kontrolldato', reportDate(data)], ['Rapportnr.', reportNo(data)], ['Prosjektnr.', k.projectNumber],
          ['Forskrift/norm', k.regulationLevel], ['Egenkontroll', k.isSelfCheck ? 'Ja' : null],
          ['Kontrollør', k.performedBy?.name], ['Sertifikat', k.performedBy?.certificate], ['Kontakt', [k.performedBy?.phone, k.performedBy?.email].filter(Boolean).join(' · ')],
          ['Observatør', k.observer?.name],
          ['Intervall', k.intervalMonths ? intervalLabel(k.intervalMonths)!.replace(/^./, (x) => x.toUpperCase()) : null],
          ['Neste kontroll', k.nextPlanned ? `Planlagt ${k.nextPlanned}` : null],
        ]} />
      </View>

      {sections.length > 0 && <>
        <Text style={s.h2} minPresenceAhead={60}>Resultat per avsnitt</Text>
        <View style={s.th}>
          <Text style={{ width: 26, paddingLeft: 4 }}>Nr.</Text><Text style={{ flex: 1 }}>Avsnitt</Text>
          <Text style={s.num}>Punkter</Text><Text style={s.num}>OK</Text><Text style={s.num}>Avvik</Text><Text style={[s.num, { width: 50 }]}>Ikke aktuelt</Text><Text style={[s.num, { width: 56 }]}>Ikke kontrollert</Text><Text style={[s.num, { width: 50 }]}>Ikke besvart</Text>
        </View>
        {sections.filter(needsAttention).map((sec) => (
          <View key={sec.no} style={s.tr} wrap={false}>
            <Text style={{ width: 26, paddingLeft: 4 }}>{sec.no}</Text><Text style={{ flex: 1 }}>{sec.title}</Text>
            <Text style={s.num}>{sec.items.length}</Text>
            <Text style={[s.num, { color: C.ok }]}>{resCount(sec.items, 'ok') || ''}</Text>
            <Text style={[s.num, { color: C.avvik, fontWeight: 'bold' }]}>{resCount(sec.items, 'avvik') || ''}</Text>
            <Text style={[s.num, { width: 50 }]}>{resCount(sec.items, 'ia') || ''}</Text>
            <Text style={[s.num, { width: 56, color: C.ik }]}>{resCount(sec.items, 'ik') || ''}</Text>
            <Text style={[s.num, { width: 50, color: C.dim }]}>{resCount(sec.items, null) || ''}</Text>
          </View>
        ))}
        {(() => {
          // Avsnitt der alt er OK eller ikke aktuelt samles i én linje
          const rest = sections.filter((sec) => !needsAttention(sec));
          if (!rest.length) return null;
          const items = rest.flatMap((sec) => sec.items);
          const label = rest.length === sections.length ? `Alle ${rest.length} avsnitt` : `Øvrige ${rest.length} avsnitt`;
          return (
            <View style={s.tr} wrap={false}>
              <Text style={{ width: 26, paddingLeft: 4 }} />
              <Text style={{ flex: 1 }}>{label} <Text style={{ color: C.dim }}>– uten avvik</Text></Text>
              <Text style={s.num}>{items.length}</Text>
              <Text style={[s.num, { color: C.ok }]}>{resCount(items, 'ok') || ''}</Text>
              <Text style={s.num} />
              <Text style={[s.num, { width: 50 }]}>{resCount(items, 'ia') || ''}</Text>
              <Text style={[s.num, { width: 56 }]} /><Text style={[s.num, { width: 50 }]} />
            </View>
          );
        })()}
      </>}

    </ContentPage>
  );
}

// ------------------------------------------------------------------ 3. sjekkliste

function ChecklistPage({ data, sections }: { data: ReportData; sections: NumberedSection[] }) {
  const capacityAh = capacityOf(data);
  if (!sections.length) return null;
  // Målekolonnen vises bare når kontrollen har målinger
  const hasMeas = data.measurements.some((m) => m.inspection_result_id) || data.results.some((r) => r.measurement_type !== 'none');
  return (
    <ContentPage data={data}>
      <Text style={s.h1}>Sjekkliste</Text>
      <View style={s.th} fixed>
        <Text style={{ width: 34, paddingLeft: 4 }}>Nr.</Text>
        <Text style={{ flex: 1 }}>Kontrollpunkt</Text>
        {hasMeas && <Text style={{ width: 110 }}>Måling</Text>}
        <Text style={{ width: 78, paddingRight: 4 }}>Resultat</Text>
      </View>
      {sections.map((sec) => (
        <View key={sec.no}>
          <View style={s.sectionRow} minPresenceAhead={30}>
            <Text style={{ width: 34, paddingLeft: 4 }}>{sec.no}</Text><Text style={{ flex: 1 }}>{sec.title}</Text>
          </View>
          {sec.items.map((r) => {
            const res = r.result ? RES[r.result] : NOT_ANSWERED;
            const multi = readMulti(r.measured_values);
            const meas = r.measurement_type === 'none' ? null
              : multi ? linesText(multi.lines, r.measurement_unit) || null
              : r.measurement_type === 'number'
                ? (r.measured_value != null ? `${String(r.measured_value).replace('.', ',')} ${r.measurement_unit ?? ''}` : null)
                : r.measured_text;
            const battery = batteryLine(multi, r.measurement_unit, r.item_text, capacityAh);
            const lim = [r.limit_min != null ? `≥ ${r.limit_min}` : null, r.limit_max != null ? `≤ ${r.limit_max}` : null].filter(Boolean).join(', ');
            const ms = data.measurements.filter((m) => m.inspection_result_id === r.id);
            return (
              <View key={r.id} style={[s.tr, r.result === 'avvik' ? { backgroundColor: '#fdecea' } : {}]} wrap={false}>
                <Text style={{ width: 34, paddingLeft: 4, color: C.dim }}>{r.code}</Text>
                <View style={{ flex: 1, paddingRight: 6 }}>
                  <Lines text={r.item_text} />
                  {r.regulation_ref && <Text style={s.small}>Henvisning: {r.regulation_ref}</Text>}
                  {r.comment && <Lines text={`Merknad: ${r.comment}`} style={s.small} />}
                  {battery && <Text style={s.small}>{battery}</Text>}
                  {(() => {
                    const co = data.carryover?.byResult[r.id];
                    if (!co) return null;
                    if (r.result === 'ik') return <Text style={[s.small, { color: C.avvik }]}>Ikke kontrollert {co.dates.length + 1} ganger på rad – også {co.dates.map(d).join(' og ')}.</Text>;
                    return <Text style={[s.small, { color: C.ik }]}>Ikke kontrollert ved forrige kontroll{r.result ? ' – kontrollert nå' : ''}.</Text>;
                  })()}
                  {r.deviationNumbers.length > 0 && <Text style={[s.small, { color: C.avvik }]}>Se avvik nr. {r.deviationNumbers.join(', ')}</Text>}
                </View>
                {hasMeas && (
                  <View style={{ width: 110 }}>
                    {meas && <Text>{meas}</Text>}
                    {meas && lim && <Text style={s.small}>krav {lim}</Text>}
                    {ms.map((m) => <Text key={m.id} style={{ fontSize: 8 }}>{measLine(m)}</Text>)}
                  </View>
                )}
                <Text style={{ width: 78, paddingRight: 4, color: res[1], fontWeight: r.result === 'avvik' ? 'bold' : 'normal' }}>
                  {res[0]}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
      <Text style={[s.small, { marginTop: 8 }]}>Avvik = mangel, se avvikslogg · Ikke aktuelt = punktet gjelder ikke anlegget · Ikke kontrollert = ikke kontrollert ved denne kontrollen · Ikke besvart = ikke fylt ut</Text>
    </ContentPage>
  );
}

// ------------------------------------------------------------------ 4. vedlegg

const STATUS_TXT: Record<string, [string, string]> = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia] };

/** Ett vedlegg: starter alltid på egen side. */
function FormPage({ data, form }: { data: ReportData; form: ReportForm }) {
  const fields = fieldsOf(form.kind, form.definition);
  const Frame = ({ children, landscape }: { children: ReactNode; landscape?: boolean }) =>
    <ContentPage data={data} landscape={landscape}>{children}</ContentPage>;
  const title = <Text style={s.h1} minPresenceAhead={70}>{form.title}</Text>;
  if (form.kind === 'detectors') {
    const det = asDetectors(form.data);
    const cov = coverage(det);
    const pct = (c: { tested: number; total: number; pct: number }) => `${c.tested} av ${c.total} (${Math.round(c.pct)} %)`;
    return (
      <Frame>
        {title}
        <Text style={[s.small, { marginBottom: 6 }]}>
          Testet ved denne kontrollen: manuelle meldere {pct(cov.manual)} – mål {cov.manual.target} % · detektorer {pct(cov.detectors)} – mål {cov.detectors.target} %
          {det.cannot_scan ? ' (sløyfen kan ikke skannes)' : ''}
        </Text>
        <View style={s.th} fixed>
          {fields.map((f) => <Text key={f.key} style={{ flex: 1, paddingLeft: 4 }}>{f.label}</Text>)}
          <Text style={{ width: 70 }}>Sist testet</Text>
        </View>
        {sortDetectors(det.rows, detectorIdentity(det.rows)).map((r) => (
          <View key={r.id} style={[s.tr, r.tested ? { backgroundColor: '#eef7ef' } : {}]} wrap={false}>
            {fields.map((f) => <Text key={f.key} style={{ flex: 1, paddingLeft: 4 }}>{r.values[f.key] ?? ''}</Text>)}
            <Text style={{ width: 70 }}>{r.last_tested ? d(r.last_tested) : '–'}{r.tested ? ' ✓' : ''}</Text>
          </View>
        ))}
      </Frame>
    );
  }
  if (form.kind === 'fields') {
    // Mellomoverskrifter deler skjemaet i bolker (f.eks. «Anlegget kontrolleres iht.»); tomme deler utelates
    const groups: { heading: string | null; fields: typeof fields }[] = [{ heading: null, fields: [] }];
    for (const f of fields) {
      if (f.type === 'heading') groups.push({ heading: f.label, fields: [] });
      else groups[groups.length - 1].fields.push(f);
    }
    const filled = groups.filter((g) => g.fields.some((f) => String(form.data.values?.[f.key] ?? '').trim() !== ''));
    // Én ramme; bolkene skilles med overskrift og luft
    return (
      <Frame>
        {title}
        <View style={s.card}>
          {filled.map((g, i) => (
            <View key={i} style={i > 0 ? { marginTop: 8, paddingTop: 6, borderTopWidth: 0.5, borderTopColor: '#e3e5ea' } : {}} wrap={false}>
              {g.heading && <Text style={{ fontWeight: 'bold', color: C.navy, marginBottom: 4 }}>{g.heading}</Text>}
              {g.fields.map((f) => <KV key={f.key} k={f.label} v={displayValue(f, form.data.values?.[f.key])} w={170} />)}
            </View>
          ))}
        </View>
      </Frame>
    );
  }
  if (form.kind === 'checklist') {
    return (
      <Frame>
        {title}
        <View style={s.th} fixed>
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
      </Frame>
    );
  }
  // Tabell: liggende når mange kolonner
  const rows = form.data.rows ?? [];
  const cols = columnOrder(form.definition, fields);
  const labels = statusLabels(form.definition);
  const landscape = fields.length > 6;
  const wide = (f: { key: string; type: string; label: string }) =>
    f.type === 'textarea' || /kommentar|plassering/i.test(f.label) || !!form.definition.preset_keys?.includes(f.key);
  return (
    <Frame landscape={landscape}>
      {title}
      <View style={[s.th, { fontSize: 7 }]} fixed>
        <Text style={{ width: 22, paddingLeft: 3 }}>#</Text>
        {cols.map((f) => (f === '__status'
          ? <Text key="__status" style={{ width: 62, paddingHorizontal: 3 }}>{form.definition.status_label ?? 'Status'}</Text>
          : <Text key={f.key} style={{ flex: wide(f) ? 2 : 1, paddingHorizontal: 3 }}>{f.label}{f.unit ? ` (${f.unit})` : ''}</Text>))}
      </View>
      {rows.map((r, i) => {
        const st = r.status ? STATUS_TXT[r.status] : null;
        const devNr = form.rowDeviations[r.id];
        return (
          <View key={r.id} style={[s.tr, { fontSize: 8 }, r.status === 'avvik' ? { backgroundColor: '#fdecea' } : i % 2 ? { backgroundColor: C.row } : {}]} wrap={false}>
            <Text style={{ width: 22, paddingLeft: 3, color: C.dim }}>{i + 1}</Text>
            {cols.map((f) => (f === '__status'
              ? (
                <Text key="__status" style={{ width: 62, paddingHorizontal: 3, color: st ? st[1] : C.dim }}>
                  {r.status ? labels[r.status] : ''}{devNr != null ? ` (nr. ${devNr})` : ''}
                </Text>
              )
              : <View key={f.key} style={{ flex: wide(f) ? 2 : 1, paddingHorizontal: 3 }}><Lines text={displayValue(f, r.values[f.key])} /></View>))}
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
    </Frame>
  );
}

// ------------------------------------------------------------------ 5. avvikslogg og tiltaksplan

/** Prioritet: grad 3 → 2 → 1 → ikke gradert avvik → anbefalinger → observasjoner; deretter nummer. */
const priorityRank = (x: ReportDeviation) =>
  x.kind === 'observasjon' ? 6 : x.kind === 'anbefaling' ? 5 : x.severity === 3 ? 1 : x.severity === 2 ? 2 : x.severity === 1 ? 3 : 4;
export const byPriority = (list: ReportDeviation[]) =>
  [...list].sort((a, b) => priorityRank(a) - priorityRank(b) || (a.number ?? 1e9) - (b.number ?? 1e9));

/** Fjern sjekkpunktteksten fra starten av beskrivelsen (appen legger den inn automatisk). */
function findingText(dev: ReportDeviation): string | null {
  let text = (dev.description ?? '').trim();
  const cp = dev.fromCheckpoint?.trim();
  if (cp && text.toLowerCase().startsWith(cp.toLowerCase())) text = text.slice(cp.length).trim();
  if (text.toLowerCase() === dev.title.trim().toLowerCase()) text = '';
  return text || null;
}

/** Avvik som arbeidsordre i miniatyr: ID og grad → funn og plassering → tiltak → ansvarlig/frist/status → kontrollpunkt. */
function DeviationCard({ dev, codeOf }: { dev: ReportDeviation; codeOf: (resultId: string | null) => string | null }) {
  const cat = categoryInfo(dev);
  const color = CAT_COLOR[cat.value] ?? C.dim;
  const kind = dev.kind === 'observasjon' ? 'Observasjon' : dev.kind === 'anbefaling' ? 'Anbefaling' : 'Avvik';
  const code = codeOf(dev.inspection_result_id);
  const finding = findingText(dev);
  const lastAction = dev.actions[dev.actions.length - 1];
  const notSet = 'Ikke satt';
  const photos: ReportPhoto[] = [
    ...dev.photos.map((p, i) => ({ ...p, caption: p.caption || `Bilde ${i + 1}: ${kind.toLowerCase()} ved kontroll` })),
    ...dev.actions.flatMap((a) => a.photos.map((p) => ({ ...p, caption: p.caption || `Etter utbedring ${d(a.performedAt) ?? ''}`.trim() }))),
  ].slice(0, 6);
  const Field = ({ k, v, warn }: { k: string; v: string | null | undefined; warn?: boolean }) => (
    <View style={{ width: '33%', marginBottom: 3 }}>
      <Text style={s.small}>{k}</Text>
      <Text style={v ? {} : { color: warn ? C.avvik : C.dim }}>{v || notSet}</Text>
    </View>
  );
  return (
    <View id={`avvik-${dev.id}`} style={[s.card, { borderLeftWidth: 4, borderLeftColor: color, marginBottom: 8 }]} wrap={false}>
      {/* 1. ID og grad */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontWeight: 'bold', color: C.dim }}>{kind} nr. {nr(dev.number)}</Text>
        <Text style={[s.badge, { backgroundColor: color }]}>{cat.label}</Text>
      </View>
      {/* 2. Funn og plassering, med egen etikett på samme måte som «Tiltak» */}
      <View style={{ flexDirection: 'row', backgroundColor: C.soft, borderRadius: 2, padding: 5, marginTop: 2 }}>
        <Text style={{ fontWeight: 'bold', width: 64, paddingTop: 1.5 }}>{kind}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 10.5, fontWeight: 'bold' }}>{dev.title.replace(/\s*\n\s*/g, ' ')}</Text>
          {dev.location && <Text style={{ color: C.dim }}>Plassering: {dev.location}</Text>}
          {dev.tenantText && <Text style={{ color: C.dim }}>Leietaker: {dev.tenantText}</Text>}
          {finding && <View style={{ marginTop: 3 }}><Lines text={finding} /></View>}
          {dev.formRow && dev.formRow.values.length > 0 && (
            <Text style={[s.small, { marginTop: 2 }]}>{dev.formRow.formTitle}: {dev.formRow.values.map(([k, v]) => `${k}: ${v}`).join(' · ')}</Text>
          )}
        </View>
      </View>
      {/* 3. Tiltak */}
      <View style={{ marginTop: 6, flexDirection: 'row', backgroundColor: C.soft, borderRadius: 2, padding: 5 }}>
        <Text style={{ fontWeight: 'bold', width: 64 }}>Tiltak</Text>
        <View style={{ flex: 1 }}>{dev.action_text ? <Lines text={dev.action_text} /> : <Text style={{ color: C.dim }}>{notSet}</Text>}</View>
      </View>
      {/* 4. Ansvarlig, frist og status */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, paddingTop: 5, borderTopWidth: 0.5, borderTopColor: C.line }}>
        <Field k="Ansvarlig" v={dev.responsibleName ?? dev.responsible_text} />
        <Field k="Utbedres innen" v={d(dev.due_date)} warn={dev.kind === 'avvik' && dev.status === 'apen'} />
        <Field k="Status" v={statusLabel(dev.status) + (dev.closed_at ? ` ${d(dev.closed_at)}` : '')} />
        <Field k="Registrert" v={d(dev.created_at)} />
        {dev.cost_estimate != null && <Field k="Prisoverslag" v={fmtMoney(dev.cost_estimate)} />}
      </View>
      {lastAction && (
        <Text style={[s.small, { marginTop: 2 }]}>Siste utbedring {d(lastAction.performedAt)} ({lastAction.by}){lastAction.comment ? `: ${lastAction.comment.replace(/\n/g, ' ')}` : ''}</Text>
      )}
      {/* 5. Referanse til kontrollpunkt */}
      {(code || dev.fromCheckpoint) && (
        <Text style={[s.small, { marginTop: 3 }]}>Gjelder kontrollpunkt{code ? ` ${code}` : ''}{dev.fromCheckpoint ? `: «${dev.fromCheckpoint}»` : ''}</Text>
      )}
      {photos.length > 0 && (
        <View style={s.photos}>
          {photos.map((p, i) => (
            <View key={i} style={{ width: 120 }}>
              <Image src={p.src} style={s.thumb} />
              <Text style={[s.small, { fontSize: 6.5 }]}>{p.caption}</Text>
            </View>
          ))}
        </View>
      )}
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
      {byPriority(data.deviations).map((dev) => <DeviationCard key={dev.id} dev={dev} codeOf={codeOf} />)}
      {data.previousOpen.length > 0 && (
        <>
          {/* Overskriften holdes sammen med det første avviket, så den ikke blir stående alene nederst på siden */}
          {byPriority(data.previousOpen).map((dev, i) => (i > 0 ? <DeviationCard key={dev.id} dev={dev} codeOf={() => null} /> : (
            <View key={dev.id} wrap={false}>
              <Text style={s.h2}>Overført fra tidligere kontroller (fortsatt åpne)</Text>
              <DeviationCard dev={dev} codeOf={() => null} />
            </View>
          )))}
        </>
      )}
    </ContentPage>
  );
}

/** Egen side, eller bare innholdet når delen flyter inn på en felles side. */
function Frame({ inline, data, children }: { inline?: boolean; data: ReportData; children: ReactNode }) {
  return inline ? <View>{children}</View> : <ContentPage data={data}>{children}</ContentPage>;
}

// ------------------------------------------------------------------ 6. utbedret

function ClosedPage({ data, inline }: { data: ReportData; inline?: boolean }) {
  const list = data.recentlyClosed ?? [];
  if (!list.length) return null;
  return (
    <Frame inline={inline} data={data}>
      <Text style={inline ? [s.h1, { marginTop: 14 }] : s.h1} minPresenceAhead={70}>Utbedret siden forrige kontroll</Text>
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
    </Frame>
  );
}

// ------------------------------------------------------------------ 7. merknader og målinger

function NotesPage({ data, sections, inline }: { data: ReportData; sections: NumberedSection[]; inline?: boolean }) {
  const notes = sections.flatMap((sec) => sec.items.filter((r) => r.comment?.trim()).map((r) => ({ code: r.code, text: r.item_text, comment: r.comment! })));
  const codeOf = new Map(sections.flatMap((sec) => sec.items.map((r) => [r.id, r.code] as const)));
  const capacityAh = capacityOf(data);
  if (!notes.length && !data.measurements.length) return null;
  return (
    <Frame inline={inline} data={data}>
      <Text style={inline ? [s.h1, { marginTop: 14 }] : s.h1} minPresenceAhead={70}>Merknader og målinger</Text>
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
            <Text style={{ flex: 1 }}>{m.element ?? ''}</Text>
            <View style={{ flex: 1, paddingRight: 6 }}><Text>{m.type ?? ''}</Text>
              {(() => { const e = elementLine(readMulti(m.result_values), `${m.element ?? ''} ${m.type ?? ''}`, data); return e ? <Text style={s.small}>{e}</Text> : null; })()}</View>
            <View style={{ width: 70 }}>
              {readMulti(m.result_values)
                ? readMulti(m.result_values)!.lines.map((l, i) => <Text key={i} style={{ fontWeight: 'bold' }}>{linesText([l], m.unit)}</Text>)
                : <Text style={{ fontWeight: 'bold' }}>{withUnit(m.result, m.unit)}</Text>}
              {(() => { const b = batteryLine(readMulti(m.result_values), m.unit, `${m.element ?? ''} ${m.type ?? ''}`, capacityAh); return b ? <Text style={s.small}>{b}</Text> : null; })()}
            </View>
            <Text style={{ width: 50 }}>{m.min_result ?? ''}</Text><Text style={{ width: 50 }}>{m.max_result ?? ''}</Text>
          </View>
        ))}
      </>}
    </Frame>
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

function hasDocumentation(data: ReportData, sections: NumberedSection[]) {
  return (data.recentlyClosed ?? []).length > 0 || data.measurements.length > 0
    || sections.some((sec) => sec.items.some((r) => r.comment?.trim()));
}

export function ReportDocument({ data }: { data: ReportData }) {
  const sections = numbered(data);
  const codes = new Map(sections.flatMap((sec) => sec.items.map((r) => [r.id, r.code] as const)));
  const codeOf = (id: string | null) => (id ? codes.get(id) ?? null : null);
  return (
    <Document title={`Kontrollrapport ${reportNo(data)} – ${data.installation.name}`} author={data.org.name} creator="Internkontroll" language="nb">
      <CoverPage data={data} />
      <SummaryPage data={data} sections={sections} />
      <DeviationLogPage data={data} codeOf={codeOf} />
      <ChecklistPage data={data} sections={sections} />
      {/* Utbedret, merknader og målinger deler side. Hvert vedlegg får egen side. */}
      {hasDocumentation(data, sections) && (
        <ContentPage data={data}>
          <ClosedPage data={data} inline />
          <NotesPage data={data} sections={sections} inline />
        </ContentPage>
      )}
      {data.forms.map((f, i) => <FormPage key={i} data={data} form={f} />)}
      {data.documents.length > 0 && <DocumentsPage data={data} />}
    </Document>
  );
}
