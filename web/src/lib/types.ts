// Typer som speiler tabellene i supabase/migrations. Holdes i takt manuelt.

export interface Common {
  id: string;
  org_id: string;
  created_at: string | null;
  updated_at: string | null;
  client_updated_at: string;
  updated_by: string | null;
  deleted_at: string | null;
}

export type Role = 'admin' | 'tekniker' | 'utbedrer' | 'forvalter';
export type Discipline = 'elektro' | 'brannalarm' | 'nodlys' | 'innbrudd' | 'adgang' | 'termografi'
  | 'elbillading' | 'solcelle' | 'reservekraft' | 'dorautomatikk' | 'kamera' | 'porttelefon' | 'automasjon' | 'nettverk';
/** Fag i sjekkpunktbanken: fagene på anlegg + felles punkter og organisatorisk internkontroll. */
export type BankFag = Discipline | 'felles' | 'internkontroll';
export type BankStatus = 'forslag' | 'kandidat' | 'verifiseres' | 'godkjent' | 'utgatt';

/** Punkt i sjekkpunktbanken (søkbar database på tvers av fag). */
/** Armatur i firmaets armaturregister (nødlys). Tekniske data (IP, temperatur, signaldioder …) ligger i data. */
export interface Luminaire extends Common {
  produsent: string; merke: string | null; modell: string; variant: string | null; artnr: string | null; beskrivelse: string | null;
  lystype: string[];
  batteri: { type?: string; spenning_v?: number; kapasitet_mah?: number; artnr?: string; antall?: number; tekst?: string };
  data: Record<string, unknown>;
  active: boolean;
}

/** Avviksforslag: [label] står på knappen, resten fylles inn i avviket. */
export interface DeviationOption { label: string; title: string; action: string | null; severity: number | null }

export interface CheckpointBankItem extends Common {
  code: string | null;
  fag: BankFag;
  area: string | null;
  sort_order: number;
  text: string;
  applies_when: string | null;
  guidance: string | null;
  criterion: string | null;
  regulation_ref: string | null;
  default_deviation_title: string | null;
  default_deviation_action: string | null;
  default_severity: number | null;
  /** Flere avviksforslag på punktet (prøve, ikke i databasen ennå). Uten disse brukes det ene standardforslaget. */
  deviation_options?: DeviationOption[] | null;
  measurement_type: MeasurementType;
  measurement_unit: string | null;
  limit_min: number | null;
  limit_max: number | null;
  keywords: string | null;
  origin: 'N' | 'B' | null;
  source: string | null;
  status: BankStatus;
  proposed_by: string | null;
  proposal_note: string | null;
  version: number;
}
export type DeviationStatus = 'apen' | 'utbedret' | 'lukket';
export type DeviationKind = 'avvik' | 'observasjon' | 'anbefaling';
export type InspectionStatus = 'planlagt' | 'utkast' | 'fullfort';
export type ResultValue = 'ok' | 'avvik' | 'ia' | 'ik';
export type MeasurementType = 'none' | 'number' | 'text';

export interface Profile extends Omit<Common, 'org_id'> {
  org_id: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: Role;
  customer_id: string | null;
  active: boolean;
  /** Sertifikat/godkjenning, vises i kontrollrapporten. */
  certificate_no: string | null;
  /** Sertifikater med fag og gyldighet (migrasjon 57). Erstatter certificate_no. */
  certificates?: import('./certificates').Certificate[];
  /** Intern/ekstern – kun til oversikt. */
  user_type?: 'intern' | 'ekstern';
  /** Tilgang til alle kunder (admin ser alltid alt). */
  all_customers?: boolean;
}

/** Tilgang til en kunde (building_id null = alle kundens bygg). */
export interface UserAccess {
  id: string; org_id: string; user_id: string; customer_id: string; building_id: string | null;
}

export interface Organization extends Omit<Common, 'org_id'> {
  name: string;
  org_no: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  logo_path: string | null;
  /** Ansvarlig(e) for serviceavtaler – alltid kopi når rapporter sendes (migrasjon 34). */
  service_manager_ids?: string[];
  /** Standardtekst i e-posten med rapporter: før og etter listen. */
  report_mail_intro?: string | null;
  report_mail_outro?: string | null;
  /** Armaturforslag som er avvist (normalisert tekst). */
  luminaire_dismissed?: string[];
}

