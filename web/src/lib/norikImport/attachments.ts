import { groupLines, joinItems, type TextItem } from './parse';

/**
 * Vedlegg i Norik-rapporten (Brannalarmsentral, Nødlysliste, Målinger, Sjekkliste …), lest ut
 * fra tekstbitenes plassering på siden. Bare tolkning – koblingen til våre vedleggsmaler ligger i forms.ts.
 */
export interface NorikTable { columns: string[]; rows: { cells: string[]; status: string | null }[]; hasStatus: boolean }
export interface NorikAttachment {
  section: string;
  /** Område fra overskriften, f.eks. «Hele bygget, Brann». */
  area: string | null;
  kind: 'fields' | 'table' | 'checklist';
  pages: number[];
  /** fields: etiketter og verdier i rekkefølge; heading = mellomoverskrift. */
  fields?: { label: string; value: string; heading?: boolean }[];
  table?: NorikTable;
  /** checklist: spørsmål med Ja/Nei og kommentar (Brannøvelse). text = ikke et Ja/Nei-spørsmål («Evakueringstid:»). */
  questions?: NorikQuestion[];
}
export interface NorikQuestion { text: string; answer: 'ja' | 'nei' | null; comment: string; isText: boolean }

/** Seksjoner med feltverdier («Etikett: verdi»). */
export const FIELD_SECTIONS = ['Brannalarmsentral', 'Nødlyssentral', 'Opplysninger', 'Brannøvelse'];
/** Seksjoner med tabell (overskriftsrad + rader). */
export const TABLE_SECTIONS = ['Målinger', 'Nødlysliste', 'Dørliste', 'Fordelinger', 'Detektorliste', 'Utstyrsliste', 'Utstyr'];
const FOOT = /www\.norik\.no/;
const HEADER_WORDS = /^(Status|Enhet|Resultat|Kommentar|Plassering|Nr|Etg|Etasje|Type|Areal|Element|Dørnavn|Lås|Merking|Adresse|Sløyfe)$/i;

type Line = { y: number; items: TextItem[]; text: string };
const linesOf = (items: TextItem[]): Line[] => groupLines(items).map((l) => ({ ...l, text: joinItems(l.items) })).filter((l) => l.text);

/** Linjene under sideoverskriften (seksjon, kunde, bygg) og over bunnteksten. */
function bodyLines(items: TextItem[]): Line[] {
  // Vannmerket «UTKAST» (stor, skrå skrift) er ikke innhold
  const ls = linesOf(items.filter((it) => (it.h ?? 0) < 24 && !/^\s*UTKAST\s*$/.test(it.str)));
  const footAt = ls.findIndex((l) => FOOT.test(l.text));
  return ls.slice(3, footAt >= 0 ? footAt : undefined);
}

const looksLikeArea = (l: Line | undefined) => !!l && !l.text.includes(':') && /,/.test(l.text) && l.text.length < 80;

/** Les feltverdier: «Etikett: verdi» på venstre side, verdien kan gå over flere linjer. */
function readFields(lines: Line[]): { area: string | null; fields: NonNullable<NorikAttachment['fields']> } {
  let area: string | null = null;
  const out: NonNullable<NorikAttachment['fields']> = [];
  let valueX = Infinity;
  lines.forEach((l, i) => {
    if (i === 0 && looksLikeArea(l)) { area = l.text; return; }
    const m = l.text.match(/^([^:]{1,48}):\s*(.*)$/);
    const labEnd = l.items.findIndex((it) => it.str.includes(':'));
    if (m && labEnd >= 0 && l.items[0].x < valueX - 5) {
      const v = l.items[labEnd + 1];
      if (v) valueX = Math.min(valueX, v.x);
      out.push({ label: m[1].trim(), value: m[2].trim() });
    } else if (out.length && !out[out.length - 1].heading && l.items[0].x >= valueX - 5) {
      const p = out[out.length - 1]; p.value = (p.value + ' ' + l.text).trim(); // verdien fortsetter
    } else if (/^[A-ZÆØÅ0-9 /&-]{3,}$/.test(l.text)) {
      out.push({ label: l.text.charAt(0) + l.text.slice(1).toLowerCase(), value: '', heading: true });
    } else if (out.length && !out[out.length - 1].heading) {
      const p = out[out.length - 1]; p.value = (p.value + ' ' + l.text).trim();
    }
  });
  return { area, fields: out };
}

