import { ActionIcon, Badge, Box, Button, Group, Modal, Select, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { IconCheck, IconEye, IconPlus, IconSearch, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { bankGuidance, searchBank, searchTemplates } from '../lib/bank';
import { BANK_FAG, BANK_STATUS, bankFagLabel } from '../lib/labels';
import type { CheckpointBankItem, Inspection, InspectionResult } from '../lib/types';
import { addFromBank, addFromTemplate, createStandaloneDeviation, type Local, proposeBankItem } from '../offline/repo';
import { useBank, useCard, useRows, useTemplateItems } from './data';
import { C, Chip, DarkHeader, Empty, Screen } from './ui';
import { notifyError, notifyOk } from './util';

/**
 * «Legg til sjekkpunkt»: søk i sjekkpunktbanken og i andre maler, og legg punkter til kontrollen.
 * Fag velges etter anlegget (felles punkter vises alltid), men kan endres. Ingen treff → foreslå
 * nytt punkt (admin godkjenner) eller registrer en observasjon, så funnet ikke blir borte.
 */
export function AddCheckpointPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const card = useCard(id);
  const bank = useBank() ?? [];
  const templateItems = useTemplateItems() ?? [];
  const results = useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', id) ?? [];
  const [q, setQ] = useState('');
  const [fagOverride, setFagOverride] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState(0);
  const [proposing, setProposing] = useState(false);

  const instFag = card?.installation?.discipline ?? null;
  const fag = fagOverride === undefined ? instFag : fagOverride;
  const bankHits = useMemo(() => searchBank(bank, q, fag), [bank, q, fag]);
  const ownTemplate = card?.inspection.template_id;
  const tplHits = useMemo(() => searchTemplates(templateItems.filter((t) => t.template_id !== ownTemplate), q), [templateItems, q, ownTemplate]);
  const inBank = new Set(results.map((r) => r.bank_item_id).filter(Boolean));
  const texts = new Set(results.map((r) => r.item_text.trim().toLowerCase()));

  if (!card) return null;
  const inspection = card.inspection as Local<Inspection>;
  const run = (fn: () => Promise<unknown>) => fn().then(() => setAdded((n) => n + 1)).catch(notifyError);

  return (
    <Screen
      top={<>
        <DarkHeader title="Legg til sjekkpunkt" left={<ActionIcon variant="transparent" c="white" size="lg" onClick={() => nav(-1)} aria-label="Lukk"><IconX /></ActionIcon>} />
        <Box p={10} bg="white" style={{ borderBottom: `1px solid ${C.line}` }}>
          <TextInput autoFocus placeholder="Søk: tekst, kode eller ord (f.eks. heis, magnet, BS-02)" leftSection={<IconSearch size={16} />}
            value={q} onChange={(e) => setQ(e.currentTarget.value)} size="md"
            rightSection={q ? <ActionIcon variant="subtle" onClick={() => setQ('')} aria-label="Tøm"><IconX size={16} /></ActionIcon> : null} />
          <Group gap={6} mt={8}>
            {instFag && <Chip active={fag === instFag} onClick={() => setFagOverride(instFag)}>{bankFagLabel(instFag)}</Chip>}
            <Chip active={fag === null} onClick={() => setFagOverride(null)}>Alle fag</Chip>
            <Select size="xs" w={150} placeholder="Annet fag …" value={fag && fag !== instFag ? fag : null} data={BANK_FAG}
              onChange={(v) => setFagOverride(v ?? instFag)} comboboxProps={{ withinPortal: true }} aria-label="Velg fag" />
          </Group>
        </Box>
      </>}
      bottom={<Group h={64} justify="center" bg="white" style={{ borderTop: `1px solid ${C.line}` }}>
        <Button color="dark" onClick={() => nav(-1)}>Ferdig{added ? ` (${added} lagt til)` : ''}</Button>
      </Group>}
    >
      <Text size="xs" fw={700} c="dimmed" tt="uppercase" px={14} pt={10} pb={4}>Sjekkpunktbanken</Text>
      {bankHits.length === 0 && <Empty>Ingen treff i banken{fag ? ` for ${bankFagLabel(fag)}` : ''}.</Empty>}
      {bankHits.map(({ item }) => (
        <BankRow key={item.id} item={item} added={inBank.has(item.id)} open={open === item.id} onToggle={() => setOpen(open === item.id ? null : item.id)}
          onAdd={() => run(() => addFromBank(inspection, item))} />
      ))}

      {tplHits.length > 0 && <>
        <Text size="xs" fw={700} c="dimmed" tt="uppercase" px={14} pt={14} pb={4}>Fra andre maler</Text>
        {tplHits.map(({ item, templateName }) => {
          const done = texts.has(item.text.trim().toLowerCase());
          return (
            <Group key={item.id} px={14} py={10} gap={10} wrap="nowrap" bg="white" style={{ borderBottom: `1px solid ${C.line}` }}>
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm">{item.text}</Text>
                <Text size="xs" c="dimmed">{templateName}{item.section ? ` · ${item.section}` : ''}</Text>
              </Box>
              <AddButton done={done} onClick={() => run(() => addFromTemplate(inspection, item, templateName))} />
            </Group>
          );
        })}
      </>}

      <Stack gap={8} p="md" mt="sm">
        <Text size="sm" c="dimmed" ta="center">Fant du ikke punktet?</Text>
        <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => setProposing(true)}>Foreslå nytt punkt til banken</Button>
        <Button variant="subtle" color="blue" leftSection={<IconEye size={16} />}
          onClick={() => createStandaloneDeviation(inspection.installation_id, inspection.id, 'observasjon').then((d) => nav(`/m/avvik/${d}`)).catch(notifyError)}>
          Registrer funnet som observasjon
        </Button>
      </Stack>

      <ProposeModal opened={proposing} onClose={() => setProposing(false)} initialText={q} initialFag={fag ?? instFag ?? 'felles'} />
    </Screen>
  );
}

