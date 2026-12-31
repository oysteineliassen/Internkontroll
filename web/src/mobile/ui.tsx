import { ActionIcon, Box, Button, Group, Image, Indicator, Modal, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  IconArrowLeft, IconBuildingSkyscraper, IconCamera, IconCheck, IconPhoto, IconChevronDown, IconChevronUp, IconCloudDownload,
  IconCloudUpload, IconDots, IconMinus, IconPencil, IconQuestionMark, IconX, type Icon,
} from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type AttachmentRow, localDb } from '../offline/localdb';
import { downloadOne, downloadOriginal } from '../offline/sync';
import { type DraftPhoto, localOriginal, saveMarkup } from '../offline/repo';
import { PhotoMarkup } from '../components/PhotoMarkup';
import { loadImage, type Markup } from '../lib/markup';
import { notifyError, notifyOk } from './util';
import type { LocalAttachment } from '../offline/repo';

export const C = {
  header: '#2B2D42', accent: '#EB1846', onHeader: '#FFFFFF', onHeaderDim: '#8D99AE', page: '#EDF2F4', line: '#E6EAEF',
  ok: '#2E7D32', avvik: '#C62828', ia: '#616161', ik: '#B9770E', obs: '#2E86C1', anb: '#7D3C98', maling: '#138D75', group: '#EEF1F5',
};

/**
 * Hele mobilskjermen: topp (fast), innhold (ruller), bunn (fast).
 * [scrollKey]: husker hvor langt brukeren har scrollet (f.eks. i sjekklisten), også etter et besøk i et sjekkpunkt.
 */
export function Screen({ top, bottom, children, scrollKey }: { top: ReactNode; bottom?: ReactNode; children: ReactNode; scrollKey?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !scrollKey) return;
    let want = 0;
    try { want = Number(sessionStorage.getItem(`ik.scroll.${scrollKey}`) ?? 0); } catch { /* privat modus */ }
    // Innholdet lastes asynkront: prøv til siden er høy nok (maks ~1 s)
    let tries = 0;
    const restore = () => { if (!want) return; el.scrollTop = want; if (el.scrollTop < want - 2 && tries++ < 20) setTimeout(restore, 50); };
    restore();
    const save = () => { try { sessionStorage.setItem(`ik.scroll.${scrollKey}`, String(el.scrollTop)); } catch { /* privat modus */ } };
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [scrollKey]);
  return (
    <Box style={{ display: 'flex', flexDirection: 'column', height: '100dvh', background: C.page }}>
      <Box style={{ flex: 'none' }}>{top}</Box>
      <Box ref={ref} style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>{children}</Box>
      {bottom && <Box style={{ flex: 'none' }}>{bottom}</Box>}
    </Box>
  );
}

/** Mørk topplinje (som i Norik). */
export function DarkHeader({ title, onBack, left, right, transparent }: { title: string; onBack?: () => void; left?: ReactNode; right?: ReactNode; transparent?: boolean }) {
  return (
    <Group h={56} px={8} gap={6} wrap="nowrap" style={{ background: transparent ? 'transparent' : C.header, color: C.onHeader, paddingTop: 'env(safe-area-inset-top)'}}>
      {onBack ? <ActionIcon variant="transparent" c="white" size="lg" onClick={onBack} aria-label="Tilbake"><IconArrowLeft /></ActionIcon> : left}
      <Text fw={600} size="lg" style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} pl={onBack || left ? 0 : 8}>{title}</Text>
      {right}
    </Group>
  );
}

