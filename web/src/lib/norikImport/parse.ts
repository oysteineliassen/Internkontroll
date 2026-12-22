/**
 * Tolking av Norik-rapporter (PDF) – regelbasert og helt lokalt i nettleseren.
 * Ingen data sendes ut: PDF-en leses med pdf.js, og tolkingen skjer her.
 *
 * Gjenkjenner malene «Internkontroll», «Servicerapport» og «Kontrollrapport»:
 * seksjon fra første linje på siden, Norik-bunntekst (dato - www.norik.no n/N),
 * avvikskort («Id: 17 2 - Må utbedres»), og «Totalt antall avvik» i oversikten.
 * Felt som ikke står i rapporten blir null – ingenting gjettes.
 */

/** Tekstbit fra pdf.js: x/y er grunnlinjens start (PDF-koordinater, y oppover), w bredde, h skriftstørrelse. */
export interface TextItem { str: string; x: number; y: number; w: number; h?: number }
export type FindingKind = 'avvik' | 'anbefaling' | 'observasjon';

export interface NorikFinding {
  id: string;
  kind: FindingKind;
  /** Grad slik den står (f.eks. «2 - Må utbedres», «TG2 - Viktig avvik»). */
  severityRaw: string | null;
  /** Normalisert: G1–G3, TG0–TG3 eller AG0–AG3. */
  severity: string | null;
  status: 'apen' | 'utbedret' | 'videreført';
  statusDate: string | null;
  location: string | null;
  description: string;
  action: string;
  comment: string;
  estimate: number | null;
  deadline: string | null;
  equipment: Record<string, string>;
  page: number;
  /** Bilder i avvikskortet (rektangel i PDF-koordinater), settes av assignImages. */
  images: ImageRef[];
}

export interface Box { x: number; y: number; w: number; h: number }
export interface ImageRef { page: number; box: Box }
/** Per side: y for «Id:»-linjene (i rekkefølge) og bildene på siden. */
export interface PageLayout { idYs: number[]; images: Box[] }

export interface NorikReport {
  isNorik: boolean;
  template: 'internkontroll' | 'servicerapport' | 'kontrollrapport' | 'ukjent';
  title: string | null;
  /** Kunde og bygg fra topplinjene på seksjonssidene (linje 2 og 3). */
  customerName: string | null;
  buildingName: string | null;
  /** Fag gjettet fra rapporttittel og seksjoner (brukeren bekrefter). */
  discipline: string | null;
  controlNo: string | null;
  performed: string | null;
  pages: number;
  sections: { type: string; from: number; to: number }[];
  findings: NorikFinding[];
  /** «Totalt antall avvik»-raden i oversikten (siste tall = åpne, nest siste = lukkede). */
  overviewTotals: number[] | null;
  warnings: string[];
}

const SECTIONS = ['Kontrollerklæring', 'Opplysninger', 'Oversikt', 'Avvik', 'Anbefalinger', 'Observasjoner', 'Målinger', 'Sjekkliste',
  'Dørliste', 'Nødlysliste', 'Nødlyssentral', 'Fordelinger', 'Avviksgrader', 'Brannalarmsentral', 'Brannøvelse', 'Alarm',
  'Detektorliste', 'Utstyrsliste', 'Utstyr'];
const FINDING_KIND: Record<string, FindingKind> = { Avvik: 'avvik', Anbefalinger: 'anbefaling', Observasjoner: 'observasjon' };
const FOOT = /(\d{2}\.\d{2}\.\d{4}) (\d{2}[:.]\d{2}[:.]\d{2}) - www\.norik\.no (\d+)\/(\d+)/;
const KV = /^([A-ZÆØÅa-zæøå][\wæøåÆØÅ./ ()-]{0,24}):\s*(.*)$/;
const ID = /^Id:\s*(\d+)\s*(.*)$/;

/** Tekstbiter → linjer (ovenfra og ned). Bit tegnet to ganger på samme sted (fet skrift) tas bare med én gang. */
export function toLines(items: TextItem[]): string[] {
  return toLinesY(items).map((l) => l.text);
}

