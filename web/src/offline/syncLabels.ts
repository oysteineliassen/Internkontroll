/** Navn på det som synkes, entall/flertall: «1 avvik», «20 sjekkpunkter». */
const NAMES: Record<string, [string, string]> = {
  deviations: ['avvik', 'avvik'], inspection_results: ['sjekkpunkt', 'sjekkpunkter'], inspections: ['kontroll', 'kontroller'],
  inspection_measurements: ['måling', 'målinger'], deviation_actions: ['utbedring', 'utbedringer'], work_orders: ['ordre', 'ordre'],
  inspection_forms: ['vedlegg', 'vedlegg'], attachments: ['bilde/fil', 'bilder/filer'], customers: ['kunde', 'kunder'],
  buildings: ['bygg', 'bygg'], tenants: ['leietaker', 'leietakere'], installations: ['anlegg', 'anlegg'], schedule_tasks: ['årshjulsoppgave', 'årshjulsoppgaver'],
  checklist_templates: ['mal', 'maler'], checklist_items: ['malpunkt', 'malpunkter'], checkpoint_bank: ['punkt i sjekkpunktbanken', 'punkter i sjekkpunktbanken'],
  form_templates: ['vedleggsmal', 'vedleggsmaler'], luminaires: ['armatur', 'armaturer'], asset_items: ['utstyr', 'utstyr'], profiles: ['bruker', 'brukere'], organizations: ['firmaopplysning', 'firmaopplysninger'],
};
/** Viktigst først i oppsummeringen. */
const ORDER = ['deviations', 'inspection_results', 'inspections', 'inspection_measurements', 'deviation_actions', 'work_orders', 'inspection_forms',
  'attachments', 'customers', 'buildings', 'tenants', 'installations', 'schedule_tasks', 'checkpoint_bank', 'checklist_templates', 'checklist_items',
  'form_templates', 'luminaires', 'asset_items', 'profiles', 'organizations'];

/** «5 avvik, 20 sjekkpunkter og 2 kontroller» (maks [max] typer, resten som «og N til»). */
export function describeCounts(by: Record<string, number> | undefined, max = 4): string {
  const parts = Object.entries(by ?? {}).filter(([, n]) => n > 0)
    .sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99))
    .map(([t, n]) => `${n} ${(NAMES[t] ?? [t, t])[n === 1 ? 0 : 1]}`);
  if (parts.length <= max) return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} og ${parts[parts.length - 1]}` : parts[0] ?? '';
  const rest = parts.length - max;
  return `${parts.slice(0, max).join(', ')} og ${rest} ${rest === 1 ? 'annen type' : 'andre typer'}`;
}