/** Bunnlinje med «…»-knapp i midten. */
export function BottomBar({ onMenu, left, right, center }: { onMenu: () => void; left?: ReactNode; right?: ReactNode; center?: ReactNode }) {
  return (
    <Group h={64} justify="space-evenly" wrap="nowrap" style={{ background: 'white', borderTop: `1px solid ${C.line}`, paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'content-box' }}>
      <Box w={56} style={{ display: 'flex', justifyContent: 'center' }}>{left}</Box>
      <UnstyledButton onClick={onMenu} aria-label="Meny" style={{ width: 64, height: 46, borderRadius: 12, background: C.header, color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {center ?? <IconDots />}
      </UnstyledButton>
      <Box w={56} style={{ display: 'flex', justifyContent: 'center' }}>{right}</Box>
    </Group>
  );
}

/** Knapp på bunnlinjen: symbol med kort tekst under. */
export function BarButton({ icon: Ico, label, name, disabled, onClick }: { icon: Icon; label: string; name: string; disabled?: boolean; onClick: () => void }) {
  return (
    <UnstyledButton onClick={onClick} disabled={disabled} aria-label={name} style={{ width: 56, height: 52, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, opacity: disabled ? 0.35 : 1 }}>
      <Ico size={24} color={C.header} />
      <Text size="11px" fw={600} c={C.header} lh={1.3}>{label}</Text>
    </UnstyledButton>
  );
}

/** Rolig linje over bunnlinjen: hva som ble gjort, med «Angre». Forsvinner av seg selv. */
export function UndoBar({ text, onUndo, onDone }: { text: string; onUndo: () => void; onDone: () => void }) {
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => { const t = setTimeout(() => done.current(), 8000); return () => clearTimeout(t); }, []);
  return (
    <Box style={{ position: 'relative' }}>
      <Group role="status" justify="space-between" wrap="nowrap" gap={8} pl={16} pr={6} py={6} style={{ position: 'absolute', left: 12, right: 12, bottom: 10, borderRadius: 10, background: C.header, color: 'white', zIndex: 5 }}>
        <Text size="sm">{text}</Text>
        <UnstyledButton onClick={onUndo} px={12} py={8} style={{ flex: 'none', color: 'white' }}><Text size="sm" fw={700} td="underline">Angre</Text></UnstyledButton>
      </Group>
    </Box>
  );
}

export interface MenuItem { label: string; icon?: Icon; color?: string; disabled?: boolean; divider?: boolean; onClick: () => void }

/** «…»-meny (som i Norik). */
export function ActionMenu({ opened, onClose, items }: { opened: boolean; onClose: () => void; items: (MenuItem | null | false)[] }) {
  return (
    <Modal opened={opened} onClose={onClose} withCloseButton={false} centered padding={0} radius="md" size="sm" zIndex={400}>
      <Stack gap={0} py={6}>
        {items.filter(Boolean).map((it) => {
          const m = it as MenuItem;
          return (
            <Box key={m.label}>
              {m.divider && <Box my={4} style={{ borderTop: `1px solid ${C.line}` }} />}
              <UnstyledButton w="100%" px={20} py={14} disabled={m.disabled} onClick={() => { onClose(); m.onClick(); }}
                style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: m.disabled ? 0.4 : 1 }}>
                <Box w={22}>{m.icon && <m.icon size={22} color={m.color ?? '#5F6B7A'} />}</Box>
                <Text fw={600}>{m.label}</Text>
              </UnstyledButton>
            </Box>
          );
        })}
      </Stack>
    </Modal>
  );
}

export const RESULT_LABEL: Record<string, string> = { ok: 'OK', avvik: 'Avvik', ia: 'Ikke aktuelt', ik: 'Ikke kontrollert' };