/** Tekstbiter gruppert i linjer (ovenfra og ned, venstre mot høyre). Dobbelt tegnede biter (fet skrift) fjernes. */
export function groupLines(items: TextItem[]): { y: number; items: TextItem[] }[] {
  const seen: TextItem[] = [];
  for (const i of items) {
    if (!i.str.trim()) continue;
    if (seen.some((s) => s.str === i.str && Math.abs(s.x - i.x) < 1.5 && Math.abs(s.y - i.y) < 1.5)) continue;
    seen.push(i);
  }
  seen.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const i of seen) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(r[0].y - i.y) <= 2.5) r.push(i); else rows.push([i]);
  }
  return rows.map((r) => ({ y: r[0].y, items: r.sort((a, b) => a.x - b.x) }));
}

/** Tekst for en rekke biter (mellomrom der det er luft mellom dem). */
export function joinItems(r: TextItem[]): string {
  let s = ''; let end = -Infinity;
  for (const i of r) { s += (s && i.x - end > 0.8 ? ' ' : '') + i.str; end = i.x + i.w; }
  return s.replace(/\s+/g, ' ').trim();
}

/** Som toLines, men med y (grunnlinje, PDF-koordinater med y oppover) per linje. */
export function toLinesY(items: TextItem[]): { text: string; y: number }[] {
  return groupLines(items).map((l) => ({ text: joinItems(l.items), y: l.y })).filter((l) => l.text);
}

export function normSeverity(raw: string): string | null {
  const m = raw.match(/^(TG|AG)\s?(\d)/);
  if (m) return m[1] + m[2];
  const g = raw.match(/^(\d) - /);
  if (g) return 'G' + g[1];
  return /HASTER/i.test(raw) ? 'G3' : null;
}

