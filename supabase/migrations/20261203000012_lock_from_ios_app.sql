-- =============================================================================
-- iPhone-appen sender "x-ik-client: ios". Synkede avvik skal være låst for
-- endring fra den på samme måte som fra Android-appen (kun status kan endres).
-- =============================================================================

create or replace function public.ik_deviation_lock_from_app()
returns trigger language plpgsql as $$
begin
  if public.ik_request_client() in ('android', 'ios') then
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
