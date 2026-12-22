/*
 * Lar en side stoppe «tilbake» i nettleseren/telefonen før ruteren bytter side.
 * Må importeres først i main.tsx: lyttere på window kjøres i den rekkefølgen de er registrert,
 * og denne må ligge foran ruterens egen.
 */
type Guard = (e: PopStateEvent) => boolean;
let guard: Guard | null = null;

window.addEventListener('popstate', (e) => { if (guard?.(e)) e.stopImmediatePropagation(); });

/** [g] returnerer true når hendelsen skal stoppes. Returnerer en funksjon som fjerner vakten. */
export function setBackGuard(g: Guard): () => void {
  guard = g;
  return () => { if (guard === g) guard = null; };
}
