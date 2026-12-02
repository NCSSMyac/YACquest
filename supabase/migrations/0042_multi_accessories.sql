-- 0042: several accessories at once, as long as they don't get in each other's way.
--
-- profiles.accessory now holds one id or a comma list ('kwanzaa_scarf,zawadi'). Old single-id looks stay valid, and
-- every function that only passes the look through (leaderboards, shout-outs, Wrapped…) works unchanged.
-- Two accessories CLASH when they cover a body region in common (two held items, two neck items…): equip_look refuses
-- that. The app swaps the clashing one off for you before saving. Same table as src/lib/accessories.ts (a test checks).
--
-- Changes: new table accessory_regions + helper accessory_list(); equip_look, strip_staff_look,
-- profiles_staff_rewards_on_role and clear_closed_seasonal_looks understand the list. Additive and safe to re-run.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Which body regions each accessory covers
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.accessory_regions (
  id      text primary key,
  regions text[] not null default '{}'
);
alter table public.accessory_regions enable row level security;  -- internal: no policies, read by security-definer functions only

insert into public.accessory_regions (id, regions) values
  ('bowtie', array['neck']::text[]),
  ('pearls', array['neck']::text[]),
  ('medal', array['neck']::text[]),
  ('gold_chain', array['neck']::text[]),
  ('harvest_scarf', array['neck']::text[]),
  ('kwanzaa_scarf', array['neck']::text[]),
  ('heralds_horn', array['neck']::text[]),
  ('hero_cape', array['neck', 'torso']::text[]),
  ('gatekeeper_monocle', array['face']::text[]),
  ('diya', array['hand']::text[]),
  ('latte_aplus', array['hand']::text[]),
  ('dreidel', array['hand']::text[]),
  ('candy_cane', array['hand']::text[]),
  ('starlight_lantern', array['hand']::text[]),
  ('party_popper', array['hand']::text[]),
  ('red_envelope', array['hand']::text[]),
  ('kikombe_cha_umoja', array['hand']::text[]),
  ('zawadi', array['hand']::text[]),
  ('royal_scepter', array['hand']::text[]),
  ('sparkles', '{}'::text[])
on conflict (id) do update set regions = excluded.regions;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Helpers
-- ─────────────────────────────────────────────────────────────────────────────
-- 'a, b,,a' → {a,b} (trimmed, no blanks, no repeats, order kept)
create or replace function public.accessory_list(p text)
returns text[] language sql immutable set search_path = public, extensions as $$
  select coalesce(array_agg(x order by first_pos), '{}'::text[])
    from (select trim(t) as x, min(ord) as first_pos
            from unnest(string_to_array(coalesce(p, ''), ',')) with ordinality as u(t, ord)
           where trim(t) <> ''
           group by trim(t)) s;
$$;

