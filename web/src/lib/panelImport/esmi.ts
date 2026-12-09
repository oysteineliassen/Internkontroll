import { addr, clean, type DetType, type ImportedControl, type ImportedDetector, type PanelImport } from './types';

/** Schneider Esmi Sense FDP – FireXpert-konfigurasjon (.json). Servicekodene leses aldri. */

const TYPE: Record<string, DetType> = {
  'Optical smoke detector': 'Røyk', 'Ionisation smoke detector': 'Røyk', 'Static thermal detector': 'Varme',
  'Rate-of-rise thermal detector': 'Varme', 'Multi-criteria detector': 'Multi', 'Manual call point': 'Manuell melder',
  'Flame detector': 'Flamme', 'Beam detector': 'Linjedetektor', 'Aspirating detector': 'Aspirasjon',
};
const FUNC: Record<string, string> = {
  'Fire door output': 'Dørstyring', 'Fire alarm router equipment output': 'Brannoverføring', 'Fire alarm output': 'Brannalarm',
  'Fault warning router equipment output': 'Feiloverføring', 'Fault output': 'Feil',
};
const isAlarmDevice = (f: string) => /alarm device/i.test(f);

interface OutCtl { control?: string; control_groups?: unknown[]; output_function?: string }
interface Address { number: number; type: string; zone?: number; description?: string; input_function?: string; output_control?: OutCtl }
interface Esmi {
  created_by?: { name?: string }; version?: { number?: number };
  system: { panels: { name?: string; description?: string; loop_controllers?: { number: number; loops: { number: number; addresses: Address[] }[] }[];
    input_output_units?: { number: number; type: string; clean_contact_outputs?: { number: number; description?: string; output_control?: OutCtl }[]; monitored_outputs?: { number: number; description?: string; output_control?: OutCtl; output_function?: string }[] }[] }[];
    zones?: { number: number; description?: string }[] };
}

const trigger = (c?: OutCtl) => {
  if (!c) return '';
  const fn = c.output_function ?? '';
  if (/fault/i.test(fn)) return 'Feil';
  if (c.control === 'General control' && !(c.control_groups ?? []).length) return 'All brann';
  const g = (c.control_groups ?? []).map((x) => (typeof x === 'object' && x ? JSON.stringify(x) : String(x)));
  return g.length ? `Styregruppe ${g.join(', ')}` : clean(c.control);
};

export function parseEsmi(text: string): PanelImport {
  const d = JSON.parse(text) as Esmi;
  const zoneName = new Map((d.system.zones ?? []).map((z) => [z.number, clean(z.description)]));
  const zone = (n?: number) => (n == null ? '' : zoneName.get(n) ? `${n} ${zoneName.get(n)}` : String(n));
  const detectors: ImportedDetector[] = [];
  const controls: ImportedControl[] = [];
  let loopNo = 0;
  const p = d.system.panels[0];
  for (const lc of p?.loop_controllers ?? []) {
    for (const lp of lc.loops ?? []) {
      loopNo += 1;
      const loop = String(loopNo);
      for (const a of lp.addresses ?? []) {
        const t = a.type ?? '';
        if (/output module/i.test(t)) {
          const fn = a.output_control?.output_function ?? '';
          if (isAlarmDevice(fn)) continue;
          controls.push({ styring: clean(a.description) || FUNC[fn] || fn, adresse: addr(loop, a.number), utlost_av: trigger(a.output_control) });
          continue;
        }
        if (/input module/i.test(t) && a.input_function && !/fire alarm/i.test(a.input_function)) continue; // tekniske innganger
        detectors.push({ sloyfe: loop, adresse: addr(loop, a.number), type: TYPE[t] ?? (/input module/i.test(t) ? 'Annet' : ''), sone: zone(a.zone), plassering: clean(a.description) });
      }
    }
  }
  for (const u of p?.input_output_units ?? []) {
    const unit = u.type === 'MC' ? 'Hovedkort' : `${u.type} ${u.number}`;
    for (const o of u.clean_contact_outputs ?? []) {
      const fn = o.output_control?.output_function ?? '';
      if (!fn || /not in use/i.test(fn) || isAlarmDevice(fn)) continue;
      controls.push({ styring: clean(o.description) || FUNC[fn] || fn, adresse: `Sentral ${unit} rele ${o.number}`, utlost_av: trigger(o.output_control) });
    }
    for (const o of u.monitored_outputs ?? []) {
      const fn = o.output_control?.output_function ?? o.output_function ?? '';
      if (!fn || /not in use/i.test(fn) || isAlarmDevice(fn)) continue;
      controls.push({ styring: clean(o.description) || FUNC[fn] || fn, adresse: `Sentral ${unit} utg. ${o.number}`, utlost_av: trigger(o.output_control) });
    }
  }
  return {
    format: 'Schneider Esmi (FireXpert .json)',
    site: clean(p?.name),
    panel: { fabrikat: 'Schneider Electric (Esmi)', sentraltype: 'Esmi Sense FDP', antall_sloyfer: loopNo ? String(loopNo) : undefined },
    detectors, controls,
    notes: d.version?.number ? [`FireXpert-konfigurasjon versjon ${d.version.number}. Programvareversjonen i sentralen står ikke i filen.`] : [],
  };
}
