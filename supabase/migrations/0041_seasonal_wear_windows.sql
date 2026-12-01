-- ═══════════════════════════════════════════════════════════════════════════
-- 0041 — Seasonal holiday items can only be WORN during their holiday's window; edition stars.
--
--   Decision: seasonal holiday items (rule_type 'seasonal', windows in seasonal_windows) stay in the person's
--   Collection forever (seasonal_unlocks is untouched), but outside their holiday's window they can't be
--   equipped, and anything equipped stops showing once the window closes. Limited event outfits (Brew & Quest,
--   rule_type 'event', 0033) and every other item are unchanged and wearable any time.
--
--   • seasonal_item_wearable(item, at): false only for a seasonal item whose holiday has no window open on at's
--     America/New_York date (the same windows/rule as claiming: seasonal_active()). Internal.
--   • seasonal_wear_message(item, at): "Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!"
--     (the next window, else the latest one). Internal.
--   • equip_look() re-created (copy of 0028): an owned seasonal item outside its window → error
--     `out_of_season: <message>`. Unowned items are still `locked` first.
--   • Daily cleanup: clear_closed_seasonal_looks(at) takes closed seasonal items off profiles (hat / accessory /
--     background → null), at most once per New York day (seasonal_cleanup_runs). Never touches limited or
--     regular items. Notifies nobody. Runs from enqueue_weekly_report_if_due() (the send-emails cron call that
--     already runs the 0037 purge), in its own exception block, so a failure never blocks emails.
--     enqueue_weekly_report_if_due() = copy of 0037 + step 0e.
--   • Edition stars: seasonal_collections(user_id, item_id, season '2026-27', collected_at), one row per season
--     a person collected an item (season = Jul 1 – Jun 30, New York). claim_seasonal_for() (copy of 0035) now also
--     adds a row for every item of every open holiday for this season, even one already owned; the notification
--     body says "Yours to keep in your Collection, wearable every year during the holiday".
--     claim_seasonal_items() returns {claimed, active, seasons: {item_id: ['2026-27', …]}}.
--     Back-fill: one row per existing seasonal_unlocks row, for the season of its unlocked_at.
--
--   The app hides out-of-window seasonal items wherever an avatar is drawn (src/lib/seasonal.ts wearableNow()),
--   so the old app keeps working too: it just can't save them out of season, and the daily cleanup takes them off.
--
-- ADDITIVE (2 new tables, new internal functions, 4 functions re-created with the same signatures; nothing
-- dropped): no downtime, no Edge Function redeploy. Run AFTER 0040. Safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════
set search_path = public, extensions;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Helpers
-- ─────────────────────────────────────────────────────────────────────────────
-- '2026-12-10' → '2026-27'; '2027-03-01' → '2026-27'; '2027-07-01' → '2027-28' (src/lib/seasonal.ts seasonOf()).
create or replace function public.season_of(p_date date)
returns text language sql immutable set search_path = public, extensions as $$
  select s::text || '-' || lpad(((s + 1) % 100)::text, 2, '0')
    from (select case when extract(month from p_date) >= 7 then extract(year from p_date)::int
                      else extract(year from p_date)::int - 1 end as s) x;
$$;

-- True unless p_item is a seasonal item whose holiday has no window open on p_now's New York date.
create or replace function public.seasonal_item_wearable(p_item text, p_now timestamptz default now())
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select not exists (select 1 from public.cosmetics c where c.id = p_item and c.rule_type = 'seasonal')
      or exists (select 1 from public.cosmetics c join public.seasonal_active(p_now) a on a.holiday = c.rule_value
                  where c.id = p_item and c.rule_type = 'seasonal');
$$;

