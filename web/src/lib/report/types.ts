import type { Deviation, InspectionResult } from '../types';

/** Alt rapporten trenger, ferdig hentet (bilder som data-URL). Ren data – lett å teste. */
export interface ReportPhoto { src: string; caption?: string | null }

export interface ReportDeviation extends Deviation {
  responsibleName: string | null;
  photos: ReportPhoto[];
  actions: { performedAt: string; by: string; comment: string | null; newStatus: string | null; photos: ReportPhoto[] }[];
}

export interface ReportData {
  org: { name: string; orgNo: string | null; address: string | null; phone: string | null; email: string | null; logo: string | null };
  customer: { name: string; orgNo: string | null; contactName: string | null; contactPhone: string | null; contactEmail: string | null } | null;
  building: { name: string; address: string | null } | null;
  installation: {
    name: string; discipline: string; manufacturer: string | null; model: string | null;
    serialNo: string | null; location: string | null; installedYear: number | null;
  };
  inspection: {
    title: string; status: 'utkast' | 'fullfort'; startedAt: string; completedAt: string | null; summary: string | null;
    performedBy: { name: string; certificate: string | null } | null;
  };
  results: (InspectionResult & { photos: ReportPhoto[] })[];
  deviations: ReportDeviation[];
  previousOpen: ReportDeviation[];
  generatedAt: string;
}