/** Les en tabell: overskriftsraden gir kolonnene, hver linje fordeles på kolonnene etter x. */
function readTable(lines: Line[]): { area: string | null; columns: string[]; rows: string[][]; groups: (string | null)[] } | null {
  const hi = lines.findIndex((l) => l.items.filter((it) => HEADER_WORDS.test(it.str.trim())).length >= 2);
  if (hi < 0) return null;
  const area = lines.slice(0, hi).find((l) => looksLikeArea(l))?.text ?? null;
  const hy = lines[hi].y;
  const headLines = lines.filter((l) => l.y <= hy + 6 && l.y >= hy - 9);
  // Overskriftsbiter som henger sammen (samme kolonne) slås sammen
  const hs = headLines.flatMap((l) => l.items).sort((a, b) => a.x - b.x);
  const cols: { x0: number; x1: number; parts: TextItem[] }[] = [];
  for (const it of hs) {
    const c = cols[cols.length - 1];
    if (c && (it.x - c.x1 < 4 || it.x < c.x1 - 1)) { c.x1 = Math.max(c.x1, it.x + it.w); c.parts.push(it); }
    else cols.push({ x0: it.x, x1: it.x + it.w, parts: [it] });
  }
  const columns = cols.map((c) => joinItems([...c.parts].sort((a, b) => b.y - a.y || a.x - b.x)));
  const bounds = cols.map((c, i) => (i === 0 ? -Infinity : (cols[i - 1].x1 + c.x0) / 2));
  const colOf = (x: number) => { let k = 0; for (let i = 0; i < bounds.length; i++) if (x + 1 >= bounds[i]) k = i; return k; };
  const rows: string[][] = []; const groups: (string | null)[] = [];
  let group: string | null = null; let prevY = Infinity;
  // Et ord som er for langt for kolonnen, brytes midt i («Dørholdemagn|et»): da settes delene sammen uten mellomrom
  let full = columns.map(() => false);
  for (const l of lines.slice(lines.indexOf(headLines[headLines.length - 1]) + 1)) {
    if (l.y > hy - 9) continue;
    const cells = columns.map(() => '');
    for (const it of l.items) { const k = colOf(it.x); cells[k] = (cells[k] + ' ' + it.str).replace(/\s+/g, ' ').trim(); }
    const filled = cells.filter(Boolean).length;
    const tight = prevY - l.y < 12;
    prevY = l.y;
    const wasFull = full;
    full = columns.map((_, k) => {
      const its = l.items.filter((it) => colOf(it.x) === k && it.str.trim());
      if (!its.length || k + 1 >= cols.length || /[\s-]/.test(cells[k])) return false;
      const it = its[its.length - 1];
      return it.x + it.w + it.w / Math.max(1, it.str.trim().length) > cols[k + 1].x0 - 5.7;
    });
    if (tight && rows.length) {
      // brutt tekst i samme rad
      const r = rows[rows.length - 1];
      cells.forEach((c, k) => { if (c) r[k] = (r[k] + (wasFull[k] && /^[a-zæøå]/.test(c) ? '' : ' ') + c).trim(); });
    } else if (filled === 1 && cells[0] && columns.length >= 3) {
      group = cells[0];
    } else {
      rows.push(cells); groups.push(group);
    }
  }
  return { area, columns, rows, groups };
}

/**
 * Tabell med Ja/Nei/Kommentar (Brannøvelse). Krysset plasseres i kolonnen det står under.
 * @param cols kolonnene fra forrige side, når tabellen fortsetter uten overskrift
 */
type YesNoCols = { ja: number; nei: number; comment: number };
function readYesNo(lines: Line[], cols: YesNoCols | null): { area: string | null; cols: YesNoCols; questions: NorikQuestion[] } | null {
  const xOf = (l: Line, re: RegExp) => l.items.find((it) => re.test(it.str.trim()))?.x;
  const hi = lines.findIndex((l) => xOf(l, /^Ja$/i) != null && xOf(l, /^Nei$/i) != null);
  if (hi >= 0) cols = { ja: xOf(lines[hi], /^Ja$/i)!, nei: xOf(lines[hi], /^Nei$/i)!, comment: xOf(lines[hi], /^Kommentar$/i) ?? xOf(lines[hi], /^Nei$/i)! + 25 };
  if (!cols) return null;
  const c = cols;
  const area = lines.slice(0, hi >= 0 ? hi : 1).find((l) => looksLikeArea(l) && !/\?/.test(l.text))?.text ?? null;
  const rows: { text: string; ja: string; nei: string; comment: string }[] = [];
  let prevY = Infinity;
  for (const l of lines.slice(hi >= 0 ? hi + 1 : 0)) {
    if (hi < 0 && l.text === area) continue;
    const part = (from: number, to: number) => joinItems(l.items.filter((it) => it.x >= from - 5 && it.x < to - 5)).trim();
    const r = { text: part(-Infinity, c.ja), ja: part(c.ja, c.nei), nei: part(c.nei, c.comment), comment: part(c.comment, Infinity) };
    const last = rows[rows.length - 1];
    if (last && prevY - l.y < 12) (Object.keys(r) as (keyof typeof r)[]).forEach((k) => { last[k] = `${last[k]} ${r[k]}`.trim(); });
    else rows.push(r);
    prevY = l.y;
  }
  return {
    area, cols: c,
    questions: rows.filter((r) => r.text || r.comment).map((r) => {
      const both = !!r.ja && !!r.nei;
      return {
        text: r.text.replace(/:$/, ''), answer: both ? null : r.ja ? 'ja' : r.nei ? 'nei' : null,
        comment: [both ? 'Både Ja og Nei er krysset av' : '', r.comment].filter(Boolean).join(' · '),
        isText: !r.ja && !r.nei && /:$/.test(r.text),
      };
    }),
  };
}

