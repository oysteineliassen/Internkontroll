-- =============================================================================
-- Avvik låses i Android-appen etter første synk.
--
-- Regel (avklart med Øystein):
--  * Et avvik kan endres fritt i appen til det er synket første gang.
--  * Etter det kan appen bare endre STATUS (via registrert utbedring:
--    status, closed_at, closed_by). Alle andre felt endres kun på web.
--  * Utbedringer (deviation_actions) og etterbilder er nye rader og tillates.
--
-- Appen sender headeren "x-ik-client: android" på alle forespørsler. Kommer en
-- oppdatering av et eksisterende avvik fra appen, overskrives de låste feltene
-- med lagret verdi. Det er et forsvar i dybden; appen hindrer også dette i UI.
-- =============================================================================

create or replace function public.ik_request_client()
returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-ik-client', '')
$$;

create or replace function public.ik_deviation_lock_from_app()
returns trigger language plpgsql as $$
begin
  if public.ik_request_client() = 'android' then
    -- Behold alt fra lagret rad unntatt statusfeltene og felt triggerne setter.
    new := jsonb_populate_record(
      new,
      to_jsonb(old) - array['status', 'closed_at', 'closed_by',
                            'client_updated_at', 'updated_at', 'updated_by']
    );
  end if;
  return new;
end;
$$;

-- Kjøres etter ik_10_before_write (LWW) og før ik_20_deviation_number.
create trigger ik_15_deviation_lock_from_app before update on public.deviations
  for each row execute function public.ik_deviation_lock_from_app();