export interface Customer extends Common {
  name: string;
  org_no: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  invoice_address: string | null;
  notes: string | null;
  /** Ekstra tekst i e-post med rapporter (migrasjon 47). */
  mail_note?: string | null;
  external_ref: string | null;
  /** Kundeansvarlig (intern prosjektleder). */
  account_manager_id?: string | null;
  website?: string | null;
  /** Sti i storage (bucket attachments, mappe {org}/logos/). */
  logo_path?: string | null;
}

export interface Building extends Common {
  customer_id: string;
  name: string;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  gnr_bnr: string | null;
  notes: string | null;
  external_ref: string | null;
  /** Kontaktperson for bygget (migrasjon 26); tomt = kundens kontaktperson. */
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  /** Kundeansvarlig for bygget; tomt = kundens. */
  account_manager_id?: string | null;
  /** Egen e-post for servicerapporter; tomt = kontaktpersonen på bygget (migrasjon 34). */
  report_email?: string | null;
  /** Ekstra kopimottakere for rapporter (f.eks. eier), kommaseparert. */
  report_cc?: string | null;
  /** Koordinater fra Kartverkets adressesøk (WGS84). */
  lat?: number | null;
  lng?: number | null;
  /** Gjeldende prosjektnummer (migrasjon 44), skrives inn for hånd. */
  project_number?: string | null;
  /** Tidligere kunder, eldst først (migrasjon 56). */
  customer_history?: import('./moveCustomer').CustomerHistoryEntry[] | null;
  /** Tidligere prosjektnumre, eldst først. */
  project_history?: ProjectHistoryEntry[] | null;
}

export interface ProjectHistoryEntry { number: string; from?: string | null; to: string; by?: string | null }

/** Leietaker på et bygg (migrasjon 44). Avvik kobles til id-en, så nytt navn gjelder også gamle avvik. */
export interface Tenant extends Common {
  building_id: string;
  name: string;
  area: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  note: string | null;
  active: boolean;
  /** Tidligere leietakere i samme lokale: [{name, until, by}], eldst først. */
  previous_names: TenantPrevName[] | null;
  sort_order: number;
  created_by?: string | null;
}
export interface TenantPrevName { name: string; until: string; by?: string | null }

export interface Installation extends Common {
  building_id: string;
  discipline: Discipline;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_no: string | null;
  location: string | null;
  installed_year: number | null;
  description: string | null;
  external_ref: string | null;
}

export interface ChecklistTemplate extends Common {
  discipline: Discipline;
  name: string;
  description: string | null;
  version: number;
  is_active: boolean;
}

export interface ChecklistItem extends Common {
  template_id: string;
  /** Punktet kommer fra sjekkpunktbanken (kode og hake i «Legg til sjekkpunkt»). */
  bank_item_id?: string | null;
  sort_order: number;
  section: string | null;
  text: string;
  regulation_ref: string | null;
  guidance: string | null;
  default_deviation_title: string | null;
  default_deviation_action: string | null;
  default_severity: number | null;
  /** Flere avviksforslag på punktet (prøve, ikke i databasen ennå). Uten disse brukes det ene standardforslaget. */
  deviation_options?: DeviationOption[] | null;
  measurement_type: MeasurementType;
  measurement_unit: string | null;
  limit_min: number | null;
  limit_max: number | null;
}

export interface ScheduleTask extends Common {
  installation_id: string;
  template_id: string | null;
  title: string;
  description: string | null;
  interval_months: number;
  next_due: string | null;
  last_done_at: string | null;
  last_inspection_id: string | null;
  assigned_to: string | null;
  active: boolean;
}

export interface Inspection extends Common {
  installation_id: string;
  /** Gammelt saksnr. (migrasjon 34). Erstattet av project_number, vises ikke lenger. */
  case_number?: string | null;
  /** Kunden rapporten ble laget for, når bygget har byttet kunde etterpå (migrasjon 56). */
  report_customer?: import('./moveCustomer').ReportCustomer | null;
  /** Prosjektnummer: hentes fra bygget når kontrollen opprettes (migrasjon 44). */
  project_number?: string | null;
  template_id: string | null;
  schedule_task_id: string | null;
  title: string | null;
  performed_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  status: InspectionStatus;
  summary: string | null;
  number: number | null;
  planned_year: number | null;
  planned_month: number | null;
  planned_date: string | null;
  /** Gjentas hver N. måned: neste kontroll planlegges når denne fullføres (migrasjon 17). */
  interval_months?: number | null;
  previous_inspection_id?: string | null;
  responsible_id: string | null;
  observer_id: string | null;
  hour_estimate: number | null;
  /** Timer brukt, inkludert rapportering (migrasjon 61). Telles på performed_by i årsrapporten. */
  hours_spent?: number | null;
  is_self_check: boolean;
  comment: string | null;
  declaration: string | null;
  purpose: string | null;
  conclusion: string | null;
  condition: string | null;
  regulation_level: string | null;
}

