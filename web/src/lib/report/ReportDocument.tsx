import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import dayjs from 'dayjs';
import { devNumber, disciplineLabel, fmtMoney, severityLabel, statusLabel } from '../labels';
import type { ReportData, ReportDeviation, ReportPhoto } from './types';

/** DejaVu Sans dekker æøå og tegn som Ω, ≥, ≤, °, Δ (standardfontene i PDF gjør ikke det). */
export function registerReportFonts(regular: string, bold: string) {
  Font.register({ family: 'DejaVu', fonts: [{ src: regular }, { src: bold, fontWeight: 'bold' }] });
  Font.registerHyphenationCallback((word) => [word]); // ikke del ord
}

const C = { primary: '#1b4f72', text: '#1f2933', dim: '#6b7280', line: '#d9dee3', soft: '#f2f5f8', ok: '#2e7d32', avvik: '#c62828', ia: '#616161' };
const SEV = { 3: '#c62828', 2: '#e65100', 1: '#616161' } as Record<number, string>;

const s = StyleSheet.create({
  page: { fontFamily: 'DejaVu', fontSize: 9, color: C.text, paddingTop: 78, paddingBottom: 48, paddingHorizontal: 36 },
  header: { position: 'absolute', top: 24, left: 36, right: 36, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 },
  logo: { maxHeight: 38, maxWidth: 160, objectFit: 'contain' },
  orgName: { fontSize: 13, fontWeight: 'bold', color: C.primary },
  headerRight: { alignItems: 'flex-end', fontSize: 8, color: C.dim },
  // A4 = 841,89 pt høy; «bottom» virker ikke for faste elementer, derfor «top»
  footer: { position: 'absolute', top: 806, left: 36, right: 36, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: C.dim, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 6 },
  h1: { fontSize: 18, fontWeight: 'bold', color: C.primary, marginBottom: 4 },
  h2: { fontSize: 12, fontWeight: 'bold', color: C.primary, marginTop: 14, marginBottom: 6 },
  sub: { color: C.dim, marginBottom: 10 },
  draft: { backgroundColor: '#fff4e5', color: '#8a4b00', padding: 6, marginBottom: 8, fontWeight: 'bold' },
  infoGrid: { flexDirection: 'row', gap: 10 },
  infoBox: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 3, padding: 8 },
  infoLabel: { fontSize: 7.5, color: C.dim, textTransform: 'uppercase', marginTop: 3 },
  stats: { flexDirection: 'row', gap: 6, marginTop: 4 },
  stat: { flex: 1, backgroundColor: C.soft, borderRadius: 3, padding: 6, alignItems: 'center' },
  statNum: { fontSize: 15, fontWeight: 'bold' },
  section: { backgroundColor: C.soft, fontWeight: 'bold', color: C.primary, paddingVertical: 3, paddingHorizontal: 4, marginTop: 4 },
  thead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.text, paddingVertical: 3, fontWeight: 'bold', fontSize: 8 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: C.line, paddingVertical: 4 },
  cNr: { width: 22 }, cText: { flex: 1, paddingRight: 6 }, cRes: { width: 44 }, cMeas: { width: 82, paddingRight: 4 }, cCom: { width: 130 },
  badge: { fontSize: 7.5, fontWeight: 'bold', color: '#fff', paddingVertical: 1, paddingHorizontal: 3, borderRadius: 2, alignSelf: 'flex-start' },
  ref: { fontSize: 7.5, color: C.dim },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  photo: { width: 160, height: 120, objectFit: 'cover', borderRadius: 2 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 3, padding: 8, marginBottom: 8 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  kv: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 4 },
  small: { fontSize: 8, color: C.dim },
});

const d = (v: string | null | undefined) => (v ? dayjs(v).format('DD.MM.YYYY') : '–');
const dt = (v: string | null | undefined) => (v ? dayjs(v).format('DD.MM.YYYY HH:mm') : '–');
const RES = { ok: ['OK', C.ok], avvik: ['Avvik', C.avvik], ia: ['IA', C.ia] } as const;

function measurement(r: ReportData['results'][number]): string {
  if (r.measurement_type === 'none') return '';
  const v = r.measurement_type === 'number' ? (r.measured_value != null ? `${String(r.measured_value).replace('.', ',')} ${r.measurement_unit ?? ''}` : '–') : (r.measured_text ?? '–');
  const lim = [r.limit_min != null ? `≥ ${r.limit_min}` : null, r.limit_max != null ? `≤ ${r.limit_max}` : null].filter(Boolean).join(', ');
  return lim ? `${v}\n(krav ${lim})` : v; // vises med <Lines>
}

/**
 * Fritekst med linjeskift: én <Text> per linje. (react-pdf feiler på «\n» med egendefinert font.)
 * Tomme linjer beholdes som luft.
 */
