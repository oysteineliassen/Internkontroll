/**
 * Liten XML-leser for konfigurasjonsfiler (elementer og attributter, tekst ignoreres stort sett).
 * Egen leser så den virker både i nettleseren og i testene (Node har ikke DOMParser).
 */
export interface XNode { tag: string; attrs: Record<string, string>; children: XNode[]; parent: XNode | null; text: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m);

/** Dekoder bytes etter XML-deklarasjonen (UTF-8 som standard). */
export function decodeXml(bytes: Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const enc = /encoding=["']([\w-]+)["']/i.exec(head)?.[1]?.toLowerCase();
  const label = enc && /8859-1|latin|1252/.test(enc) ? 'windows-1252' : enc && /utf-16/.test(enc) ? 'utf-16le' : 'utf-8';
  return new TextDecoder(label).decode(bytes);
}

export function parseXml(src: string): XNode {
  const root: XNode = { tag: '#root', attrs: {}, children: [], parent: null, text: '' };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[2]) { if (cur.parent) cur = cur.parent; continue; }
    if (m[3]) {
      const attrs: Record<string, string> = {};
      let a: RegExpExecArray | null;
      attrRe.lastIndex = 0;
      while ((a = attrRe.exec(m[4] ?? ''))) attrs[a[1]] = unescape(a[2] ?? a[3] ?? '');
      const node: XNode = { tag: m[3], attrs, children: [], parent: cur, text: '' };
      cur.children.push(node);
      if (!m[5]) cur = node;
      continue;
    }
    if (m[1] != null) cur.text += m[1];
    else if (m[6] && m[6].trim()) cur.text += unescape(m[6]);
  }
  return root.children.find((c) => c.tag) ?? root;
}

/** Alle etterkommere (dybde først), evt. bare med gitt tag. */
export function* walk(n: XNode, tag?: string): Generator<XNode> {
  for (const c of n.children) {
    if (!tag || c.tag === tag) yield c;
    yield* walk(c, tag);
  }
}
export const all = (n: XNode, tag: string) => [...walk(n, tag)];
export const first = (n: XNode, tag: string) => walk(n, tag).next().value as XNode | undefined;
export function ancestor(n: XNode, tag: string): XNode | undefined {
  for (let p = n.parent; p; p = p.parent) if (p.tag === tag) return p;
  return undefined;
}