-- Do two accessories clash? Same item, a region in common, or either one missing from the table.
create or replace function public.accessories_clash(a text, b text)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select a = b
      or not exists (select 1 from public.accessory_regions r where r.id = a)
      or not exists (select 1 from public.accessory_regions r where r.id = b)
      or exists (select 1 from public.accessory_regions ra, public.accessory_regions rb
                  where ra.id = a and rb.id = b and ra.regions && rb.regions);
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. equip_look: same signature; p_accessory may be a comma list
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.equip_look(p_hat text default null, p_accessory text default null, p_background text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := public.require_user();
  v_unl    text[];
  v_staff  text[] := public.staff_unlocks_for(v_uid);
  v_hat    text := nullif(trim(coalesce(p_hat, '')), '');
  v_accs   text[] := public.accessory_list(p_accessory);
  v_acc    text;
  v_bg     text := nullif(trim(coalesce(p_background, '')), '');
  v_slot   text;
  v_item   text;
  i int;
  j int;
begin
  perform public.claim_seasonal_for(v_uid, now());
  v_unl := public.unlocks_for(v_uid);
  if cardinality(v_accs) > 4 then
    perform public.api_error('look', 'You can wear up to 4 accessories at once.');
  end if;
  for v_slot, v_item in
    select 'hat', v_hat where v_hat is not null
    union all select 'accessory', a from unnest(v_accs) a
    union all select 'background', v_bg where v_bg is not null
  loop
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
  -- 0042: no two accessories may clash
  for i in 1 .. coalesce(cardinality(v_accs), 0) loop
    for j in i + 1 .. cardinality(v_accs) loop
      if public.accessories_clash(v_accs[i], v_accs[j]) then
        perform public.api_error('look', format('%s and %s can’t be worn together.',
          coalesce((select name from public.cosmetics where id = v_accs[i]), (select name from public.staff_cosmetics where id = v_accs[i]), v_accs[i]),
          coalesce((select name from public.cosmetics where id = v_accs[j]), (select name from public.staff_cosmetics where id = v_accs[j]), v_accs[j])));
      end if;
    end loop;
  end loop;
  v_acc := nullif(array_to_string(v_accs, ','), '');
  update public.profiles set hat = v_hat, accessory = v_acc, background = v_bg where id = v_uid;
  return json_build_object('hat', v_hat, 'accessory', v_acc, 'background', v_bg);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Taking items off works item by item inside the accessory list
-- ─────────────────────────────────────────────────────────────────────────────
-- The accessory list without the ids in p_drop (null when nothing is left).
create or replace function public.accessory_without(p text, p_drop text[])
returns text language sql immutable set search_path = public, extensions as $$
  select nullif(array_to_string(array(select a from unnest(public.accessory_list(p)) with ordinality u(a, o)
                                       where not (a = any (coalesce(p_drop, '{}'))) order by o), ','), '');
$$;

create or replace function public.strip_staff_look(p_user uuid, p_only_hero boolean)
returns void language sql security definer set search_path = public, extensions as $$
  update public.profiles p
     set hat        = case when exists (select 1 from public.staff_cosmetics c where c.id = p.hat and (not p_only_hero or c.rule_type = 'hero')) then null else p.hat end,
         accessory  = public.accessory_without(p.accessory,
                        array(select c.id from public.staff_cosmetics c where not p_only_hero or c.rule_type = 'hero')),
         background = case when exists (select 1 from public.staff_cosmetics c where c.id = p.background and (not p_only_hero or c.rule_type = 'hero')) then null else p.background end
   where p.id = p_user;
$$;

create or replace function public.profiles_staff_rewards_on_role()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.role = 'participant' and old.role in ('admin', 'chair') then
    if exists (select 1 from public.staff_cosmetics c where c.id = new.hat) then new.hat := null; end if;
    new.accessory := public.accessory_without(new.accessory, array(select c.id from public.staff_cosmetics c));
    if exists (select 1 from public.staff_cosmetics c where c.id = new.background) then new.background := null; end if;
    if new.avatar = 'golden_yak' then
      new.avatar := coalesce(nullif(new.normal_avatar, 'golden_yak'), 'yak');
    end if;
    if exists (select 1 from public.hero_reigns h where h.user_id = new.id and h.ended_at is null) then
      update public.hero_reigns set ended_at = now(), ended_by = auth.uid() where user_id = new.id and ended_at is null;
      perform public.log_admin_action(auth.uid(), 'hero_cleared', new.id, jsonb_build_object('reason', 'role_changed'));
    end if;
  end if;
  return new;
end $$;

-- 0041's daily cleanup, list-aware (everything else unchanged).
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
         accessory  = public.accessory_without(accessory, v_closed),
         background = case when background = any (v_closed) then null else background end
   where hat = any (v_closed) or public.accessory_list(accessory) && v_closed or background = any (v_closed);
  get diagnostics v_n = row_count;
  update public.seasonal_cleanup_runs set cleared = v_n where day = v_day;
  delete from public.seasonal_cleanup_runs where day < v_day - 90;
  return jsonb_build_object('cleared', v_n);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Grants (Supabase auto-grants new functions to anon + authenticated)
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on public.accessory_regions from anon, authenticated;
revoke execute on function
  public.accessory_list(text), public.accessories_clash(text, text), public.accessory_without(text, text[]),
  public.strip_staff_look(uuid, boolean), public.profiles_staff_rewards_on_role(),
  public.clear_closed_seasonal_looks(timestamptz, boolean)
from public, anon, authenticated, service_role;
revoke execute on function public.equip_look(text, text, text) from public, anon;
grant execute on function public.equip_look(text, text, text) to authenticated;

-- Done.