function Lines({ text, style }: { text: string | null | undefined; style?: Style | Style[] }) {
  if (!text) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  return (
    <View>
      {lines.map((l, i) => <Text key={i} style={style}>{l === '' ? ' ' : l}</Text>)}
    </View>
  );
}

function Photos({ photos }: { photos: ReportPhoto[] }) {
  if (!photos.length) return null;
  return (
    <View style={s.photos}>
      {photos.map((p, i) => <Image key={i} src={p.src} style={s.photo} />)}
    </View>
  );
}

function Info({ label, children }: { label: string; children: string | null | undefined }) {
  return (
    <>
      <Text style={s.infoLabel}>{label}</Text>
      <Text>{(children || '–').replace(/\s*\n\s*/g, ', ')}</Text>
    </>
  );
}

function DeviationCard({ dev }: { dev: ReportDeviation }) {
  return (
    <View style={s.card} wrap={dev.photos.length + dev.actions.reduce((n, a) => n + a.photos.length, 0) > 2}>
      <View style={s.cardHead}>
        <Text style={{ fontWeight: 'bold', fontSize: 10, flex: 1 }}>Avvik {devNumber(dev)}: {dev.title.replace(/\s*\n\s*/g, ' ')}</Text>
        <Text style={[s.badge, { backgroundColor: SEV[dev.severity] ?? C.ia }]}>{severityLabel(dev.severity)}</Text>
      </View>
      <View style={s.kv}>
        <Text>Status: <Text style={{ fontWeight: 'bold' }}>{statusLabel(dev.status)}</Text></Text>
        <Text>Frist: {d(dev.due_date)}</Text>
        <Text>Ansvarlig: {dev.responsibleName ?? dev.responsible_text ?? '–'}</Text>
        {dev.cost_estimate != null && <Text>Kostnadsestimat: {fmtMoney(dev.cost_estimate)}</Text>}
        {dev.location && <Text>Lokasjon: {dev.location}</Text>}
        <Text>Registrert: {d(dev.created_at)}</Text>
      </View>
      <Lines text={dev.description} />
      {dev.action_text && (
        <View style={{ marginTop: 3 }}>
          <Text style={{ fontWeight: 'bold' }}>Tiltak:</Text>
          <Lines text={dev.action_text} />
        </View>
      )}
      <Photos photos={dev.photos} />
      {dev.actions.map((a, i) => (
        <View key={i} style={{ marginTop: 5, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: C.line }}>
          <Text style={s.small}>{dt(a.performedAt)} · {a.by}{a.newStatus ? ` · status → ${statusLabel(a.newStatus)}` : ''}</Text>
          <Lines text={a.comment} />
          <Photos photos={a.photos} />
        </View>
      ))}
    </View>
  );
}

