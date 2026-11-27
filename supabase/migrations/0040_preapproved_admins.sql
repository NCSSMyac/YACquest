-- ═══════════════════════════════════════════════════════════════════════════
-- 0040 — Pre-approved admins (like chair_bootstrap, but for admins, managed in the app).
--
--   • admin_preapproved (email citext PK, added_by, added_at, used_at, used_by). RLS on, NO policies:
--     nobody reads or writes it through the API; everything goes through the RPCs below.
--   • Chair-only RPCs (Admin → Team → "Pre-approved admins"):
--       list_preapproved_admins()                 → rows with a status: waiting | needs_confirm |
--                                                   signed_up | admin | removed
--       add_preapproved_admins(p_emails text[])   → {added:[{email, promoted}], skipped:[{email, reason}]}
--                                                   reason: invalid | duplicate | already_listed | already_admin
--       remove_preapproved_admin(p_email text)    → true when a row was removed (never demotes anyone)
--     Emails are trimmed + lower-cased; at most 200 per call.
--   • AUTO-PROMOTION (preapproved_promote(user), internal): a PARTICIPANT whose confirmed email
--     (auth.users.email, else profiles.email) is on the list and not used yet becomes an admin: the same
--     in-app notice set_role sends ("You’re now a YACquest admin"), one admin_actions 'role_changed'
--     row (actor System, details.reason = 'pre-approved') and the entry is marked used (used_at /
--     used_by, kept, not deleted). Never demotes, never touches chairs or admins, needs
--     email_verified_at (like set_role since 0034), skips a bootstrap role still held back
--     (quickstart_pending_roles: mark_email_verified gives that one), refreshes the prize race.
--     Hooked in ONCE: an AFTER UPDATE OF email_verified_at trigger on profiles (null → set). Every
--     verification path ends there: verify_email_token() and a later Supabase confirmation
--     (on_auth_user_email_confirmed) both go through mark_email_verified(), and the 0034 backfill
--     updates the same column. add_preapproved_admins() promotes an already-verified participant
--     right away.
--   • audit_profiles_role (copy of 0004) + one branch: a role change made by the promotion is logged
--     with actor System and {reason: 'pre-approved'} (instead of the signed-in caller).
--
-- No real email addresses here (public repo): chairs add them in the app.
-- Old app keeps working: only new objects, plus a backward-compatible audit trigger function.
-- No Edge Function changes. Contract: docs/BACKEND.md, section "0040". Run AFTER 0039. Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════
set search_path = public, extensions;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Table
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.admin_preapproved (
  email    citext primary key check (email::text = lower(trim(email::text)) and email::text ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  added_by uuid,                  -- no FK: the list outlives deleted accounts
  added_at timestamptz not null default now(),
  used_at  timestamptz,
  used_by  uuid
);
alter table public.admin_preapproved enable row level security;
-- No policies → no direct access through the API (same as chair_bootstrap).
revoke all on public.admin_preapproved from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Helpers
-- ─────────────────────────────────────────────────────────────────────────────
-- '  Jane@Example.EDU ' → 'jane@example.edu'; null when it isn't an email.
create or replace function public.preapproved_norm_email(p_email text)
returns text language sql immutable set search_path = public, extensions as $$
  select case when e ~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' and length(e) <= 254 then e end
    from (select lower(trim(both from coalesce(p_email, ''))) as e) x;
$$;

-- The email a person signed in with (auth.users), else the profile's copy.
create or replace function public.preapproved_user_email(p_user uuid)
returns text language sql stable security definer set search_path = public, extensions as $$
  select lower(trim(coalesce((select u.email::text from auth.users u where u.id = p_user),
                             (select p.email::text from public.profiles p where p.id = p_user))));
$$;

-- Internal: promote one person if they are on the list. True = promoted now.
create or replace function public.preapproved_promote(p_user uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  p       public.profiles;
  v_email text;
begin
  select * into p from public.profiles where id = p_user for update;
  if p.id is null or p.role <> 'participant' or p.email_verified_at is null then
    return false;   -- never demote, never touch chairs/admins; staff roles need a confirmed email (0034)
  end if;
  -- a bootstrap staff role still held back at sign-up: mark_email_verified() gives that one
  if exists (select 1 from public.quickstart_pending_roles where user_id = p_user) then
    return false;
  end if;
  v_email := public.preapproved_user_email(p_user);
  if v_email is null or not exists (select 1 from public.admin_preapproved where email = v_email::citext and used_at is null) then
    return false;
  end if;
  perform set_config('yacquest.role_reason', 'pre-approved', true);
  update public.profiles set role = 'admin' where id = p_user;
  perform set_config('yacquest.role_reason', '', true);
  update public.admin_preapproved set used_at = now(), used_by = p_user where email = v_email::citext;
  -- the same notice as set_role
  perform public.notify(p_user, 'announcement', 'You’re now a YACquest admin',
    'You can review submissions, award points and run events. Thanks for helping!');
  -- they leave the participant race
  perform public.refresh_prize_race(public.active_cycle_id());
  return true;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Hook: the moment an email becomes verified (every verification path sets this column)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.on_profile_verified_preapproved()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if old.email_verified_at is null and new.email_verified_at is not null and new.role = 'participant' then
    begin
      perform public.preapproved_promote(new.id);
    exception when others then
      raise warning 'YACquest: pre-approved admin promotion failed for %: %', new.id, sqlerrm;  -- never block a verification
    end;
  end if;
  return null;
end $$;
drop trigger if exists profiles_preapproved_admin on public.profiles;
create trigger profiles_preapproved_admin after update of email_verified_at on public.profiles
  for each row execute function public.on_profile_verified_preapproved();

-- Role audit (copy of 0004) + the pre-approved branch: actor System, reason 'pre-approved'.
create or replace function public.audit_profiles_role()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.role is distinct from old.role then
    if coalesce(current_setting('yacquest.role_reason', true), '') = 'pre-approved' then
      perform public.log_admin_action(null, 'role_changed', new.id,
        jsonb_build_object('from', old.role, 'to', new.role, 'reason', 'pre-approved'));
    else
      perform public.log_admin_action(auth.uid(), 'role_changed', new.id,
        jsonb_build_object('from', old.role, 'to', new.role));
    end if;
  end if;
  return null;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Chair-only RPCs
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.list_preapproved_admins()
returns table (email text, added_at timestamptz, added_by_name text, status text, user_id uuid,
               display_name text, handle text, used_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  perform public.require_chair();
  return query
    with acct as (
      select a.email as list_email, pr.id, pr.display_name, pr.handle::text as handle, pr.role, pr.email_verified_at
        from public.admin_preapproved a
        left join lateral (
          select p.* from public.profiles p
           where p.id = a.used_by
              or p.id in (select u.id from auth.users u where lower(u.email::text) = a.email::text)
              or p.email = a.email
           order by (p.id = a.used_by) desc nulls last, p.created_at
           limit 1
        ) pr on true
    )
    select a.email::text, a.added_at, public.display_name_of(a.added_by),
           case
             when c.id is null and a.used_at is not null then 'removed'
             when c.id is null then 'waiting'
             when c.role in ('admin', 'chair') then 'admin'
             when a.used_at is not null then 'removed'
             when c.email_verified_at is null then 'needs_confirm'
             else 'signed_up'
           end,
           c.id, c.display_name, c.handle, a.used_at
      from public.admin_preapproved a
      left join acct c on c.list_email = a.email
     order by (a.used_at is null) desc, a.added_at desc, a.email;
end $$;

create or replace function public.add_preapproved_admins(p_emails text[])
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_chair   uuid := public.require_chair();
  v_raw     text;
  v_email   text;
  v_seen    text[] := '{}';
  v_added   jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
  v_user    uuid;
  v_role    text;
  v_prom    boolean;
begin
  if coalesce(cardinality(p_emails), 0) = 0 then
    perform public.api_error('invalid', 'Paste at least one email.');
  end if;
  if cardinality(p_emails) > 200 then
    perform public.api_error('invalid', 'At most 200 emails at a time.');
  end if;
  perform pg_advisory_xact_lock(hashtext('yacquest:admin_preapproved'));
  foreach v_raw in array p_emails loop
    continue when coalesce(trim(v_raw), '') = '';
    v_email := public.preapproved_norm_email(v_raw);
    if v_email is null then
      v_skipped := v_skipped || jsonb_build_object('email', left(trim(v_raw), 254), 'reason', 'invalid');
      continue;
    end if;
    if v_email = any(v_seen) then
      v_skipped := v_skipped || jsonb_build_object('email', v_email, 'reason', 'duplicate');
      continue;
    end if;
    v_seen := v_seen || v_email;
    if exists (select 1 from public.admin_preapproved where email = v_email::citext) then
      v_skipped := v_skipped || jsonb_build_object('email', v_email, 'reason', 'already_listed');
      continue;
    end if;
    -- an existing account with that email
    select p.id, p.role into v_user, v_role
      from public.profiles p
     where p.id in (select u.id from auth.users u where lower(u.email::text) = v_email) or p.email = v_email::citext
     order by (p.role in ('admin', 'chair')) desc, p.created_at
     limit 1;
    if v_role in ('admin', 'chair') then
      v_skipped := v_skipped || jsonb_build_object('email', v_email, 'reason', 'already_admin');
      v_user := null; v_role := null;
      continue;
    end if;
    insert into public.admin_preapproved (email, added_by) values (v_email, v_chair);
    v_prom := v_user is not null and public.preapproved_promote(v_user);
    v_added := v_added || jsonb_build_object('email', v_email, 'promoted', v_prom);
    v_user := null; v_role := null;
  end loop;
  if jsonb_array_length(v_added) > 0 then
    perform public.log_admin_action(v_chair, 'preapproved_admins_added', null,
      jsonb_build_object('count', jsonb_array_length(v_added),
                         'promoted', (select count(*) from jsonb_array_elements(v_added) x where (x->>'promoted')::boolean)));
  end if;
  return json_build_object('added', v_added, 'skipped', v_skipped);
end $$;

create or replace function public.remove_preapproved_admin(p_email text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  v_chair uuid := public.require_chair();
  v_n     int;
begin
  delete from public.admin_preapproved where email = lower(trim(coalesce(p_email, '')))::citext;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform public.log_admin_action(v_chair, 'preapproved_admin_removed', null, '{}'::jsonb);
  end if;
  return v_n > 0;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Grants (Supabase auto-grants new functions to anon + authenticated)
-- ─────────────────────────────────────────────────────────────────────────────
revoke execute on function
  public.preapproved_norm_email(text), public.preapproved_user_email(uuid), public.preapproved_promote(uuid),
  public.on_profile_verified_preapproved(), public.audit_profiles_role()
from public, anon, authenticated;

revoke execute on function
  public.list_preapproved_admins(), public.add_preapproved_admins(text[]), public.remove_preapproved_admin(text)
from public, anon;
grant execute on function
  public.list_preapproved_admins(), public.add_preapproved_admins(text[]), public.remove_preapproved_admin(text)
to authenticated;

-- Done.
