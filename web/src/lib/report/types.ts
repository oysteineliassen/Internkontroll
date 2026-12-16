import type { Deviation, FormData, FormDefinition, FormKind, InspectionResult, InspectionMeasurement } from '../types';

/** Alt rapporten trenger, ferdig hentet (bilder som data-URL). Ren data – lett å teste. */
export interface ReportPhoto { src: string; caption?: string | null }

export interface ReportDeviation extends Deviation {
  responsibleName: string | null;
  /** Teksten til sjekkpunktet avviket ble registrert fra. */
  fromCheckpoint: string | null;
  /** Avvik fra en rad i et tabellvedlegg: vedleggets navn og radens verdier (som i Norik). */
  formRow: { formTitle: string; values: [string, string][] } | null;
  /** Leietaker eller «Fellesareal» (migrasjon 44). */
  tenantText?: string | null;
  photos: ReportPhoto[];
  actions: { performedAt: string; by: string; comment: string | null; newStatus: string | null; photos: ReportPhoto[] }[];
}

export interface ReportPerson { name: string; certificate: string | null; phone: string | null; email: string | null }

export interface ReportData {
  org: { name: string; orgNo: string | null; address: string | null; phone: string | null; email: string | null; logo: string | null };
  customer: { name: string; orgNo: string | null; address: string | null; contactName: string | null; contactPhone: string | null; contactEmail: string | null } | null;
  building: { name: string; address: string | null; postal: string | null; gnrBnr: string | null;
    /** Byggets kontaktperson (vises i stedet for kundens når den er satt). */
    contactName?: string | null; contactPhone?: string | null; contactEmail?: string | null } | null;
  /** Forsidebilde (bygget). */
  cover: string | null;
  installation: {
    name: string; discipline: string; manufacturer: string | null; model: string | null;
    serialNo: string | null; location: string | null; installedYear: number | null; description: string | null;
  };
  inspection: {
    number: number | null; controlNumber: string; title: string; status: 'planlagt' | 'utkast' | 'fullfort';
    startedAt: string | null; completedAt: string | null; plannedDate: string | null;
    isSelfCheck: boolean;
    purpose: string | null; conclusion: string | null; condition: string | null; comment: string | null;
    regulationLevel: string | null; declaration: string | null;
    /** Prosjektnummer (fra bygget da kontrollen ble opprettet; eldre: saksnr.). */
    projectNumber?: string | null;
    /** Intervall i måneder og planlagt neste kontroll («Q4 2027»). */
    intervalMonths?: number | null; nextPlanned?: string | null;
    performedBy: ReportPerson | null; observer: ReportPerson | null;
  };
  results: (InspectionResult & { deviationNumbers: number[] })[];
  /** Målinger (flere per sjekkpunkt; uten sjekkpunkt = generelle). */
  measurements: InspectionMeasurement[];
  deviations: ReportDeviation[];
  previousOpen: ReportDeviation[];
  /** Avvik på anlegget som er lukket siden forrige kontroll (ikke fra denne kontrollen). */
  recentlyClosed?: ReportDeviation[];
  /** «Ikke kontrollert» ved forrige kontroll (FG-790 4.1.3). byResult: resultat-id på denne kontrollen → info. */
  carryover?: {
    previousDate: string; total: number; checkedNow: number; stillNot: number;
    byResult: Record<string, { comment: string | null; dates: string[] }>;
  } | null;
  /** Utfylte vedlegg (tomme er utelatt). rowDeviations: rad-id → avviks-id. */
  forms: ReportForm[];
  /** Opplastede bilder på kontrollen («Last opp fil»). PDF-er flettes inn bakerst i generate.ts. */
  documents: ReportPhoto[];
  generatedAt: string;
  /** Rapport for én leietaker (bare leietakerens avvik, eventuelt fellesareal). */
  tenant?: { name: string; area: string | null; withCommon: boolean } | null;
}

export interface ReportForm {
  title: string;
  kind: FormKind;
  definition: FormDefinition;
  data: FormData;
  rowDeviations: Record<string, number | null>;
  /** Bilder per rad (rad-id → bilder; caption «IR» eller «Foto»). */
  rowPhotos: Record<string, ReportPhoto[]>;
}