export function ReportDocument({ data }: { data: ReportData }) {
  const { org, inspection: k, installation: inst } = data;
  const counts = { ok: 0, avvik: 0, ia: 0, none: 0 };
  data.results.forEach((r) => { counts[r.result ?? 'none']++; });
  const sevCount = (n: number) => data.deviations.filter((x) => x.severity === n).length;
  let lastSection: string | null = null;
  const reportDate = k.completedAt ?? k.startedAt;

  return (
    <Document title={`Kontrollrapport – ${inst.name}`} author={org.name} creator="Internkontroll" language="nb">
      <Page size="A4" style={s.page}>
        {/* Topptekst og bunntekst på alle sider */}
        <View style={s.header} fixed>
          {org.logo ? <Image src={org.logo} style={s.logo} /> : <Text style={s.orgName}>{org.name}</Text>}
          <View style={s.headerRight}>
            {org.logo && <Text style={{ fontWeight: 'bold', color: C.text }}>{org.name}</Text>}
            {org.orgNo && <Text>Org.nr {org.orgNo}</Text>}
            <Text>{[org.phone, org.email].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
        <View style={s.footer} fixed>
          <Text>Kontrollrapport · {inst.name} · {d(reportDate)}</Text>
          <Text render={({ pageNumber, totalPages }) => `Side ${pageNumber} av ${totalPages}`} />
        </View>

        <Text style={s.h1}>Kontrollrapport</Text>
        <Text style={s.sub}>{k.title} · {disciplineLabel(inst.discipline)}</Text>
        {k.status !== 'fullfort' && <Text style={s.draft}>UTKAST – kontrollen er ikke fullført</Text>}

        <View style={s.infoGrid}>
          <View style={s.infoBox}>
            <Info label="Kunde">{data.customer?.name}</Info>
            {data.customer?.orgNo && <Info label="Org.nr">{data.customer.orgNo}</Info>}
            <Info label="Kontaktperson">{[data.customer?.contactName, data.customer?.contactPhone].filter(Boolean).join(', ')}</Info>
            <Info label="Bygg">{[data.building?.name, data.building?.address].filter(Boolean).join(', ')}</Info>
          </View>
          <View style={s.infoBox}>
            <Info label="Anlegg">{inst.name}</Info>
            <Info label="Produsent / modell">{[inst.manufacturer, inst.model].filter(Boolean).join(' ')}</Info>
            {inst.serialNo && <Info label="Serienummer">{inst.serialNo}</Info>}
            <Info label="Plassering">{inst.location}</Info>
          </View>
          <View style={s.infoBox}>
            <Info label="Kontrolldato">{d(reportDate)}</Info>
            <Info label="Utført av">{k.performedBy?.name}</Info>
            {k.performedBy?.certificate && <Info label="Sertifikat">{k.performedBy.certificate}</Info>}
            <Info label="Rapport generert">{dt(data.generatedAt)}</Info>
          </View>
        </View>

        <Text style={s.h2}>Sammendrag</Text>
        <View style={s.stats}>
          <View style={s.stat}><Text style={[s.statNum, { color: C.ok }]}>{counts.ok}</Text><Text>OK</Text></View>
          <View style={s.stat}><Text style={[s.statNum, { color: C.avvik }]}>{counts.avvik}</Text><Text>Avvik</Text></View>
          <View style={s.stat}><Text style={[s.statNum, { color: C.ia }]}>{counts.ia}</Text><Text>Ikke aktuelt</Text></View>
          {counts.none > 0 && <View style={s.stat}><Text style={s.statNum}>{counts.none}</Text><Text>Ikke besvart</Text></View>}
          <View style={s.stat}><Text style={[s.statNum, { color: SEV[3] }]}>{sevCount(3)}</Text><Text>Haster</Text></View>
          <View style={s.stat}><Text style={[s.statNum, { color: SEV[2] }]}>{sevCount(2)}</Text><Text>Må utbedres</Text></View>
          <View style={s.stat}><Text style={[s.statNum, { color: SEV[1] }]}>{sevCount(1)}</Text><Text>Bør utbedres</Text></View>
        </View>
        {k.summary && <View style={{ marginTop: 8 }}><Lines text={k.summary} /></View>}

        <Text style={s.h2}>Sjekkpunkter</Text>
        <View style={s.thead} fixed={false}>
          <Text style={s.cNr}>Nr</Text><Text style={s.cText}>Sjekkpunkt</Text><Text style={s.cRes}>Resultat</Text>
          <Text style={s.cMeas}>Måling</Text><Text style={s.cCom}>Kommentar</Text>
        </View>
        {data.results.map((r, i) => {
          const header = r.section && r.section !== lastSection ? r.section : null;
          lastSection = r.section;
          const res = r.result ? RES[r.result] : null;
          return (
            <View key={r.id}>
              {header && <Text style={s.section} minPresenceAhead={60}>{header}</Text>}
              <View style={s.row} wrap={r.photos.length > 2}>
                <View style={{ flexDirection: 'column', flex: 1 }}>
                  <View style={{ flexDirection: 'row' }}>
                    <Text style={s.cNr}>{i + 1}</Text>
                    <View style={s.cText}>
                      <Lines text={r.item_text} />
                      {r.regulation_ref && <Text style={s.ref}>{r.regulation_ref}</Text>}
                    </View>
                    <View style={s.cRes}>{res ? <Text style={[s.badge, { backgroundColor: res[1] }]}>{res[0]}</Text> : <Text style={s.small}>–</Text>}</View>
                    <View style={s.cMeas}><Lines text={measurement(r)} /></View>
                    <View style={s.cCom}><Lines text={r.comment} /></View>
                  </View>
                  {r.photos.length > 0 && <View style={{ paddingLeft: 22 }}><Photos photos={r.photos} /></View>}
                </View>
              </View>
            </View>
          );
        })}

        <Text style={s.h2} break={data.deviations.length > 0}>Avvik fra denne kontrollen ({data.deviations.length})</Text>
        {data.deviations.length === 0 ? <Text>Ingen avvik registrert.</Text> : data.deviations.map((dev) => <DeviationCard key={dev.id} dev={dev} />)}

        {data.previousOpen.length > 0 && (
          <>
            <Text style={s.h2} minPresenceAhead={60}>Åpne avvik fra tidligere kontroller ({data.previousOpen.length})</Text>
            {data.previousOpen.map((dev) => <DeviationCard key={dev.id} dev={dev} />)}
          </>
        )}

        <Text style={[s.small, { marginTop: 14 }]}>
          Alvorlighetsgrad: 3 – Haster · 2 – Må utbedres · 1 – Bør utbedres. Resultat: OK = i orden, Avvik = mangel registrert, IA = ikke aktuelt.
        </Text>
      </Page>
    </Document>
  );
}
