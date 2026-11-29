import { Anchor, Badge, Breadcrumbs, Group, Image, Modal, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { categoryInfo, statusColor, statusLabel } from '../lib/labels';
import { useSignedUrls } from '../lib/photos';
import type { Attachment } from '../lib/types';

export function PageHeader({ title, crumbs, actions, subtitle }: {
  title: ReactNode; crumbs?: { label: string; to?: string }[]; actions?: ReactNode; subtitle?: ReactNode;
}) {
  return (
    <Stack gap={4} mb="md">
      {crumbs && crumbs.length > 0 && (
        <Breadcrumbs>
          {crumbs.map((c, i) => (c.to ? <Anchor key={i} component={Link} to={c.to} size="sm">{c.label}</Anchor> : <Text key={i} size="sm">{c.label}</Text>))}
        </Breadcrumbs>
      )}
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>{title}</Title>
          {subtitle && <Text c="dimmed" size="sm">{subtitle}</Text>}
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
export function notifyOk(message: string) {
  notifications.show({ color: 'green', message });
}

export function confirmDelete(what: string, onConfirm: () => Promise<unknown>) {
  modals.openConfirmModal({
    title: `Slette ${what}?`,
    children: <Text size="sm">Raden markeres som slettet og forsvinner for alle brukere, også i appen ved neste synk.</Text>,
    labels: { confirm: 'Slett', cancel: 'Avbryt' },
    confirmProps: { color: 'red' },
    onConfirm: () => { onConfirm().catch(notifyError); },
  });
}

export function PhotoGrid({ photos, empty = 'Ingen bilder' }: { photos: Attachment[] | undefined; empty?: string }) {
  const urls = useSignedUrls(photos);
  const [open, setOpen] = useState<string | null>(null);
  if (!photos || photos.length === 0) return <Text c="dimmed" size="sm">{empty}</Text>;
  return (
    <>
      <SimpleGrid cols={{ base: 3, sm: 5, md: 6 }} spacing="xs">
        {photos.map((p) => {
          const url = urls.data?.[p.storage_path];
          return (
            <UnstyledButton key={p.id} onClick={() => url && setOpen(url)}>
              <Image src={url} h={96} fit="cover" radius="sm" fallbackSrc="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><rect width='100%' height='100%' fill='%23eee'/></svg>" alt={p.caption ?? 'Bilde'} />
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      <Modal opened={open != null} onClose={() => setOpen(null)} size="xl" title="Bilde">
        {open && <Image src={open} alt="Bilde" />}
      </Modal>
    </>
  );
}
