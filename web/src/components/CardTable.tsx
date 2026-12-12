import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Table } from '@mantine/core';

/**
 * Tabell som blir til kort på smal skjerm (< 768 px).
 * Kolonneoverskriften settes som etikett over hver verdi (data-label), og første
 * kolonne med overskrift blir kortets tittel. Kolonner uten overskrift
 * (avkrysning, knapper) vises uten etikett. Stilene ligger i index.css (.ik-cards).
 */
export function CardTable({ minWidth, primary, children }: { minWidth?: number; primary?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => {
      const heads = [...root.querySelectorAll('thead tr:first-child th')].map((th) => (th.textContent ?? '').trim());
      const main = primary ? heads.indexOf(primary) : heads.findIndex((h) => h !== '');
      root.querySelectorAll('tbody tr').forEach((tr) => {
        let col = 0;
        [...tr.children].forEach((td) => {
          const h = (td as HTMLTableCellElement).colSpan > 1 ? '' : heads[col] ?? '';
          if (td.getAttribute('data-label') !== h) td.setAttribute('data-label', h);
          td.classList.toggle('ik-primary', col === main && (td as HTMLTableCellElement).colSpan === 1);
          col += (td as HTMLTableCellElement).colSpan || 1;
        });
      });
    };
    label();
    const obs = new MutationObserver(label);
    obs.observe(root, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [primary]);
  return (
    <div ref={ref} className="ik-cards">
      <Table.ScrollContainer minWidth={minWidth ?? 0}>{children}</Table.ScrollContainer>
    </div>
  );
}
