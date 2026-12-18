import { ActionIcon, Anchor, Badge, Button, Menu, Breadcrumbs, Group, Image, Loader, Modal, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import classes from './Ui.module.css';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { INSPECTION_STATUS, categoryInfo, statusColor, statusLabel } from '../lib/labels';
import type { InstallationWithPlace } from '../lib/types';
import { originalUrl, saveMarkupWeb, useSignedUrls } from '../lib/photos';
import { loadImage } from '../lib/markup';
import { PhotoMarkup } from './PhotoMarkup';
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react';
import type { Attachment } from '../lib/types';

/** «⋯»-meny øverst til høyre for sjeldne valg (f.eks. Slett), så toppen blir roligere. */
export function MoreMenu({ items }: { items: ({ label: string; icon?: ReactNode; onClick: () => void; danger?: boolean } | false | null | undefined)[] }) {
  const list = items.filter((x): x is { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean } => !!x);
  if (!list.length) return null;
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target><ActionIcon variant="default" size={36} aria-label="Flere valg"><IconDots size={18} /></ActionIcon></Menu.Target>
      <Menu.Dropdown>
        {list.map((it) => (
          <Menu.Item key={it.label} color={it.danger ? 'red' : undefined} leftSection={it.icon ?? (it.danger ? <IconTrash size={16} /> : undefined)} onClick={it.onClick}>{it.label}</Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

export function PageHeader({ title, crumbs, actions, subtitle }: {
  title: ReactNode; crumbs?: { label: string; to?: string }[]; actions?: ReactNode; subtitle?: ReactNode;
}) {
  return (
    <Stack gap={6} mb="xl">
      {crumbs && crumbs.length > 0 && (
        <Breadcrumbs>
          {crumbs.map((c, i) => (c.to ? <Anchor key={i} component={Link} to={c.to} size="sm">{c.label}</Anchor> : <Text key={i} size="sm">{c.label}</Text>))}
        </Breadcrumbs>
      )}
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>{title}</Title>
          {subtitle && <Text c="dimmed" size="sm" mt={2}>{subtitle}</Text>}
        </div>
        {actions && <Group gap="xs">{actions}</Group>}
      </Group>
    </Stack>
  );
}

/** Merker skal aldri avkortes i tabeller. */
const NO_TRUNCATE = { root: { maxWidth: 'none', flexShrink: 0, overflow: 'visible' }, label: { overflow: 'visible' } };

export const StatusBadge = ({ status }: { status: string }) => <Badge color={statusColor(status)} variant="light" styles={NO_TRUNCATE}>{statusLabel(status)}</Badge>;
/** Kategori/grad for avvik: 3/2/1, Annet, Observasjon, Anbefaling. */
export const SeverityBadge = ({ d }: { d: { kind?: string | null; severity: number | null } }) => {
  const c = categoryInfo(d);
  return <Badge color={c.color} variant="dot" styles={NO_TRUNCATE}>{c.label}</Badge>;
};

export function notifyError(e: unknown) {
  notifications.show({ color: 'red', title: 'Feil', message: e instanceof Error ? e.message : String(e) });
}
/** Teller opp for hver bekreftelse, så FormModal kan la være å vise «Lagret» to ganger. */
export const okShown = { n: 0 };
export function notifyOk(message: string) {
  okShown.n++;
  notifications.show({ color: 'green', message });
}

export function confirmDelete(what: string, onConfirm: () => Promise<unknown>) {
  modals.openConfirmModal({
    title: `Slette ${what}?`,
    children: <Text size="sm">Raden markeres som slettet og forsvinner for alle brukere, også i appen ved neste synk.</Text>,
    labels: { confirm: 'Slett', cancel: 'Avbryt' },
    confirmProps: { color: 'red' },
    onConfirm: () => { const before = okShown.n; onConfirm().then(() => { if (okShown.n === before) notifyOk('Slettet'); }, notifyError); },
  });
}

/** [single]: ett stort bilde i full bredde (f.eks. forsidebildet i en smal kolonne). */
export function PhotoGrid({ photos, empty = 'Ingen bilder', single, onMarked }: {
  photos: Attachment[] | undefined; empty?: string; single?: boolean;
  /** Gir knappen «Marker» i bildevisningen; kalles etter lagring (oppdater lista). */
  onMarked?: () => void;
}) {
  const urls = useSignedUrls(photos);
  const [open, setOpen] = useState<Attachment | null>(null);
  const [marking, setMarking] = useState<Attachment | null>(null);
  if (!photos || photos.length === 0) return <Text c="dimmed" size="sm">{empty}</Text>;
  const openUrl = open ? urls.data?.[open.storage_path] : undefined;
  return (
    <>
      <SimpleGrid cols={single ? 1 : { base: 3, sm: 5, md: 6 }} spacing="xs">
        {photos.map((p) => {
          const url = urls.data?.[p.storage_path];
          return (
            <UnstyledButton key={p.id} onClick={() => url && setOpen(p)}>
              <Image src={url} h={single ? 180 : 96} fit="cover" radius="sm" fallbackSrc="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><rect width='100%' height='100%' fill='%23eee'/></svg>" alt={p.caption ?? 'Bilde'} />
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      <Modal opened={open != null} onClose={() => setOpen(null)} size="xl" title="Bilde">
        {openUrl && <Image src={openUrl} alt="Bilde" />}
        {open && onMarked && (
          <Group justify="flex-end" mt="sm">
            <Button leftSection={<IconPencil size={16} />} onClick={() => { setMarking(open); setOpen(null); }}>{open.original_path ? 'Endre markering' : 'Marker'}</Button>
          </Group>
        )}
      </Modal>
      {marking && <WebMarkup a={marking} onClose={() => setMarking(null)} onSaved={() => { setMarking(null); onMarked?.(); }} />}
    </>
  );
}

/** Markering på nettsiden: henter originalen og tidligere figurer, lagrer ny markert versjon. */
export function WebMarkup({ a, onClose, onSaved }: { a: Attachment; onClose: () => void; onSaved: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let off = false;
    originalUrl(a).then(loadImage).then((im) => { if (!off) setImg(im); }).catch((e) => { notifyError(e); onClose(); });
    return () => { off = true; };
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <PhotoMarkup image={img} initial={a.annotations} onClose={onClose}
      onSave={async (blob, m) => {
        try {
          if (m.shapes.length === 0 && !a.original_path) { onClose(); return; }
          await saveMarkupWeb(a, blob, m); notifyOk('Markeringen er lagret'); onSaved();
        } catch (e) { notifyError(e); }
      }} />
  );
}

/** Fylt statusmerke – lett å se om kontrollen er ferdig. */
export const InspectionStatusBadge = ({ status }: { status: string }) => (
  <Badge color={INSPECTION_STATUS[status]?.color ?? 'gray'} variant="filled" styles={NO_TRUNCATE}>{INSPECTION_STATUS[status]?.label ?? status}</Badge>
);

/** Farger per kontrollstatus: tydelig kant + svak tone over hele raden. */
const ROW_TONE: Record<string, { edge: string; bg: string }> = {
  fullfort: { edge: '#2E7D32', bg: 'rgba(46, 125, 50, 0.07)' },
  utkast: { edge: '#EF6C00', bg: 'rgba(239, 108, 0, 0.06)' },
  planlagt: { edge: '#1E63C4', bg: 'rgba(30, 99, 196, 0.05)' },
};
export const inspectionRowBg = (status: string) => ROW_TONE[status]?.bg;
export const inspectionEdge = (status: string) => `6px solid ${ROW_TONE[status]?.edge ?? '#8D99AE'}`;

/** Kunde på første linje, «bygg › anlegg» dempet under – brekker pent i smale kolonner. */
export function PlaceText({ place, withInstallation = true }: { place: InstallationWithPlace | null | undefined; withInstallation?: boolean }) {
  if (!place) return <Text size="sm" c="dimmed">–</Text>;
  return (
    <div style={{ minWidth: 0 }}>
      <Text size="sm" truncate>{place.buildings?.customers?.name ?? '–'}</Text>
      <Text size="xs" c="dimmed" truncate>{[place.buildings?.name, withInstallation ? place.name : null].filter(Boolean).join(' › ')}</Text>
    </div>
  );
}

/** Tittel med sted under (brukes i lister med én hovedkolonne). */
export function TitleWithPlace({ title, place }: { title: ReactNode; place: InstallationWithPlace | null | undefined }) {
  return (
    <div style={{ minWidth: 0 }}>
      <Text size="sm" fw={600} lineClamp={2}>{title}</Text>
      <Text size="xs" c="dimmed" truncate>{place ? [place.buildings?.customers?.name, place.buildings?.name, place.name].filter(Boolean).join(' › ') : ''}</Text>
    </div>
  );
}

/** Klikkbar listerad (brukes i kort i stedet for trange tabeller). */
export function ListRow({ left, title, sub, right, onClick }: { left?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void }) {
  return (
    <UnstyledButton onClick={onClick} className={classes.listRow}>
      <Group gap="sm" wrap="wrap" justify="space-between">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: '1 1 180px' }}>
          {left}
          <div style={{ minWidth: 0 }}>
            <Text size="sm" fw={500} truncate>{title}</Text>
            {sub && <Text size="xs" c="dimmed" truncate>{sub}</Text>}
          </div>
        </Group>
        {right && <Group gap={6} wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>{right}</Group>}
      </Group>
    </UnstyledButton>
  );
}

/** Lasting med tekst, så brukeren vet hva som hentes. */
export function Loading({ what }: { what: string }) {
  return (
    <Group gap="sm" py="lg" c="dimmed">
      <Loader size="sm" color="gray" />
      <Text size="sm" c="dimmed">Henter {what} …</Text>
    </Group>
  );
}
