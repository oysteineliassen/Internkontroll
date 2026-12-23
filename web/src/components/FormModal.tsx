import type { ReactNode } from 'react';
import { Button, Checkbox, Group, Modal, MultiSelect, NumberInput, Select, Stack, TextInput, Textarea } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { addressPatch, companyPatch } from '../lib/lookup';
import { LookupInput } from './LookupInput';
import { useProfiles } from '../lib/queries';
import { notifyOk, okShown } from './Ui';

export type Field =
  | { key: string; label: string; type: 'text' | 'textarea'; required?: boolean; placeholder?: string; description?: string }
  | { key: string; label: string; type: 'number'; required?: boolean; min?: number; decimal?: boolean; description?: string }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; required?: boolean; clearable?: boolean; searchable?: boolean; description?: string; help?: ReactNode }
  | { key: string; label: string; type: 'multiselect'; options: { value: string; label: string }[]; description?: string; placeholder?: string }
  | { key: string; label: string; type: 'date'; required?: boolean; description?: string }
  | { key: string; label: string; type: 'checkbox'; description?: string }
  /** Søk mens man skriver: firma (Brønnøysund) fyller navn/org.nr/fakturaadresse, adresse (Kartverket) fyller adresse/postnr/sted/gnr-bnr. */
  | { key: string; label: string; type: 'profile'; description?: string; placeholder?: string }
  | { key: string; label: string; type: 'lookup'; lookup: 'company' | 'address'; required?: boolean; description?: string; placeholder?: string };

type Values = Record<string, unknown>;

/** Generelt skjema i modal. Verdier for "number" blir number|null, "date" blir 'YYYY-MM-DD'|null. */
export function FormModal({
  opened, onClose, title, fields, initial, onSubmit, submitLabel = 'Lagre',
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  fields: Field[];
  initial: Values;
  onSubmit: (values: Values) => Promise<unknown>;
  submitLabel?: string;
}) {
  const [values, setValues] = useState<Values>(initial);
  const profiles = useProfiles();
  const internal = (profiles.data ?? []).filter((p) => p.active && p.role !== 'utbedrer' && p.user_type !== 'ekstern')
    .map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (opened) { setValues(initial); setError(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  async function submit() {
    for (const f of fields) {
      if ('required' in f && f.required) {
        const v = values[f.key];
        if (v == null || (typeof v === 'string' && v.trim() === '')) { setError(`«${f.label}» må fylles ut`); return; }
      }
    }
    setBusy(true);
    setError(null);
    try {
      const before = okShown.n;
      await onSubmit(values);
      onClose();
      if (okShown.n === before) notifyOk('Lagret');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="lg">
      <Stack gap="sm">
        {fields.map((f) => {
          const v = values[f.key];
          switch (f.type) {
            case 'text':
              return <TextInput key={f.key} label={f.label} required={f.required} placeholder={f.placeholder} description={f.description}
                value={(v as string) ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)} />;
            case 'textarea':
              return <Textarea key={f.key} label={f.label} required={f.required} autosize minRows={2} description={f.description}
                value={(v as string) ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)} />;
            case 'number':
              return <NumberInput key={f.key} label={f.label} required={f.required} min={f.min} description={f.description}
                decimalScale={f.decimal ? 4 : 0} decimalSeparator=","
                value={(v as number | null) ?? ''} onChange={(n) => set(f.key, n === '' ? null : Number(n))} />;
            case 'select':
              return <Select key={f.key} label={f.help ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{f.label}{f.help}</span> : f.label} required={f.required} data={f.options} description={f.description}
                clearable={f.clearable} searchable={f.searchable} value={(v as string | null) ?? null} onChange={(s) => set(f.key, s)} />;
            case 'multiselect':
              return <MultiSelect key={f.key} label={f.label} data={f.options} description={f.description} placeholder={(v as string[] | null)?.length ? undefined : f.placeholder}
                clearable searchable value={(v as string[] | null) ?? []} onChange={(s) => set(f.key, s)} />;
            case 'date':
              return <DateInput key={f.key} label={f.label} required={f.required} valueFormat="DD.MM.YYYY" clearable description={f.description}
                value={v ? dayjs(v as string).toDate() : null}
                onChange={(d) => set(f.key, d ? dayjs(d).format('YYYY-MM-DD') : null)} />;
            case 'lookup':
              return f.lookup === 'company'
                ? <LookupInput key={f.key} kind="company" label={f.label} required={f.required} description={f.description} placeholder={f.placeholder}
                    value={(v as string) ?? ''} onChange={(x) => set(f.key, x)} onPick={(c) => setValues((s) => ({ ...s, ...companyPatch(c) }))} />
                : <LookupInput key={f.key} kind="address" label={f.label} required={f.required} description={f.description} placeholder={f.placeholder}
                    value={(v as string) ?? ''} onChange={(x) => setValues((s) => ({ ...s, [f.key]: x, lat: null, lng: null }))} onPick={(a) => setValues((s) => ({ ...s, ...addressPatch(a, s) }))} />;
            case 'profile':
              return <Select key={f.key} label={f.label} data={internal} description={f.description} placeholder={f.placeholder}
                clearable searchable value={(v as string | null) ?? null} onChange={(s) => set(f.key, s)} />;
            case 'checkbox':
              return <Checkbox key={f.key} label={f.label} description={f.description}
                checked={Boolean(v)} onChange={(e) => set(f.key, e.currentTarget.checked)} />;
          }
        })}
        {error && <div style={{ color: 'var(--mantine-color-red-7)' }}>{error}</div>}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} onClick={submit}>{submitLabel}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
