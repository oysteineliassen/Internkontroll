import type { CheckpointBankItem, ChecklistItem } from './types';

/*
 * Søk i sjekkpunktbanken og i andre maler. Treffer tekst, kode, underområde og søkeord.
 * Ord forkortes til de første fem bokstavene, så «dørmagneten» treffer «dørmagnet»,
 * og vanlige småord ignoreres. Tekst teller mer enn søkeord.
 */
const STOP = new Set(['og', 'i', 'på', 'til', 'men', 'ikke', 'er', 'en', 'et', 'av', 'som', 'for', 'med', 'etter', 'den', 'det', 'har', 'lite', 'fullt', 'ingen', 'fra', 'ved']);
export const tokens = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().match(/[a-zæøå0-9/]+/g)?.filter((t) => t.length > 2 && !STOP.has(t)) ?? [];

function score(query: string[], text: string[], extra: string[], code: string | null, raw: string) {
  let sc = 0;
  for (const t of query) {
    const stem = t.slice(0, 5);
    if (text.some((h) => h.startsWith(stem))) sc += 2;
    if (extra.some((h) => h.startsWith(stem))) sc += 1.5;
  }
  if (code && raw.toLowerCase().replace(/\s/g, '').includes(code.toLowerCase())) sc += 10;
  return sc;
}

/** Synlig for kontrollør: alt unntatt utgåtte (forslag vises bare for den som foreslo – styres av databasen). */
export const usableInField = (b: Pick<CheckpointBankItem, 'status' | 'deleted_at'>) => b.deleted_at == null && b.status !== 'utgatt';

/** Etter kode, tallene som tall (BA-2 før BA-10). Punkter uten kode sist. */
export const byCode = (a: Pick<CheckpointBankItem, 'code' | 'sort_order'>, b: Pick<CheckpointBankItem, 'code' | 'sort_order'>) =>
  (!a.code ? 1 : 0) - (!b.code ? 1 : 0)
  || (a.code ?? '').localeCompare(b.code ?? '', 'nb', { numeric: true, sensitivity: 'base' })
  || a.sort_order - b.sort_order;

export interface BankHit { item: CheckpointBankItem; score: number }
export function searchBank(items: CheckpointBankItem[], query: string, fag?: string | null, limit = 40): BankHit[] {
  const q = tokens(query);
  const list = items.filter((b) => usableInField(b) && (!fag || b.fag === fag || b.fag === 'felles'));
  if (!q.length && !/[a-z]{2}-\d/i.test(query)) {
    return list.sort(byCode).slice(0, limit).map((item) => ({ item, score: 0 }));
  }
  return list
    .map((item) => ({ item, score: score(q, tokens(item.text), tokens(`${item.keywords ?? ''} ${item.area ?? ''} ${item.guidance ?? ''}`), item.code, query) }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || byCode(a.item, b.item))
    .slice(0, limit);
}

export interface TemplateHit { item: ChecklistItem; templateName: string; score: number }
export function searchTemplates(items: (ChecklistItem & { templateName: string })[], query: string, limit = 20): TemplateHit[] {
  const q = tokens(query);
  if (!q.length) return [];
  return items
    .map((item) => ({ item, templateName: item.templateName, score: score(q, tokens(item.text), tokens(`${item.section ?? ''} ${item.guidance ?? ''}`), null, query) }))
    .filter((h) => h.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Hjelpetekst for kontrolløren: når, metode og kriterium samlet. */
export const bankGuidance = (b: Pick<CheckpointBankItem, 'applies_when' | 'guidance' | 'criterion'>) =>
  [b.applies_when && `Gjelder: ${b.applies_when}`, b.guidance, b.criterion && `Vurderes mot: ${b.criterion}`].filter(Boolean).join('\n') || null;
