import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/*
 * Hvilke sider som ligger under i nettleserhistorikken. Nettleseren sier bare hvilket nummer vi står på,
 * så adressene huskes her (sessionStorage: overlever ny innlasting). Brukes for å holde veien tilbake kort,
 * også med telefonens egen tilbakeknapp.
 */
const KEY = 'ik.m.spor';
let trail: (string | undefined)[] = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); } catch { return []; } })();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(trail)); } catch { /* privat modus */ } };

export const historyIdx = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;
export function setTrail(idx: number, path: string) { trail[idx] = path; save(); }

export function useTrail() {
  const loc = useLocation();
  const type = useNavigationType();
  const path = loc.pathname + loc.search;
  useEffect(() => {
    const idx = historyIdx();
    if (type === 'PUSH') trail = trail.slice(0, idx);
    setTrail(idx, path);
  }, [path, type, loc.key]);
}

const IN_INSPECTION = /^\/m\/(kontroll|vedlegg|punkt)\//;
const bare = (p: string) => p.split('?')[0];

/** Nederste side i historikken som er sjekklisten til en av [ids], uten å gå forbi andre sider. Null når den ikke finnes. */
export function baseIndex(t: (string | undefined)[], idx: number, ids: string[]): number | null {
  const lists = ids.map((id) => `/m/kontroll/${id}`);
  let found: number | null = null;
  for (let k = idx; k >= 0; k--) {
    const p = t[k];
    if (!p || !IN_INSPECTION.test(p)) break;
    if (p.startsWith('/m/kontroll/')) { if (!lists.includes(bare(p))) break; found = k; }
  }
  return found;
}
export const findBase = (ids: string[]) => baseIndex(trail, historyIdx(), ids);

/** Antall steg tilbake til oversikten når det bare ligger kontrollsider imellom, ellers null. */
export function stepsHome(t: (string | undefined)[], idx: number): number | null {
  for (let k = idx; k >= 0; k--) {
    const p = t[k];
    if (p && bare(p) === '/m') return idx - k;
    if (!p || !IN_INSPECTION.test(p)) return null;
  }
  return null;
}
export const homeSteps = () => stepsHome(trail, historyIdx());
export const below = () => trail[historyIdx() - 1];

/** Går tilbake [n] steg og venter til nettleseren er framme. */
export function goBackSteps(n: number): Promise<void> {
  if (n <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { window.removeEventListener('popstate', done); clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, 1000);
    window.addEventListener('popstate', done);
    window.history.go(-n);
  });
}
