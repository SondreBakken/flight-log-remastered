-- for share on the profile lookup makes a concurrent relink of the same profile wait, so the
-- pilot-id trigger sees the verification this function writes and drops it. for key share would
-- not block the relink: it updates no key column.
-- Cooldown upsert runs after the pilot-id lookup so an unlinked caller gets P0001, not an FK
-- violation; the upsert's WHERE is the atomic rate-limit gate (RL001).
CREATE OR REPLACE FUNCTION public.issue_pilot_verification(target_user_id text, scraped_email text, code text)
RETURNS integer
LANGUAGE plpgsql
AS $$
declare
  actual_pilot_id integer;
  issuance_rows integer;
begin
  select flightlog_pilot_id into actual_pilot_id
  from public.profiles
  where user_id = target_user_id
  for share;

  if actual_pilot_id is null then
    raise exception 'no flightlog pilot id linked to the target profile';
  end if;

  insert into public.profile_verification_issuance (user_id, last_issued_at)
  values (target_user_id, now())
  on conflict (user_id) do update
  set last_issued_at = excluded.last_issued_at
  where now() >= profile_verification_issuance.last_issued_at + interval '60 seconds';

  get diagnostics issuance_rows = row_count;

  if issuance_rows = 0 then
    raise exception 'a verification code was issued too recently; wait before requesting another'
      using errcode = 'RL001';
  end if;

  -- Re-issuing intentionally resets an already-verified row to pending (#184).
  insert into public.profile_verifications
    (user_id, status, otp_code_hash, otp_expires_at, flightlog_pilot_id, email, failed_attempts)
  values (
    target_user_id,
    'pending',
    encode(sha256(convert_to(code, 'utf8')), 'hex'),
    now() + interval '10 minutes',
    actual_pilot_id,
    scraped_email,
    0
  )
  on conflict (user_id) do update
  set status = 'pending',
      otp_code_hash = excluded.otp_code_hash,
      otp_expires_at = excluded.otp_expires_at,
      flightlog_pilot_id = excluded.flightlog_pilot_id,
      email = excluded.email,
      failed_attempts = 0;

  return actual_pilot_id;
end;
$$;