-- "Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!" (src/lib/seasonal.ts outOfSeasonMessage()).
create or replace function public.seasonal_wear_message(p_item text, p_now timestamptz default now())
returns text language sql stable security definer set search_path = public, extensions as $$
  with h as (
    select sh.id, sh.name from public.cosmetics c join public.seasonal_holidays sh on sh.id = c.rule_value
     where c.id = p_item and c.rule_type = 'seasonal'
  ), w as (
    select w.starts_on, w.ends_on
      from public.seasonal_windows w join h on h.id = w.holiday
     order by (w.starts_on > (p_now at time zone 'America/New_York')::date) desc,  -- the next window first …
              case when w.starts_on > (p_now at time zone 'America/New_York')::date then w.starts_on end asc,
              w.starts_on desc                                                       -- … else the latest one
     limit 1
  )
  select case
           when not exists (select 1 from h) then 'That item can’t be worn right now.'
           when not exists (select 1 from w) then (select name from h) || ' items can only be worn during the holiday. They’ll be back next season!'
           else (select name from h) || ' items can be worn '
                || (select case when starts_on = ends_on then to_char(starts_on, 'Mon FMDD')
                                else to_char(starts_on, 'Mon FMDD') || ' – ' || to_char(ends_on, 'Mon FMDD') end from w)
                || '. They’ll be back next season!'
         end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Tables (additive)
-- ─────────────────────────────────────────────────────────────────────────────
-- Which seasons a person collected each seasonal item in (edition stars). No FK to cosmetics (like seasonal_unlocks).
create table if not exists public.seasonal_collections (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  item_id      text not null,
  season       text not null check (season ~ '^\d{4}-\d{2}$'),
  collected_at timestamptz not null default now(),
  primary key (user_id, item_id, season)
);
alter table public.seasonal_collections enable row level security;
revoke all on public.seasonal_collections from anon, authenticated;

-- One row per New York day the closed-seasonal cleanup ran.
create table if not exists public.seasonal_cleanup_runs (
  day     date primary key,
  ran_at  timestamptz not null default now(),
  cleared int not null default 0
);
alter table public.seasonal_cleanup_runs enable row level security;
revoke all on public.seasonal_cleanup_runs from anon, authenticated;

-- Back-fill: every item already owned was collected in the season of its unlock date. Re-running adds nothing.
insert into public.seasonal_collections (user_id, item_id, season, collected_at)
select su.user_id, su.item_id, public.season_of((su.unlocked_at at time zone 'America/New_York')::date), su.unlocked_at
  from public.seasonal_unlocks su
on conflict do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Claiming: copy of 0035 + this season's rows in seasonal_collections + new wording
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.claim_seasonal_for(p_user uuid, p_now timestamptz default now())
returns text[] language plpgsql security definer set search_path = public, extensions as $$
declare
  v_new  text[];
  h      record;
  v_noun text;
begin
  with ins as (
    insert into public.seasonal_unlocks (user_id, item_id, unlocked_at)
    select p_user, c.id, p_now
      from public.cosmetics c
     where c.rule_type = 'seasonal' and c.rule_value in (select a.holiday from public.seasonal_active(p_now) a)
    on conflict do nothing
    returning item_id
  )
  select coalesce(array_agg(ins.item_id order by ins.item_id), '{}'::text[]) into v_new from ins;
  -- 0041: this season's edition, for every open item (owned before or not)
  insert into public.seasonal_collections (user_id, item_id, season, collected_at)
  select p_user, c.id, public.season_of((p_now at time zone 'America/New_York')::date), p_now
    from public.cosmetics c
   where c.rule_type = 'seasonal' and c.rule_value in (select a.holiday from public.seasonal_active(p_now) a)
  on conflict do nothing;
  for h in
    select sh.id, sh.name, sh.emoji, sh.item_noun
      from public.seasonal_holidays sh
     where exists (select 1 from public.cosmetics c where c.rule_type = 'seasonal' and c.rule_value = sh.id and c.id = any (v_new))
     order by sh.sort_order
  loop
    v_noun := coalesce(h.item_noun, 'item');
    perform public.notify(p_user, 'seasonal',
      h.emoji || ' New limited-time ' || v_noun || ' for ' || h.name || ' — see what '
        || case when right(v_noun, 1) = 's' then 'they honor' else 'it honors' end,
      'Free in Prize → Wardrobe → Collection while it lasts. Yours to keep in your Collection, wearable every year during the holiday. Tap “About this item” to learn what it celebrates.');
  end loop;
  return v_new;
end $$;

-- Any logged-in user. Copy of 0028 + `seasons` (owned seasonal item → seasons collected, oldest first).
create or replace function public.claim_seasonal_items()
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := public.require_user();
  v_new text[];
