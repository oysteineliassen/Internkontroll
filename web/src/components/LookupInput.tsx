import { Autocomplete, Loader, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { type AddressHit, type CompanyHit, searchAddresses, searchCompanies } from '../lib/lookup';

type Props = {
  label: string; value: string; onChange: (v: string) => void; required?: boolean; description?: string; placeholder?: string;
} & ({ kind: 'company'; onPick: (c: CompanyHit) => void } | { kind: 'address'; onPick: (a: AddressHit) => void });

/**
 * Tekstfelt som søker mens man skriver: firma i Brønnøysundregistrene eller adresse i Kartverket.
 * Velg et treff for å fylle ut feltene; man kan også bare skrive fritt.
 */
export function LookupInput(props: Props) {
  const { label, value, onChange, required, description, placeholder, kind } = props;
  const [hits, setHits] = useState<{ value: string; hit: CompanyHit | AddressHit }[]>([]);
  const [busy, setBusy] = useState(false);
  const picked = useRef<string | null>(null);

  useEffect(() => {
    const q = value ?? '';
    if (picked.current === q) return; // akkurat valgt – ikke søk på nytt
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        if (kind === 'company') {
          const r = await searchCompanies(q, ctrl.signal);
          setHits(r.map((c) => ({ value: `${c.name} – ${c.orgNo}${c.city ? ` · ${c.city}` : ''}`, hit: c })));
        } else {
          const r = await searchAddresses(q, ctrl.signal);
          setHits(r.map((a) => ({ value: `${a.address}, ${a.postalCode} ${a.city}`, hit: a })));
        }
      } catch { /* avbrutt eller uten nett: vanlig tekstfelt */ } finally { if (!ctrl.signal.aborted) setBusy(false); }
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value, kind]);

  return (
    <Autocomplete label={label} required={required} placeholder={placeholder}
      description={description ?? (kind === 'company' ? 'Søk på navn eller org.nr i Brønnøysundregistrene' : 'Søk etter adresse i Kartverkets adresseregister')}
      value={value ?? ''} onChange={(v) => { if (!hits.some((h) => h.value === v)) onChange(v); }} data={hits.map((h) => h.value)} filter={({ options }) => options} limit={8}
      rightSection={busy ? <Loader size={14} /> : null} comboboxProps={{ withinPortal: true }}
      renderOption={({ option }) => <Text size="sm">{option.value}</Text>}
      onOptionSubmit={(v) => {
        const h = hits.find((x) => x.value === v);
        if (!h) return;
        if (kind === 'company') { const c = h.hit as CompanyHit; picked.current = c.name; props.onPick(c); }
        else { const a = h.hit as AddressHit; picked.current = a.address; props.onPick(a); }
        setHits([]);
      }} />
  );
}
