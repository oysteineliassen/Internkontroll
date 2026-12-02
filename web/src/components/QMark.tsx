import type { CSSProperties } from 'react';
import { Q_MARK_PATH } from '../lib/report/qmark';

/** Svak Q fra logoen som bakgrunnsdekor på mørke flater (som i profilens bannere). */
export function QMark({ style, className }: { style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className} style={{ position: 'absolute', pointerEvents: 'none', ...style }}>
      <path d={Q_MARK_PATH} fill="#3C3E53" />
    </svg>
  );
}