begin
  v_new := public.claim_seasonal_for(v_uid, now());
  return json_build_object(
    'claimed', to_json(v_new),
    'active', (select coalesce(json_agg(json_build_object('holiday', a.holiday, 'endsOn', a.ends_on) order by a.ends_on), '[]'::json)
                 from public.seasonal_active(now()) a),
    'seasons', (select coalesce(json_object_agg(x.item_id, x.seasons), '{}'::json)
                  from (select sc.item_id, json_agg(sc.season order by sc.season) as seasons
                          from public.seasonal_collections sc
                         where sc.user_id = v_uid
                           and exists (select 1 from public.seasonal_unlocks su where su.user_id = v_uid and su.item_id = sc.item_id)
                         group by sc.item_id) x));
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. equip_look: copy of 0028 + seasonal items only inside their window
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.equip_look(p_hat text default null, p_accessory text default null, p_background text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := public.require_user();
  v_unl    text[];
  v_staff  text[] := public.staff_unlocks_for(v_uid);
  v_hat    text := nullif(trim(coalesce(p_hat, '')), '');
  v_acc    text := nullif(trim(coalesce(p_accessory, '')), '');
  v_bg     text := nullif(trim(coalesce(p_background, '')), '');
  v_slot   text;
  v_item   text;
begin
  perform public.claim_seasonal_for(v_uid, now());
  v_unl := public.unlocks_for(v_uid);
  foreach v_slot in array array['hat', 'accessory', 'background'] loop
    v_item := case v_slot when 'hat' then v_hat when 'accessory' then v_acc else v_bg end;
    continue when v_item is null;
    if exists (select 1 from public.cosmetics c where c.id = v_item and c.slot = v_slot) then
      if not (v_item = any (v_unl)) then
        perform public.api_error('locked', 'Unlock this first!');
      end if;
      -- 0041: seasonal holiday items only while their holiday's window is open (America/New_York).
      if not public.seasonal_item_wearable(v_item, now()) then
        perform public.api_error('out_of_season', public.seasonal_wear_message(v_item, now()));
      end if;
    elsif public.is_staff_user(v_uid)
          and exists (select 1 from public.staff_cosmetics c where c.id = v_item and c.slot = v_slot) then
      if not (v_item = any (v_staff)) then
        perform public.api_error('locked', 'Unlock this first!');
      end if;
    else
      perform public.api_error('look', 'That item doesn’t go there.');
    end if;
  end loop;
  update public.profiles set hat = v_hat, accessory = v_acc, background = v_bg where id = v_uid;
  return json_build_object('hat', v_hat, 'accessory', v_acc, 'background', v_bg);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Daily cleanup: take off seasonal items whose window has closed
-- ─────────────────────────────────────────────────────────────────────────────
-- Returns {"cleared": n} or {"skipped": "ran_today"} (once per New York day; p_force skips that check).
create or replace function public.clear_closed_seasonal_looks(p_now timestamptz default now(), p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_day    date := (p_now at time zone 'America/New_York')::date;
  v_closed text[];
  v_n      int;
begin
  if coalesce(p_force, false) then
    insert into public.seasonal_cleanup_runs (day, ran_at) values (v_day, p_now)
    on conflict (day) do update set ran_at = excluded.ran_at;
  else
    insert into public.seasonal_cleanup_runs (day, ran_at) values (v_day, p_now) on conflict (day) do nothing;
    if not found then
      return jsonb_build_object('skipped', 'ran_today');
    end if;
  end if;
  select coalesce(array_agg(c.id), '{}'::text[]) into v_closed
    from public.cosmetics c
   where c.rule_type = 'seasonal' and not public.seasonal_item_wearable(c.id, p_now);
  update public.profiles
     set hat        = case when hat = any (v_closed) then null else hat end,
         accessory  = case when accessory = any (v_closed) then null else accessory end,
         background = case when background = any (v_closed) then null else background end
   where hat = any (v_closed) or accessory = any (v_closed) or background = any (v_closed);
  get diagnostics v_n = row_count;
  update public.seasonal_cleanup_runs set cleared = v_n where day = v_day;
  delete from public.seasonal_cleanup_runs where day < v_day - 90;
  return jsonb_build_object('cleared', v_n);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Per-run hook: copy of 0037 + step 0e (the cleanup). Nothing else changes.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.enqueue_weekly_report_if_due()
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  rs     public.report_settings;
  v_now  timestamp := now() at time zone 'America/New_York';
  v_due  timestamp;
  v_to   text[];
  rep    json;
  v_new  boolean;
  sh     json;
begin
  perform public.require_service_role();
  -- 0. (0024) RSVP reminders ride along on this call. A failure here never blocks the report / emails.
  begin
    perform public.queue_event_reminders();
  exception when others then
    raise warning 'queue_event_reminders failed: %', sqlerrm;
  end;
  -- 0b. (0026) Event follow-ups ride along too. A failure here never blocks the report / emails.
  begin
    perform public.queue_event_followups();
  exception when others then
    raise warning 'queue_event_followups failed: %', sqlerrm;
  end;
  -- 0c. (0028) End-of-year: "Your YACquest Wrapped is here!" once per cycle. Never blocks the rest.
  begin
    perform public.queue_wrapped_notifications();
  exception when others then
    raise warning 'queue_wrapped_notifications failed: %', sqlerrm;
  end;
  -- 0d. (0037) Retention purge, at most once a day. Never blocks the rest.
  begin
    perform public.purge_email_data(now(), false);
  exception when others then
    raise warning 'purge_email_data failed: %', sqlerrm;
  end;
  -- 0e. (0041) Take off seasonal items whose window has closed, at most once a day. Never blocks the rest.
  begin
    perform public.clear_closed_seasonal_looks(now(), false);
  exception when others then
    raise warning 'clear_closed_seasonal_looks failed: %', sqlerrm;
  end;
  select * into rs from public.report_settings where id = 1;
  if rs.id is null or not rs.weekly_enabled then
    return false;
  end if;
  -- ISO week starts Monday; weekly_day 0 = Sunday = last day of the ISO week.
  v_due := date_trunc('week', v_now) + make_interval(days => (rs.weekly_day + 6) % 7, hours => rs.weekly_hour);
  if v_now < v_due then
    return false;
  end if;
  v_to := public.report_recipients();
  if cardinality(v_to) = 0 then
    return false;
  end if;
  if exists (select 1 from public.email_outbox where dedupe_key = 'weekly:' || to_char(v_now, 'IYYY-IW')) then
    return false;
  end if;
  rep := public.build_weekly_report();
  v_new := public.enqueue_email('weekly_report', v_to, rep->>'subject', rep->>'text', rep->>'html',
                                'weekly:' || to_char(v_now, 'IYYY-IW'));
  -- 0012: when a report is really queued and last month is final, tell the Adventurer of the Month
  -- (once per calendar month: the winner of month M is announced during month M+1).
  if v_new then
    sh := public.monthly_shoutout_data();
    if sh is not null and (sh->>'final')::boolean
       and not exists (select 1 from public.notifications n
                        where n.user_id = (sh->>'userId')::uuid and n.kind = 'announcement'
                          and n.title = '⭐ You’re Adventurer of the Month!'
                          and n.created_at >= date_trunc('month', v_now) at time zone 'America/New_York') then
      perform public.notify((sh->>'userId')::uuid, 'announcement', '⭐ You’re Adventurer of the Month!',
        format('You earned %s points in %s — more than any other adventurer. Keep questing!',
               sh->>'pointsThisMonth', public.month_label(sh->>'month')));
    end if;
  end if;
  return v_new;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Grants (Supabase auto-grants new functions to anon + authenticated)
-- ─────────────────────────────────────────────────────────────────────────────
-- Internal helpers: nobody calls these through the API.
revoke execute on function
  public.season_of(date), public.seasonal_item_wearable(text, timestamptz), public.seasonal_wear_message(text, timestamptz),
  public.claim_seasonal_for(uuid, timestamptz), public.clear_closed_seasonal_looks(timestamptz, boolean)
from public, anon, authenticated, service_role;

-- Logged-in users (each function checks the user itself).
revoke execute on function public.claim_seasonal_items(), public.equip_look(text, text, text) from public, anon;
grant execute on function public.claim_seasonal_items(), public.equip_look(text, text, text) to authenticated;

-- Edge Function `send-emails` (service_role key) / pg_cron only (unchanged).
revoke execute on function public.enqueue_weekly_report_if_due() from public, anon, authenticated, service_role;
grant execute on function public.enqueue_weekly_report_if_due() to service_role;

-- Done.