function AddButton({ done, onClick }: { done: boolean; onClick: () => void }) {
  return done
    ? <ActionIcon size={34} radius="xl" color="green" variant="filled" aria-label="Lagt til"><IconCheck size={18} /></ActionIcon>
    : <ActionIcon size={34} radius="xl" color="dark" variant="outline" onClick={onClick} aria-label="Legg til"><IconPlus size={18} /></ActionIcon>;
}

function BankRow({ item, added, open, onToggle, onAdd }: { item: CheckpointBankItem; added: boolean; open: boolean; onToggle: () => void; onAdd: () => void }) {
  const st = BANK_STATUS[item.status];
  const help = bankGuidance(item);
  return (
    <Group px={14} py={10} gap={10} wrap="nowrap" align="flex-start" bg="white" style={{ borderBottom: `1px solid ${C.line}` }}>
      <UnstyledButton style={{ flex: 1, minWidth: 0 }} onClick={onToggle}>
        <Text size="sm">
          {item.code && <Text span size="xs" fw={700} c="#2B6B78" mr={6} px={5} style={{ background: '#E1F0F2', borderRadius: 4 }}>{item.code}</Text>}
          {item.text}
        </Text>
        <Group gap={6} mt={2}>
          <Text size="xs" c="dimmed">{bankFagLabel(item.fag)}{item.area && item.area !== bankFagLabel(item.fag) ? ` · ${item.area}` : ''}</Text>
          {item.status !== 'godkjent' && <Badge size="xs" variant="light" color={st?.color}>{st?.label}</Badge>}
        </Group>
        {open && help && <Text size="xs" mt={6} style={{ whiteSpace: 'pre-line' }}>{help}</Text>}
        {open && item.regulation_ref && <Text size="xs" c="dimmed" mt={2}>{item.regulation_ref}</Text>}
      </UnstyledButton>
      <AddButton done={added} onClick={onAdd} />
    </Group>
  );
}

function ProposeModal({ opened, onClose, initialText, initialFag }: { opened: boolean; onClose: () => void; initialText: string; initialFag: string }) {
  const [text, setText] = useState('');
  const [fag, setFag] = useState(initialFag);
  const [note, setNote] = useState('');
  useEffect(() => { if (opened) { setText(initialText); setFag(initialFag); setNote(''); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [opened]);
  return (
    <Modal opened={opened} onClose={onClose} title="Foreslå nytt sjekkpunkt" centered>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">Forslaget sendes til admin ved neste synk. Det blir synlig for andre først når det er godkjent.</Text>
        <Select label="Fag" data={BANK_FAG} value={fag} onChange={(v) => setFag(v ?? 'felles')} allowDeselect={false} comboboxProps={{ withinPortal: true }} />
        <Textarea label="Kontrollpunkt" description="Skriv som en påstand som kan besvares OK/Avvik, f.eks. «Heis går til evakueringsetasje ved brannalarm»."
          autosize minRows={2} value={text} onChange={(e) => setText(e.currentTarget.value)} />
        <Textarea label="Kommentar til admin (valgfritt)" autosize minRows={1} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button color="dark" disabled={!text.trim()} onClick={() => proposeBankItem({ fag, text, note: note.trim() || null })
            .then(() => { notifyOk('Forslaget er lagret og sendes ved neste synk'); setText(''); setNote(''); onClose(); }).catch(notifyError)}>Send forslag</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
