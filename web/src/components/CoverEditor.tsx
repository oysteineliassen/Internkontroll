import { Button, Group, Loader, Modal, Slider, Stack, Text } from '@mantine/core';
import { IconZoomIn, IconZoomOut } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useMe } from '../lib/auth';
import { uploadPhoto } from '../lib/photos';
import { BUCKET, supabase } from '../lib/supabase';
import type { Attachment } from '../lib/types';
import { notifyError, notifyOk } from './Ui';

/** Utsnitt av forsidebildet: 16:10 passer både oversikten og rapportforsiden. */
export const COVER_ASPECT = 16 / 10;
const W = 560; const H = Math.round(W / COVER_ASPECT);
const OUT_W = 1600;
/** Utsnitt lagres med henvisning til originalen, så man alltid justerer fra fullt bilde. */
export const CROP_PREFIX = 'utsnitt:';

/** Originalen bak gjeldende forsidebilde (det nyeste). */
export function coverOriginal(covers: Attachment[] | undefined): Attachment | null {
  const cur = covers?.[0];
  if (!cur) return null;
  const ref = cur.caption?.startsWith(CROP_PREFIX) ? cur.caption.slice(CROP_PREFIX.length) : null;
  return (ref && covers!.find((c) => c.id === ref)) || cur;
}

/** Begrens forskyvning så bildet alltid dekker rammen. */
export function clampPan(x: number, y: number, iw: number, ih: number, scale: number) {
  const w = iw * scale, h = ih * scale;
  return { x: Math.min(0, Math.max(W - w, x)), y: Math.min(0, Math.max(H - h, y)) };
}

export function CoverEditor({ buildingId, original, onClose, onSaved }: {
  buildingId: string; original: Attachment; onClose: () => void; onSaved: () => void;
}) {
  const { orgId } = useMe();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Hent originalen som blob (ingen CORS-problemer ved utklipp)
  useEffect(() => {
    let url = ''; let alive = true;
    supabase.storage.from(BUCKET).download(original.storage_path).then(({ data, error }) => {
      if (error || !data) { notifyError(error?.message ?? 'Fant ikke bildet'); return; }
      url = URL.createObjectURL(data);
      const i = new Image();
      i.onload = () => { if (!alive) return; setImg(i); const s0 = Math.max(W / i.naturalWidth, H / i.naturalHeight); setPan({ x: (W - i.naturalWidth * s0) / 2, y: (H - i.naturalHeight * s0) / 2 }); };
      i.src = url;
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [original.storage_path]);

  const base = img ? Math.max(W / img.naturalWidth, H / img.naturalHeight) : 1;
  const scale = base * zoom;

  function setZoomAt(z: number, cx = W / 2, cy = H / 2) {
    if (!img) return;
    const nz = Math.min(5, Math.max(1, z));
    const k = (base * nz) / scale;
    setPan(clampPan(cx - (cx - pan.x) * k, cy - (cy - pan.y) * k, img.naturalWidth, img.naturalHeight, base * nz));
    setZoom(nz);
  }

  async function save() {
    if (!img) return;
    setBusy(true);
    try {
      const sx = -pan.x / scale, sy = -pan.y / scale, sw = W / scale, sh = H / scale;
      const ow = Math.min(OUT_W, Math.round(sw)), oh = Math.round(ow / COVER_ASPECT);
      const c = document.createElement('canvas'); c.width = ow; c.height = oh;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, ow, oh);
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Kunne ikke lage bildet'))), 'image/jpeg', 0.9));
      await uploadPhoto(orgId, { table: 'buildings', id: buildingId }, blob, 'forside', { caption: CROP_PREFIX + original.id, maxSide: OUT_W });
      notifyOk('Utsnittet er lagret');
      onSaved(); onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Modal opened onClose={onClose} title="Juster forsidebilde" size={W + 40}>
      <Stack>
        <Text size="sm" c="dimmed">Dra i bildet for å flytte, og bruk glidebryteren eller musehjulet for å zoome. Utsnittet brukes på oversikten og forsiden av rapportene.</Text>
        <div
          style={{ width: '100%', maxWidth: W, aspectRatio: `${W} / ${H}`, position: 'relative', overflow: 'hidden', borderRadius: 8, background: 'var(--mantine-color-gray-2)', cursor: drag.current ? 'grabbing' : 'grab', touchAction: 'none', userSelect: 'none' }}
          onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; }}
          onPointerMove={(e) => {
            if (!drag.current || !img) return;
            const k = W / (e.currentTarget as HTMLElement).clientWidth; // skjermpiksler → rammepiksler
            setPan(clampPan(drag.current.px + (e.clientX - drag.current.x) * k, drag.current.py + (e.clientY - drag.current.y) * k, img.naturalWidth, img.naturalHeight, scale));
          }}
          onPointerUp={() => { drag.current = null; }}
          onWheel={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const k = W / r.width;
            setZoomAt(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), (e.clientX - r.left) * k, (e.clientY - r.top) * k);
          }}
          aria-label="Utsnitt"
        >
          {img ? (
            <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
              <image href={img.src} x={pan.x} y={pan.y} width={img.naturalWidth * scale} height={img.naturalHeight * scale} preserveAspectRatio="none" />
            </svg>
          ) : <Group justify="center" h="100%"><Loader size="sm" /></Group>}
        </div>
        <Group gap="xs" wrap="nowrap">
          <IconZoomOut size={18} />
          <Slider style={{ flex: 1 }} min={1} max={5} step={0.01} value={zoom} onChange={(v) => setZoomAt(v)} label={(v) => `${Math.round(v * 100)} %`} aria-label="Zoom" />
          <IconZoomIn size={18} />
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
          <Button onClick={save} loading={busy} disabled={!img}>Lagre utsnitt</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
