import { Box, Text } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** Passer filen med accept-lista? («.pdf», «image/*», «application/pdf»). Tom liste = alt. */
export function accepts(file: File, accept?: string): boolean {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).some((a) =>
    a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a);
}

const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/**
 * Område man kan dra filer inn på. Viser en stiplet ramme med tekst mens filer dras over.
 * Filer som ikke passer [accept], hoppes over (onRejected får dem). Uten [multiple] brukes bare den første.
 */
export function DropFiles({ onFiles, onRejected, accept, multiple = true, disabled, label = 'Slipp filene her', children, style }: {
  onFiles: (files: File[]) => void; onRejected?: (files: File[]) => void; accept?: string; multiple?: boolean; disabled?: boolean;
  label?: string; children: ReactNode; style?: CSSProperties;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  if (disabled) return <>{children}</>;
  return (
    <Box pos="relative" style={style}
      onDragEnter={(e) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(e) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault(); e.stopPropagation(); depth.current = 0; setOver(false);
        const all = Array.from(e.dataTransfer.files);
        const ok = all.filter((f) => accepts(f, accept));
        const bad = all.filter((f) => !accepts(f, accept));
        if (bad.length) onRejected?.(bad);
        if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1));
      }}>
      {children}
      {over && (
        <Box pos="absolute" inset={0} style={{ zIndex: 50, pointerEvents: 'none', borderRadius: 'var(--mantine-radius-md)', border: '2px dashed var(--mantine-color-blue-5)',
          background: 'color-mix(in srgb, var(--mantine-color-blue-0) 85%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <IconUpload size={22} color="var(--mantine-color-blue-7)" />
          <Text fw={600} c="blue.8">{label}</Text>
        </Box>
      )}
    </Box>
  );
}