export interface InspectionResult extends Common {
  inspection_id: string;
  checklist_item_id: string | null;
  sort_order: number;
  section: string | null;
  item_text: string;
  regulation_ref: string | null;
  measurement_type: MeasurementType;
  measurement_unit: string | null;
  limit_min: number | null;
  limit_max: number | null;
  result: ResultValue | null;
  measured_value: number | null;
  measured_text: string | null;
  /** Flere verdier (Batteri 1/2, Hvile/Alarm) + kalkulatorvalg, migrasjon 22. Se lib/multiValue. */
  measured_values?: unknown;
  comment: string | null;
  /** Lagt til fra sjekkpunktbanken (punkt-id) … */
  bank_item_id?: string | null;
  /** … eller fra en annen mal / banken: tekst som vises («Banken · BS-02»). */
  added_from?: string | null;
}

export interface Deviation extends Common {
  installation_id: string;
  inspection_id: string | null;
  inspection_result_id: string | null;
  number: number | null;
  title: string;
  description: string | null;
  action_text: string | null;
  location: string | null;
  kind: DeviationKind;
  /** 3/2/1, null = «Annet» (ikke gradert). Kun for kind = avvik. */
  severity: number | null;
  /** AG/TG-kode (migrasjon 22), f.eks. 'AG2'. Henger sammen med severity/kind. */
  grade_code?: string | null;
  /** Markør på plantegning (migrasjon 24): bildet (attachment) og posisjon/størrelse som andel av bildet. */
  plan_marker?: PlanMarker | null;
  cost_estimate: number | null;
  responsible_profile_id: string | null;
  responsible_text: string | null;
  due_date: string | null;
  status: DeviationStatus;
  closed_at: string | null;
  closed_by: string | null;
  /** Avvik knyttet til en rad i et tabellvedlegg. */
  form_id: string | null;
  form_row_id: string | null;
  /** Ordre avviket er lagt i (utbedring). */
  work_order_id: string | null;
  /** Hvem som registrerte avviket (settes av server). */
  created_by: string | null;
  /** Leietaker avviket gjelder, eller fellesareal (migrasjon 44). Ingen av delene = ikke angitt. */
  tenant_id?: string | null;
  common_area?: boolean | null;
}

export interface DeviationAction extends Common {
  deviation_id: string;
  performed_by: string | null;
  performed_at: string;
  comment: string | null;
  new_status: DeviationStatus | null;
}

export interface Attachment extends Common {
  inspection_id: string | null;
  inspection_result_id: string | null;
  deviation_id: string | null;
  deviation_action_id: string | null;
  installation_id: string | null;
  asset_item_id: string | null;
  building_id: string | null;
  /** Dokument som gjelder alle kundens bygg (Dokumenter-fanen). */
  customer_id?: string | null;
  /** Dokumentkategori (Brannkonsept, Orienteringsplan …). */
  category?: string | null;
  file_name?: string | null;
  /** Bilde på en rad i et tabellvedlegg. */
  inspection_form_id: string | null;
  form_row_id: string | null;
  kind: 'foto' | 'ir' | 'dokument' | 'forside' | 'plantegning';
  storage_path: string;
  /** Umarkert original når bildet er markert (migrasjon 46). storage_path er da den markerte versjonen. */
  original_path?: string | null;
  /** Markeringene som data (lib/markup.ts). */
  annotations?: import('./markup').Markup | null;
  mime_type: string;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  caption: string | null;
  taken_at: string | null;
  sort_order: number;
  pair_id: string | null;
}

/** Måling på en kontroll, eventuelt knyttet til et sjekkpunkt (flere per punkt). */
export interface InspectionMeasurement extends Common {
  inspection_id: string;
  inspection_result_id: string | null;
  element: string | null;
  type: string | null;
  unit: string | null;
  result: string | null;
  min_result: string | null;
  max_result: string | null;
  /** Flere verdier i målingen (migrasjon 22). Se lib/multiValue. */
  result_values?: unknown;
  sort_order: number;
}