/** Rund statusknapp: tom, OK, avvik, IA, ikke kontrollert. */
export function ResultCircle({ result, onClick, size = 36 }: { result: string | null | undefined; onClick?: () => void; size?: number }) {
  const map: Record<string, [string, Icon]> = { ok: [C.ok, IconCheck], avvik: [C.avvik, IconX], ia: [C.ia, IconMinus], ik: [C.ik, IconQuestionMark] };
  const [color, Ico] = result ? map[result] ?? ['#ADB5BD', IconCheck] : ['#ADB5BD', IconCheck];
  return (
    <UnstyledButton aria-label={result ? RESULT_LABEL[result] : 'Ikke besvart'} disabled={!onClick}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      style={{ width: size, height: size, flex: 'none', borderRadius: '50%', border: `1.5px solid ${color}`, background: result ? `${color}1F` : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Ico size={size * 0.55} color={color} stroke={2.2} />
    </UnstyledButton>
  );
}

export function CounterTile({ count, label, icon: Ico, color, onClick }: { count: number; label: string; icon: Icon; color: string; onClick: () => void }) {
  const on = count > 0;
  return (
    <UnstyledButton onClick={onClick} style={{ flex: 1, minWidth: 0, borderRadius: 8, padding: '8px 2px', textAlign: 'center',
      background: on ? `${color}24` : 'white', border: `1px solid ${on ? `${color}66` : C.line}` }}>
      <Group gap={4} justify="center"><Ico size={14} color={on ? color : '#5F6B7A'} /><Text fw={700} c={on ? color : undefined}>{count}</Text></Group>
      <Text size="10px" c={on ? color : 'dimmed'} truncate>{label}</Text>
    </UnstyledButton>
  );
}

export function GroupHeader({ title, sub, count, collapsed, onToggle, right }: { title: string; sub?: ReactNode; count?: number; collapsed: boolean; onToggle: () => void; right?: ReactNode }) {
  return (
    // Avitell-stil: diskret overskrift med store bokstaver på sidebakgrunnen (ikke grå stripe)
    <Group px={16} pt={14} pb={6} gap={8} wrap="nowrap" onClick={onToggle} style={{ cursor: 'pointer' }}>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text fw={700} size="xs" tt="uppercase" c="#5F6B7A" style={{ letterSpacing: 0.6 }} truncate>{title}</Text>
        {sub}
      </Box>
      {count != null && <Text size="xs" c="dimmed">{count}</Text>}
      {right}
      {collapsed ? <IconChevronDown size={16} color="#8D99AE" /> : <IconChevronUp size={16} color="#8D99AE" />}
    </Group>
  );
}

/** Rad i liste (hvit, strek under). */
export function Row({ children, onClick, pl = 12 }: { children: ReactNode; onClick?: () => void; pl?: number }) {
  return (
    <Group pl={pl} pr={12} py={10} gap={10} wrap="nowrap" onClick={onClick}
      style={{ background: 'white', borderBottom: `1px solid ${C.line}`, cursor: onClick ? 'pointer' : undefined }}>
      {children}
    </Group>
  );
}

/** Kort i lister (startsiden, tiltak): hvit, avrundet, med luft rundt. */
export function ListCard({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <Box mx={12} mb={10} p={12} onClick={onClick}
      style={{ background: 'white', borderRadius: 14, border: `1px solid ${C.line}`, boxShadow: '0 1px 2px rgba(43,45,66,0.06)', cursor: onClick ? 'pointer' : undefined }}>
      {children}
    </Box>
  );
}

/** URL til bilde lagret lokalt (IndexedDB). */
export function useBlobUrl(attachmentId: string | null | undefined): string | null {
  const file = useLiveQuery(() => (attachmentId ? localDb().files.get(attachmentId) : undefined), [attachmentId]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file?.blob) { setUrl(null); return; }
    const u = URL.createObjectURL(file.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

export function Thumb({ attachmentId, size = 64, round = false }: { attachmentId: string | null | undefined; size?: number; round?: boolean }) {
  const url = useBlobUrl(attachmentId);
  return (
    <Box w={size} h={size} style={{ flex: 'none', borderRadius: round ? '50%' : 6, overflow: 'hidden', background: '#E9ECEF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {url ? <Image src={url} w={size} h={size} fit="cover" /> : <IconBuildingSkyscraper size={size * 0.4} color="#868E96" />}
    </Box>
  );
}

/** Skjult filvelger: kamera (capture) eller galleri. Returnerer funksjon som åpner den. */
/**
 * Bildevelger: «Ta bilde» (kamera) eller «Velg fra galleri» (flere bilder samtidig).
 * [camera] = false hopper over valget og åpner galleriet direkte.
 */
/** Melding om at noe som ikke var lagret, er hentet fram igjen. */
export function DraftNotice({ text, onDiscard }: { text: string; onDiscard: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <Group justify="space-between" wrap="nowrap" gap={8} px={12} py={6} style={{ borderRadius: 10, background: '#FFF6E5', border: '1px solid #F0C36D' }}>
      <Text size="sm" c="#5a3d00">{text}</Text>
      <Button size="compact-sm" variant="subtle" color="red" style={{ flex: 'none' }} onClick={() => setAsk(true)}>Forkast</Button>
      <Modal opened={ask} onClose={() => setAsk(false)} title="Forkaste utkastet?" centered zIndex={400}>
        <Text size="sm">Det du ikke har lagret, slettes og kan ikke hentes tilbake.</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setAsk(false)}>Behold</Button>
          <Button color="red" onClick={() => { setAsk(false); onDiscard(); }}>Forkast utkastet</Button>
        </Group>
      </Modal>
    </Group>
  );
}

/** Åpne kameraet automatisk én gang når «on» blir sann (input-elementet kan komme litt etter). */
export function useAutoCamera(on: boolean, camera: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!on) { done.current = false; return; }
    if (done.current) return;
    done.current = true;
    const t = setTimeout(camera, 250);
    return () => clearTimeout(t);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useFilePicker(onFile: (f: File, count: number) => void, camera = true): [() => void, ReactNode, () => void] {
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const [choose, setChoose] = useState(false);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.currentTarget.files ?? [])];
    e.currentTarget.value = '';
    files.forEach((f) => onFile(f, files.length));
  };
  const node = (
    <>
      <input ref={camRef} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={pick} />
      <input ref={galRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={pick} />
      <ActionMenu opened={choose} onClose={() => setChoose(false)} items={[
        { label: 'Ta bilde', icon: IconCamera, onClick: () => camRef.current?.click() },
        { label: 'Velg fra galleri', icon: IconPhoto, onClick: () => galRef.current?.click() },
      ]} />
    </>
  );
  // Tredje verdi: åpne kameraet direkte (uten valget kamera/galleri)
  return [() => (camera ? setChoose(true) : galRef.current?.click()), node, () => camRef.current?.click()];
}

/** Bilderad med kameraknapp; trykk viser stort, langt trykk/✕ sletter (bare usynkede). */
export function PhotoStrip({ photos, onAdd, onDelete, autoCamera }: {
  photos: LocalAttachment[];
  /** Åpne kameraet med en gang (nytt avvik: bilde først, så tekst). */
  autoCamera?: boolean;
  /** Returnerer id-en til det nye bildet, så det kan åpnes for markering med en gang. */
  onAdd?: (f: File) => Promise<string | void> | void;
  onDelete?: (a: LocalAttachment) => void;
}) {
  const [viewing, setViewing] = useState<LocalAttachment | null>(null);
  const [marking, setMarking] = useState<{ a: LocalAttachment; fresh?: boolean } | null>(null);
  // Markering er lov der bilder kan legges til eller slettes (ikke på låste/fullførte)
  const editable = !!onAdd || !!onDelete;
  const [open, input, camera] = useFilePicker(async (f, count) => {
    const id = await onAdd?.(f);
    // Ett nytt bilde: åpne markering med en gang («Hopp over» lar det være umarkert)
    if (typeof id === 'string' && count === 1) {
      const a = (await localDb().t('attachments').get(id)) as unknown as LocalAttachment | undefined;
      if (a) setMarking({ a, fresh: true });
    }
  });
  useAutoCamera(!!autoCamera && !!onAdd, camera);
  return (
    <>
      <Group gap={8} py={6} wrap="nowrap" style={{ overflowX: 'auto' }}>
        {photos.map((p) => (
          <Indicator key={p.id} disabled={p._file !== 'LOCAL_PENDING' && p._file !== 'FAILED'} size={18} offset={4} color={p._file === 'FAILED' ? 'red' : 'orange'}
            label={<IconCloudUpload size={11} />}>
            <UnstyledButton onClick={() => setViewing(p)}>
              {p._file === 'REMOTE_ONLY'
                ? <Box w={72} h={72} style={{ borderRadius: 6, background: '#E9ECEF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconCloudDownload color="#868E96" /></Box>
                : <Thumb attachmentId={p.id} size={72} />}
            </UnstyledButton>
          </Indicator>
        ))}
        {onAdd && (
          <UnstyledButton onClick={open} aria-label="Ta bilde" style={{ width: 72, height: 72, flex: 'none', borderRadius: 6, border: '1px dashed #ADB5BD', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconCamera color="#5F6B7A" />
          </UnstyledButton>
        )}
      </Group>
      {input}
      <Modal opened={viewing != null} onClose={() => setViewing(null)} size="xl" padding="xs" withCloseButton={false} centered>
        {viewing && <BigPhoto a={viewing} />}
        <Group justify="space-between" mt="xs">
          {viewing && onDelete && viewing.updated_at == null
            ? <UnstyledButton c="red" onClick={() => { onDelete(viewing); setViewing(null); }}><Text c="red" fw={600}>Slett bilde</Text></UnstyledButton>
            : <span />}
          {viewing && editable && viewing._file !== 'REMOTE_ONLY' && (
            <Button size="sm" color="dark" leftSection={<IconPencil size={16} />} onClick={() => { setMarking({ a: viewing }); setViewing(null); }}>
              {viewing.original_path ? 'Endre markering' : 'Marker'}
            </Button>
          )}
          <UnstyledButton onClick={() => setViewing(null)}><Text fw={600}>Lukk</Text></UnstyledButton>
        </Group>
      </Modal>
      {marking && <MarkupHost a={marking.a} fresh={marking.fresh} onClose={() => setMarking(null)} />}
    </>
  );
}

/** Åpner markering rett etter at et nytt bilde er tatt: mark(id) etter addPhoto. Node må rendres. */
export function useMarkNew(): [(id: string | void) => Promise<void>, ReactNode] {
  const [a, setA] = useState<LocalAttachment | null>(null);
  const mark = async (id: string | void) => {
    if (typeof id !== 'string') return;
    const row = (await localDb().t('attachments').get(id)) as unknown as LocalAttachment | undefined;
    if (row) setA(row);
  };
  return [mark, a ? <MarkupHost a={a} fresh onClose={() => setA(null)} /> : null];
}

/** Åpner markering for et bilde i appen: originalen (lokalt eller lastet ned) + tidligere figurer. */
function MarkupHost({ a, fresh, onClose }: { a: LocalAttachment; fresh?: boolean; onClose: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const blob = (await localOriginal(a)) ?? (await downloadOriginal(a as unknown as AttachmentRow));
        const im = await loadImage(blob);
        if (!off) setImg(im);
      } catch (e) { notifyError(e); onClose(); }
    })();
    return () => { off = true; };
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <PhotoMarkup image={img} initial={a.annotations} skipLabel={fresh ? 'Hopp over' : undefined} onClose={onClose}
      onSave={async (blob, m) => {
        try {
          if (m.shapes.length === 0 && !a.original_path) { onClose(); return; } // ingenting å lagre
          await saveMarkup(a, blob, m); notifyOk('Markeringen er lagret'); onClose();
        } catch (e) { notifyError(e); }
      }} />
  );
}

/**
 * Bilder i et skjema som ikke er lagret ennå (hurtigavvik, utbedring): kan markeres før lagring.
 * Ett nytt kamerabilde åpner markeringen med en gang; trykk på et miniatyrbilde for å markere/endre.
 */
export function useDraftPhotos() {
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [editing, setEditing] = useState<{ i: number; fresh: boolean } | null>(null);
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(p.marked ?? p.file)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const add = (f: File, count: number) => setPhotos((l) => {
    if (count === 1) setEditing({ i: l.length, fresh: true });
    return [...l, { file: f }];
  });
  const cur = editing ? photos[editing.i] : undefined;
  const node = cur && editing ? (
    <DraftMarkup key={editing.i} p={cur} fresh={editing.fresh} onClose={() => setEditing(null)}
      onDone={(marked, markup) => {
        const i = editing.i;
        setPhotos((l) => l.map((x, j) => (j !== i ? x : markup.shapes.length ? { ...x, marked, markup } : { file: x.file })));
        setEditing(null);
      }} />
  ) : null;
  return {
    photos, urls, add, node,
    reset: (l: DraftPhoto[] = []) => { setPhotos(l); setEditing(null); },
    remove: (i: number) => setPhotos((l) => l.filter((_, j) => j !== i)),
    edit: (i: number) => setEditing({ i, fresh: false }),
  };
}

function DraftMarkup({ p, fresh, onDone, onClose }: { p: DraftPhoto; fresh: boolean; onDone: (marked: Blob, m: Markup) => void; onClose: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let off = false;
    loadImage(p.file).then((im) => { if (!off) setImg(im); }, (e) => { notifyError(e); onClose(); });
    return () => { off = true; };
  }, [p.file]); // eslint-disable-line react-hooks/exhaustive-deps
  return <PhotoMarkup image={img} initial={p.markup} skipLabel={fresh ? 'Hopp over' : undefined} onClose={onClose} onSave={onDone} />;
}

function BigPhoto({ a }: { a: LocalAttachment }) {
  const url = useBlobUrl(a.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (url) return <Image src={url} radius="sm" />;
  return (
    <Stack p="md" gap="xs" align="flex-start">
      <Text size="sm">Bildet er ikke på telefonen. Bare bilder fra dine egne kontroller, avvik og ordre lastes ned automatisk.</Text>
      <Button size="xs" color="dark" loading={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try { await downloadOne(a as unknown as AttachmentRow); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
      }}>Last ned bildet</Button>
      {err && <Text size="xs" c="red">{err}</Text>}
    </Stack>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <Text c="dimmed" ta="center" p="xl" size="sm">{children}</Text>;
}

/** Merke på sjekkpunkt som ikke ble kontrollert ved forrige kontroll (rødt når det har skjedd flere ganger på rad). */
export function CarryTag({ times }: { times: number }) {
  const red = times >= 2;
  return (
    <Text span size="xs" fw={600} px={6} py={1} style={{ borderRadius: 4, display: 'inline-block', color: red ? C.avvik : C.ik, background: red ? '#FDECEC' : '#FFF6E5' }}>
      {red ? `Ikke kontrollert ${times} ganger på rad` : 'Ikke kontrollert sist'}
    </Text>
  );
}

/** Filterknapp (pille). */
export function Chip({ active, color = C.header, onClick, children }: { active: boolean; color?: string; onClick: () => void; children: ReactNode }) {
  return (
    <UnstyledButton onClick={onClick} px={10} py={4} fz="xs"
      style={{ borderRadius: 14, border: `1px solid ${active ? color : C.line}`, background: active ? color : 'white', color: active ? 'white' : undefined }}>
      {children}
    </UnstyledButton>
  );
}