const isStatusCol = (c: string) => /^status$/i.test(c.trim());

/** Sjekklisten: «Prosedyre» til venstre, status til høyre, «Måle-Id: n» under punktet, grå gruppelinjer. */
function readChecklist(pages: { n: number; lines: Line[] }[]): NorikAttachment[] {
  type Item = { area: string | null; group: string | null; text: string; status: string; measure: string; action: string; page: number; y: number; firstY: number };
  const items: Item[] = [];
  for (const { n, lines } of pages) {
    let area: string | null = null;
    const hi = lines.findIndex((l) => /^Prosedyre\b/.test(l.text) && /Status$/.test(l.text));
    if (hi < 0) continue;
    area = lines.slice(0, hi).find((l) => !l.text.includes(':'))?.text ?? null;
    const statusX = Math.min(...lines[hi].items.filter((it) => /Status/.test(it.str)).map((it) => it.x)) - 25;
    let cur: Item | null = null;
    for (const l of lines.slice(hi + 1)) {
      const st = joinItems(l.items.filter((it) => it.x >= statusX));
      const tx = joinItems(l.items.filter((it) => it.x < statusX));
      const mid = tx.match(/^Måle-Id:\s*(.+)$/);
      if (mid && cur) { cur.measure = mid[1].trim(); cur.y = l.y; continue; }
      const tid = tx.match(/^Tiltak[ -]?id:\s*(.+)$/i);
      if (tid && cur) { cur.action = (cur.action ? cur.action + ', ' : '') + tid[1].trim(); cur.y = l.y; continue; }
      if (cur && cur.y - l.y < 12 && !/\?$/.test(cur.text)) {
        cur.text = (cur.text + ' ' + tx).trim(); cur.status = (cur.status + ' ' + st).trim(); cur.y = l.y; continue;
      }
      if (cur && cur.y - l.y < 12 && !tx && st) { cur.status = (cur.status + ' ' + st).trim(); cur.y = l.y; continue; }
      cur = { area, group: null, text: tx, status: st, measure: '', action: '', page: n, y: l.y, firstY: l.y };
      items.push(cur);
    }
  }
  // Punkt delt over sideskift: siste punkt uten «?» og status + første punkt på neste side med liten forbokstav
  for (let i = items.length - 1; i > 0; i--) {
    const a = items[i - 1], b = items[i];
    if (b.page === a.page + 1 && !/\?$/.test(a.text) && !a.status && /^[a-zæøå(]/.test(b.text)) {
      a.text = `${a.text} ${b.text}`; a.status = b.status; a.measure ||= b.measure; a.action ||= b.action; items.splice(i, 1);
    }
  }
  // Linjer uten spørsmålstegn og uten status er gruppeoverskrifter
  let group: string | null = null; let area: string | null = null;
  const rows: Item[] = [];
  for (const it of items) {
    if (it.area !== area) { area = it.area; group = null; }
    if (!it.text && !it.status) continue;
    if (!/\?$/.test(it.text) && !it.status && !it.measure && !it.action) { group = it.text; continue; }
    rows.push({ ...it, group });
  }
  if (!rows.length) return [];
  const multiArea = new Set(rows.map((r) => r.area)).size > 1;
  const hasGroup = rows.some((r) => r.group); const hasMeasure = rows.some((r) => r.measure); const hasAction = rows.some((r) => r.action);
  const columns = [...(multiArea ? ['Område'] : []), ...(hasGroup ? ['Gruppe'] : []), 'Prosedyre', ...(hasMeasure ? ['Måle-Id'] : []), ...(hasAction ? ['Tiltak-Id'] : [])];
  return [{
    section: 'Sjekkliste', area: multiArea ? null : rows[0].area, kind: 'table', pages: [...new Set(rows.map((r) => r.page))],
    table: {
      columns, hasStatus: true,
      rows: rows.map((r) => ({
        cells: [...(multiArea ? [r.area ?? ''] : []), ...(hasGroup ? [r.group ?? ''] : []), r.text, ...(hasMeasure ? [r.measure] : []), ...(hasAction ? [r.action] : [])],
        status: r.status || null,
      })),
    },
  }];
}

/**
 * Finn vedleggene i rapporten.
 * @param sections sidene per seksjon (fra parseNorik)
 * @param pageItems tekstbitene per side (side 1 = indeks 0)
 */
export function extractAttachments(sections: { type: string; from: number; to: number }[], pageItems: TextItem[][]): NorikAttachment[] {
  const out: NorikAttachment[] = [];
  const pagesOf = (type: string) => sections.filter((s) => s.type === type).flatMap((s) => Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i));
  for (const sec of FIELD_SECTIONS) {
    let cols: YesNoCols | null = null;
    for (const n of pagesOf(sec)) {
      const yn: ReturnType<typeof readYesNo> = sec === 'Brannøvelse' ? readYesNo(bodyLines(pageItems[n - 1] ?? []), cols) : null;
      if (yn) {
        cols = yn.cols;
        if (!yn.questions.length) continue;
        const prev = out[out.length - 1];
        const cont = prev?.section === sec && !!prev.questions && prev.pages.includes(n - 1) && (yn.area === null || yn.area === prev.area)
          && !prev.questions.some((x) => x.text === yn.questions[0].text);
        if (cont) {
          // Spørsmål delt over sideskift: forrige side slutter uten «?» og neste begynner med liten bokstav
          const last = prev.questions![prev.questions!.length - 1]; const first = yn.questions[0];
          if (!last.isText && !/\?$/.test(last.text) && /^[a-zæøå(]/.test(first.text)) {
            last.text += ` ${first.text}`; last.answer ??= first.answer; last.comment = `${last.comment} ${first.comment}`.trim(); yn.questions.shift();
          }
          prev.questions!.push(...yn.questions); prev.pages.push(n);
        } else out.push({ section: sec, area: yn.area, kind: 'checklist', pages: [n], questions: yn.questions });
        continue;
      }
      const { area, fields } = readFields(bodyLines(pageItems[n - 1] ?? []));
      if (!fields.some((f) => !f.heading)) continue;
      const prev = out[out.length - 1];
      const firstLabel = fields.find((f) => !f.heading)!.label;
      // Neste side fortsetter forrige skjema, med mindre feltene begynner på nytt (f.eks. to sentraler)
      if (prev && prev.section === sec && (area === null || area === prev.area) && prev.pages.includes(n - 1) && prev.fields && !prev.fields.some((f) => f.label === firstLabel)) { prev.fields.push(...fields); prev.pages.push(n); }
      else out.push({ section: sec, area, kind: 'fields', pages: [n], fields });
    }
  }
  for (const sec of TABLE_SECTIONS) {
    const parts: { n: number; t: NonNullable<ReturnType<typeof readTable>> }[] = [];
    for (const n of pagesOf(sec)) { const t = readTable(bodyLines(pageItems[n - 1] ?? [])); if (t && t.rows.length) parts.push({ n, t }); }
    if (!parts.length) continue;
    // Samme kolonner på alle sidene → én tabell. Ulike områder → egen kolonne «Område».
    const sig = (cs: string[]) => cs.join('|');
    const bySig = new Map<string, typeof parts>();
    for (const p of parts) bySig.set(sig(p.t.columns), [...(bySig.get(sig(p.t.columns)) ?? []), p]);
    for (const ps of bySig.values()) {
      const cols = ps[0].t.columns;
      const areas = new Set(ps.map((p) => p.t.area));
      const hasGroups = ps.some((p) => p.t.groups.some(Boolean));
      const statusAt = cols.findIndex(isStatusCol);
      // Målinger: grå gruppelinjer er området («Hele bygget»)
      const groupCol = hasGroups ? (sec === 'Målinger' ? 'Område' : 'Gruppe') : null;
      const areaCol = areas.size > 1 && groupCol !== 'Område' ? 'Område' : null;
      const extra = [areaCol, groupCol].filter((x): x is string => !!x);
      const rows = ps.flatMap((p) => p.t.rows.map((r, i) => ({
        cells: [...(areaCol ? [p.t.area ?? ''] : []), ...(groupCol ? [p.t.groups[i] ?? ''] : []), ...r.filter((_, k) => k !== statusAt)],
        status: statusAt >= 0 ? r[statusAt] || null : null,
      })));
      out.push({
        section: sec, area: areas.size === 1 ? ps[0].t.area : null, kind: 'table', pages: ps.map((p) => p.n),
        table: { columns: [...extra, ...cols.filter((_, k) => k !== statusAt)], rows, hasStatus: statusAt >= 0 },
      });
    }
  }
  const chk = pagesOf('Sjekkliste').map((n) => ({ n, lines: bodyLines(pageItems[n - 1] ?? []) }));
  out.push(...readChecklist(chk));
  return out;
}