/** dd.mm.åååå → åååå-mm-dd (null om formatet ikke stemmer). */
export const isoDate = (s: string | null | undefined) => {
  const m = s?.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export function parseNorik(pages: string[][]): NorikReport {
  const rep: NorikReport = { isNorik: false, template: 'ukjent', title: null, customerName: null, buildingName: null, discipline: null, controlNo: null, performed: null, pages: pages.length,
    sections: [], findings: [], overviewTotals: null, warnings: [] };
  let cur: string | null = null;
  const heads = new Map<string, number>();
  pages.forEach((lines, idx) => {
    const n = idx + 1;
    const foot = lines.map((l) => l.match(FOOT)).find(Boolean) ?? null;
    if (foot) rep.isNorik = true;
    const head = lines[0] ?? '';
    let sec = SECTIONS.find((s) => head === s || head.startsWith(s + ' ')) ?? null;
    if (n === 1) {
      rep.template = ({ Internkontroll: 'internkontroll', Servicerapport: 'servicerapport', Kontrollrapport: 'kontrollrapport' } as const)[head as 'Internkontroll'] ?? 'ukjent';
      rep.title = lines[1] ?? null;
      for (const l of lines) {
        const k = l.match(/Kontrollnummer:\s*(\d+)/); if (k) rep.controlNo = k[1];
        const u = l.match(/Utført:\s*(\d{2}\.\d{2}\.\d{4})/); if (u) rep.performed = isoDate(u[1]);
      }
      sec = 'Forside';
    }
    if (foot && Number(foot[3]) !== n) rep.warnings.push(`Side ${n} er trykt som side ${foot[3]}.`);
    // Ny seksjon vi ikke kjenner (overskrift + samme kunde og bygg): si fra, og ikke bland den med seksjonen foran
    if (!sec && n > 1 && foot && head && lines[1] && lines[2] && heads.has(lines[1] + '\u0000' + lines[2])) {
      sec = head;
      rep.warnings.push(`Seksjonen «${head}» (side ${n}) kan ikke leses inn. Den ligger i den vedlagte PDF-en.`);
    }
    if (!sec) sec = foot ? cur ?? 'Ukjent' : 'Vedlegg';
    const last = rep.sections[rep.sections.length - 1];
    if (last && last.type === sec) last.to = n; else rep.sections.push({ type: sec, from: n, to: n });
    cur = sec;
    if (n > 1 && SECTIONS.includes(sec) && head.startsWith(sec) && lines[1] && lines[2] && !FOOT.test(lines[2])) {
      const k = lines[1] + '\u0000' + lines[2]; heads.set(k, (heads.get(k) ?? 0) + 1);
    }
    // Overskriftslinjer (seksjon, rapportnavn, kunde) hoppes over på seksjonssider; bunnteksten fjernes
    const body = (SECTIONS.includes(sec) && head.startsWith(sec) ? lines.slice(3) : lines).filter((l) => !FOOT.test(l));
    if (sec in FINDING_KIND) parseFindings(body, FINDING_KIND[sec], n, rep.findings);
    else if (sec === 'Oversikt') {
      for (const l of body) {
        const m = l.match(/^Totalt antall avvik\s+([\d\s]+)$/);
        if (m) rep.overviewTotals = m[1].trim().split(/\s+/).map(Number);
      }
    }
  });
  const top = [...heads.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) [rep.customerName, rep.buildingName] = top[0].split('\u0000');
  // Rapporttittel: forsidelinjene mellom malnavnet og kundenavnet
  const cover = pages[0] ?? [];
  const ci = rep.customerName ? cover.indexOf(rep.customerName) : -1;
  if (ci > 1) rep.title = cover.slice(1, ci).join(' ');
  rep.discipline = guessDiscipline([rep.title ?? '', ...rep.sections.map((x) => x.type)].join(' '));
  if (!rep.isNorik) rep.warnings.push('Fant ikke Norik-bunntekst – dette ser ikke ut som en Norik-rapport.');
  const avvik = rep.findings.filter((f) => f.kind === 'avvik').length;
  if (rep.overviewTotals && rep.overviewTotals.length >= 2) {
    const t = rep.overviewTotals;
    const total = t[t.length - 1] + t[t.length - 2];
    if (total !== avvik) rep.warnings.push(`Oversikten sier ${total} avvik, men ${avvik} ble lest. Sjekk rapporten.`);
  }
  const ids = new Set<string>();
  for (const f of rep.findings) {
    const key = f.kind + f.id;
    if (ids.has(key)) rep.warnings.push(`Id ${f.id} finnes flere ganger.`);
    ids.add(key);
    if (f.kind === 'avvik' && !f.severity && f.severityRaw) rep.warnings.push(`Ukjent grad «${f.severityRaw}» på Id ${f.id}.`);
  }
  return rep;
}

const FAG: [RegExp, string][] = [
  [/nødlys|nødlyssentral|nødlysliste/i, 'nodlys'],
  [/termograf/i, 'termografi'],
  [/brannalarm|brannalarmsentral|detektorliste|FG[- ]?790|brannvarsl/i, 'brannalarm'],
  [/adgang|dørliste/i, 'adgang'],
  [/innbrudd/i, 'innbrudd'],
  [/elektro|el-?kontroll|elektrisk|NEK ?405-3|fordelinger/i, 'elektro'],
];
export const guessDiscipline = (text: string) => FAG.find(([re]) => re.test(text))?.[1] ?? null;

function parseFindings(body: string[], kind: FindingKind, page: number, out: NorikFinding[]) {
  let ctx: string | null = null;
  let f: NorikFinding | null = null;
  let field: 'description' | 'action' | 'comment' | 'estimate' | 'deadline' | null = null;
  const nextIsId = (i: number) => i + 1 < body.length && ID.test(body[i + 1]);
  body.forEach((l, i) => {
    const m = l.match(ID);
    if (m) {
      const raw = m[2].trim();
      const st = ['Utbedret', 'Videreført til ny kontroll', 'Lukket'].find((s) => raw.startsWith(s));
      f = {
        id: m[1], kind, location: ctx, page,
        severityRaw: st ? null : raw || null,
        severity: st ? null : normSeverity(raw),
        status: st === 'Videreført til ny kontroll' ? 'videreført' : st ? 'utbedret' : 'apen',
        statusDate: st ? isoDate(raw) : null,
        description: '', action: '', comment: '', estimate: null, deadline: null, equipment: {}, images: [],
      };
      out.push(f); field = 'description'; return;
    }
    if (!f || !field) { if (nextIsId(i)) ctx = l; return; }
    if (nextIsId(i) && (field === 'action' || field === 'comment' || field === 'deadline' || field === 'estimate')) { ctx = l; field = null; return; }
    if (l === 'Tiltak') { field = 'action'; return; }
    if (l === 'Kommentar') { field = 'comment'; return; }
    if (l === 'Prisestimat') { field = 'estimate'; return; }
    if (l.startsWith('Lukkingsfrist')) { f.deadline = isoDate(l) ?? (l.replace('Lukkingsfrist', '').trim() || null); field = 'deadline'; return; }
    if (field === 'estimate') {
      const e = l.match(/kr\s*([\d\s.]+,\d{2})/);
      if (e) f.estimate = Number(e[1].replace(/[\s.]/g, '').replace(',', '.'));
      return;
    }
    const kv = l.match(KV);
    if (field === 'description' && kv && f.description) { f.equipment[kv[1]] = kv[2]; return; }
    if (field === 'description' || field === 'action' || field === 'comment') f[field] = (f[field] + ' ' + l).trim();
  });
}

/**
 * Knytter bilder til avvikskort. I Norik står bildene til høyre i kortet, fra rett under «Id:»-linjen og nedover.
 * Et bilde hører til nærmeste Id-linje over seg på samme side; står det øverst på en side uten Id over,
 * fortsetter det kortet fra forrige side. Små bilder (logo i toppteksten) tas ikke med.
 */
/**
 * Bildet av objektet på forsiden (det største bildet på side 1), uten Norik-bølgen.
 * Bølgen er brent inn nederst i selve bildet som et bånd med fast høyde (412 av 1280 px
 * bredde), uansett hvor høyt bildet er. Vi klipper derfor bort et bånd målt fra bunnen.
 */
export const COVER_WAVE = (412 + 16) / 1280;
export function coverImage(layout: PageLayout[]): ImageRef | null {
  const big = (layout[0]?.images ?? []).filter((b) => b.w >= 200 && b.h >= 100).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (!big) return null;
  const cut = big.w * COVER_WAVE;
  if (big.h - cut < big.w * 0.3) return null; // for lite igjen av bildet
  return { page: 1, box: { x: big.x, y: big.y + cut, w: big.w, h: big.h - cut } };
}

export function assignImages(rep: NorikReport, layout: PageLayout[]) {
  const byPage = new Map<number, NorikFinding[]>();
  for (const f of rep.findings) byPage.set(f.page, [...(byPage.get(f.page) ?? []), f]);
  const findingPages = new Set(rep.sections.filter((s) => s.type in FINDING_KIND).flatMap((s) => Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i)));
  let last: NorikFinding | null = null;
  layout.forEach((pg, idx) => {
    const n = idx + 1;
    const fs = byPage.get(n) ?? [];
    const ys = fs.length === pg.idYs.length ? pg.idYs : null;
    if (fs.length && !ys) rep.warnings.push(`Side ${n}: fant ikke bildeplasseringen sikkert – bildene på siden er ikke tatt med.`);
    if (findingPages.has(n) && (ys || !fs.length)) {
      const seen: Box[] = [];
      for (const b of pg.images) {
        if (b.h < 60 || b.w < 60) continue;
        if (seen.some((s) => Math.abs(s.x - b.x) < 1 && Math.abs(s.y - b.y) < 1 && Math.abs(s.w - b.w) < 1)) continue;
        seen.push(b);
        const top = b.y + b.h;
        let owner: NorikFinding | null = null; let best = Infinity;
        fs.forEach((f, i) => { const y = ys![i]; if (y + 10 >= top && y < best) { best = y; owner = f; } });
        if (!owner && !fs.some((_, i) => ys![i] > top)) owner = last;
        if (owner) (owner as NorikFinding).images.push({ page: n, box: b });
      }
    }
    if (fs.length) last = fs[fs.length - 1];
    else if (!findingPages.has(n)) last = null;
  });
}