export type WorkOrderStatus = 'apen' | 'lukket';

/** Ordre for utbedring av avvik, med en utførende. */
export interface WorkOrder extends Common {
  number: number | null;
  building_id: string | null;
  title: string;
  description: string | null;
  assignee_id: string | null;
  due_date: string | null;
  status: WorkOrderStatus;
  closed_at: string | null;
  closed_by: string | null;
  closing_comment: string | null;
  created_by: string | null;
}

/** Anlegg med bygg og kunde (embedded select). */
export interface InstallationWithPlace extends Installation {
  buildings: (Pick<Building, 'id' | 'name' | 'customer_id'> & { customers: Pick<Customer, 'id' | 'name'> | null }) | null;
}

export interface DeviationWithPlace extends Deviation {
  installations: InstallationWithPlace | null;
}

export interface ScheduleTaskWithPlace extends ScheduleTask {
  installations: InstallationWithPlace | null;
}

// ------------------------------------------------------------------ vedlegg (trinn B)

export interface PlanMarker { attachment_id: string; x: number; y: number; size: number }

export type FormKind = 'fields' | 'table' | 'checklist' | 'detectors';
export type FormFieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'yesno' | 'heading';

/** type «heading» er en mellomoverskrift i skjemaet (ingen verdi). default fylles inn i nye skjema. */
export interface FormField { key: string; label: string; type: FormFieldType; options?: string[]; unit?: string; default?: string }
/** type 'text': besvares med tekst (lagres i comment) i stedet for Ja/Nei, f.eks. evakueringstid. */
export interface ChecklistQuestion { key: string; text: string; type?: 'text' }

export interface FormDefinition {
  fields?: FormField[];          // kind = fields
  columns?: FormField[];         // kind = table
  items?: ChecklistQuestion[];   // kind = checklist
  /** Tabell: ferdige rader når vedlegget legges til (f.eks. vanlige styringer). */
  preset_rows?: Record<string, string>[];
  /** Kolonner som er forhåndsutfylt. En rad med bare disse (og uten status) regnes som «ikke relevant» og kommer ikke i rapporten. */
  preset_keys?: string[];
  /** Appen: vis tabellen som én linje per rad med disse kolonnene (trykk for å redigere). */
  compact_keys?: string[];
  /** Egen overskrift og egne navn på statusvalgene, f.eks. «Resultat»: OK / Feil / Ikke testet. */
  status_label?: string;
  status_labels?: Partial<Record<'ok' | 'avvik' | 'ia', string>>;
  /** Statuskolonnen vises etter denne kolonnen (ellers sist). */
  status_after?: string;
  /** Vedlegget følger med når kontrollen lages med en av disse sjekklistemalene (id). */
  with_templates?: string[];
}

export type RowStatus = 'ok' | 'avvik' | 'ia' | null;
export interface FormRow { id: string; values: Record<string, string>; status: RowStatus }
/** Detektorliste: testet i denne kontrollen + dato sist testet (følger med til neste kontroll). */
export interface DetectorRow { id: string; values: Record<string, string>; tested: boolean; last_tested: string | null; prev_tested?: string | null }
export interface ChecklistAnswer { answer: 'ja' | 'nei' | null; comment: string }

export interface FormData {
  values?: Record<string, string>;                 // fields
  rows?: FormRow[];                                // table
  answers?: Record<string, ChecklistAnswer>;       // checklist
  /** Detektorliste: sløyfen kan ikke skannes → mål 25 % i stedet for 10 %. */
  cannot_scan?: boolean;
}
export type DetectorData = { rows: DetectorRow[]; cannot_scan?: boolean };

export interface FormTemplate extends Common {
  name: string;
  kind: FormKind;
  disciplines: string[];
  auto_add: boolean;
  definition: FormDefinition;
  sort_order: number;
  is_active: boolean;
}

export interface InspectionForm extends Common {
  inspection_id: string;
  template_id: string | null;
  title: string;
  kind: FormKind;
  definition: FormDefinition;
  data: FormData;
  sort_order: number;
  /** Med i PDF-rapporten (migrasjon 22). Detektorlisten er av som standard. */
  include_in_report?: boolean;
}
