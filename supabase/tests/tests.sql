-- =============================================================================
-- YACquest database tests. Run by run_tests.sh AFTER stubs.sql + 0001_init.sql.
-- Every assertion raises on failure; psql runs with ON_ERROR_STOP=1, so any
-- failure makes the script exit non-zero.
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- ---------------------------------------------------------------------------
-- Test helpers (schema t)
-- ---------------------------------------------------------------------------
drop schema if exists t cascade;
create schema t;
grant usage on schema t to public;

create table t.users (name text primary key, id uuid not null);
insert into t.users values
  ('chair1', '00000000-0000-0000-0000-0000000000c1'),
  ('chair2', '00000000-0000-0000-0000-0000000000c2'),
  ('admin',  '00000000-0000-0000-0000-0000000000ad'),
  ('alice',  '00000000-0000-0000-0000-0000000000a1'),
  ('bob',    '00000000-0000-0000-0000-0000000000b0'),
  ('ref2',   '00000000-0000-0000-0000-0000000000b2'),
  ('ref3',   '00000000-0000-0000-0000-0000000000b3'),
  ('ref4',   '00000000-0000-0000-0000-0000000000b4'),
  ('carol',  '00000000-0000-0000-0000-000000000ca0'),
  ('dave',   '00000000-0000-0000-0000-000000000da0'),
  ('erin',   '00000000-0000-0000-0000-000000000e70'),
  ('frank',  '00000000-0000-0000-0000-000000000f70'),
  ('unver',  '00000000-0000-0000-0000-000000000099'),
  ('nometa', '00000000-0000-0000-0000-0000000000aa');
grant select on t.users to public;

create function t.u(p_name text) returns uuid language sql stable as $$
  select id from t.users where name = p_name;
$$;

create function t.pass(p_label text) returns void language plpgsql as $$
begin
  perform set_config('t.passed', (coalesce(nullif(current_setting('t.passed', true), ''), '0')::int + 1)::text, false);
  raise notice 'ok - %', p_label;
end $$;

create function t.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then
    raise exception 'FAIL: %', p_label;
  end if;
  perform t.pass(p_label);
end $$;

create function t.eq(p_got anyelement, p_want anyelement, p_label text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL: % (got %, want %)', p_label, p_got, p_want;
  end if;
  perform t.pass(p_label);
end $$;

-- Expect `p_sql` to fail with an API error "<p_code>: ..."
create function t.throws(p_sql text, p_code text, p_label text) returns void language plpgsql as $$
declare v_msg text; v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    v_msg := sqlerrm; v_state := sqlstate;
  end;
  if v_msg is null then
    raise exception 'FAIL: % (no error raised)', p_label;
  end if;
  if v_msg not like p_code || ': %' or v_state <> 'P0001' then
    raise exception 'FAIL: % (got [%] %)', p_label, v_state, v_msg;
  end if;
  perform t.pass(p_label);
end $$;

-- Expect `p_sql` to be refused by permissions / RLS (42501).
create function t.denied(p_sql text, p_label text) returns void language plpgsql as $$
declare v_msg text; v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    v_msg := sqlerrm; v_state := sqlstate;
  end;
  if v_state is distinct from '42501' then
    raise exception 'FAIL: % (got [%] %)', p_label, v_state, coalesce(v_msg, 'no error');
  end if;
  perform t.pass(p_label);
end $$;

-- Session switching macros (psql variables expand to SQL text).
\set as_super 'reset role;'
\set as_chair1 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000c1''; set role authenticated;'
\set as_chair2 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000c2''; set role authenticated;'
\set as_admin  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000ad''; set role authenticated;'
\set as_alice  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000a1''; set role authenticated;'
\set as_bob    'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000b0''; set role authenticated;'
\set as_ref2   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000b2''; set role authenticated;'
\set as_ref3   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000b3''; set role authenticated;'
\set as_ref4   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000b4''; set role authenticated;'
\set as_carol  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000ca0''; set role authenticated;'
\set as_erin   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000e70''; set role authenticated;'
\set as_anon   'reset role; set request.jwt.claim.role = ''anon''; set request.jwt.claim.sub = ''''; set role anon;'
\set as_dave    'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000da0''; set role authenticated;'
\set as_zed   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-00000000027a''; set role authenticated;'
\set as_yuri  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-00000000027b''; set role authenticated;'
-- Edge Function with the service_role key:
\set as_service 'reset role; set request.jwt.claim.role = ''service_role''; set request.jwt.claim.sub = ''''; set role service_role;'
-- pg_cron / SQL Editor: database superuser, no API user, no JWT:
\set as_cron    'reset role; set request.jwt.claim.role = ''''; set request.jwt.claim.sub = '''';'

-- 0034 TEST STAND-IN for the backfill: the accounts these tests create with a confirmed email play the
-- part of accounts that existed before 0034 (backfill_email_verified() marks those verified). Fires after
-- on_auth_user_created (profile made) and before on_auth_user_quickstart (triggers run in name order).
-- Section 0034 below disables it to test brand-new quick-start accounts.
create function t.mark_preexisting_verified() returns trigger language plpgsql as $$
begin
  if new.email_confirmed_at is not null then
    update public.profiles set email_verified_at = new.email_confirmed_at where id = new.id and email_verified_at is null;
  end if;
  return null;
end $$;
create trigger on_auth_user_mark_test_verified after insert on auth.users
  for each row execute function t.mark_preexisting_verified();

-- =============================================================================
-- 0. CONFIG (0004: 4 prizes × $75, Sheets sync removed)
-- =============================================================================
do $$ begin
  perform t.eq((select prize_count from app_config), 4, '0004: 4 prize spots');
  perform t.eq((select prize_value_usd from app_config), 75, '0004: $75 prizes');
  perform t.eq((select prize_goal from app_config), 350, '0018: goal 350 after all migrations (0016/0017 run before 0018)');
  perform t.eq((select column_default from information_schema.columns where table_name = 'app_config' and column_name = 'prize_goal'), '350', '0018: prize_goal column default 350');
  perform t.eq((select rule_value from cosmetics where id = 'sparkles'), '300', '0018: Sparkle Aura at 300 points');
  perform t.eq((select near_goal_points from report_settings), 75, '0018: close-to-the-prize range 75');
  perform t.eq((select column_default from information_schema.columns where table_name = 'report_settings' and column_name = 'near_goal_points'), '75', '0018: near_goal_points column default 75');
  perform t.ok(position('), 350) as prize_goal' in pg_get_functiondef('public.badges_for(uuid)'::regprocedure)) > 0, '0018: badges_for fallback goal 350');
  perform t.ok(to_regclass('public.sync_status') is null, '0004: sync_status table dropped');
  perform t.eq((select count(*) from report_settings), 1::bigint, 'report_settings seeded with one row');
  perform t.ok(not exists (select 1 from pg_proc where proname = 'submit_claim_info' and pronargs = 4), 'old 4-arg submit_claim_info dropped');
end $$;

-- =============================================================================
-- 1. SIGN-UP TRIGGER
-- =============================================================================
:as_super
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.u('chair1'), 'Iesha.Landis.YAC@ncssm.edu', now(), '{"handle":"iesha","display_name":"Iesha","campus":"unc","avatar":"mage"}'),
  (t.u('chair2'), 'jacob.rodriguez.yac@ncssm.edu', now(), '{"handle":"jacob","display_name":"Jacob","campus":"duke","avatar":"knight"}'),
  (t.u('admin'),  'helper@example.edu', now(), '{"handle":"helper","display_name":"Helper","campus":"ncsu","avatar":"ranger"}'),
  (t.u('alice'),  'alice@example.edu', now(), '{"handle":"alice","display_name":"Alice A.","campus":"duke","avatar":"yak"}'),
  (t.u('unver'),  'unver@example.edu', null,  '{"handle":"unver","display_name":"Unverified","campus":"unc","avatar":"yak"}');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select t.u(n), n || '@example.edu', now(),
       jsonb_build_object('handle', n, 'display_name', initcap(n), 'campus', c, 'avatar', 'yak',
                          'friend_code', lower((select friend_code from public.profiles where id = t.u('alice'))))
  from (values ('bob','unc'), ('ref2','unc'), ('ref3','ncsu'), ('ref4','duke')) v(n, c);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select t.u(n), n || '@example.edu', now(),
       jsonb_build_object('handle', n, 'display_name', initcap(n), 'campus', c, 'avatar', 'knight')
  from (values ('carol','duke'), ('dave','unc'), ('erin','ncsu'), ('frank','unc')) v(n, c);
insert into auth.users (id, email) values (t.u('nometa'), 'no.meta-data@example.edu');

do $$ begin
  perform t.eq((select role from profiles where id = t.u('chair1')), 'chair', 'bootstrap email (mixed case) becomes chair');
  perform t.eq((select role from profiles where id = t.u('chair2')), 'chair', 'second bootstrap email becomes chair');
  perform t.eq((select role from profiles where id = t.u('alice')),  'participant', 'normal email becomes participant');
  perform t.eq((select campus from profiles where id = t.u('alice')), 'duke', 'campus from metadata');
  perform t.eq((select display_name from profiles where id = t.u('alice')), 'Alice A.', 'display name from metadata');
  perform t.ok((select friend_code ~ '^YAC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$' from profiles where id = t.u('alice')), 'friend code generated');
  perform t.eq((select referred_by from profiles where id = t.u('bob')), t.u('alice'), 'referral metadata sets referred_by (case-insensitive code)');
  perform t.eq((select count(*) from profiles where referred_by = t.u('alice')), 4::bigint, 'four referred friends');
  perform t.ok((select referred_by is null from profiles where id = t.u('carol')), 'no friend code → no referrer');
  perform t.eq((select count(*) from notifications where user_id = t.u('alice') and title = 'Welcome to YACquest!'), 1::bigint, 'welcome notification');
  perform t.eq((select points from profiles where id = t.u('alice')), 0, 'starts with 0 points');
  perform t.ok((select handle::text = 'no.metadata' and campus = 'unc' and display_name = 'no.meta-data' from profiles where id = t.u('nometa')), 'user without metadata gets fallbacks');
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('x1@example.edu', '{"handle":"a b","display_name":"Xx","campus":"unc"}')$q$, 'handle', 'invalid handle rejected');
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('x2@example.edu', '{"handle":"ALICE","display_name":"Xx","campus":"unc"}')$q$, 'handle', 'duplicate handle (case-insensitive) rejected');
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('x3@example.edu', '{"handle":"xthree","display_name":"Xx","campus":"unc","friend_code":"YAC-0000"}')$q$, 'friendCode', 'unknown friend code rejected');
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('x4@example.edu', '{"handle":"xfour","display_name":"Xx","campus":"mit"}')$q$, 'campus', 'bad campus rejected');
end $$;

-- =============================================================================
-- 2. ANON: handle_available / friend_code_exists
-- =============================================================================
:as_anon
do $$ begin
  perform t.eq(handle_available('alice'), false, 'handle_available: taken');
  perform t.eq(handle_available('Alice'), false, 'handle_available: taken (case-insensitive)');
  perform t.eq(handle_available('newbie_1'), true, 'handle_available: free');
  perform t.eq(handle_available('ab'), false, 'handle_available: too short');
  perform t.eq(handle_available('bad name'), false, 'handle_available: bad chars');
  perform t.eq(friend_code_exists('YAC-0000'), false, 'friend_code_exists: unknown');
  perform t.ok((select count(*) from app_config) = 1, 'anon can read app_config');
  perform t.ok((select count(*) from activities) = 17, 'anon can read 17 activities (0030: + event_survey; 0034: + finals_study_break)');
  perform t.denied('select dashboard_stats()', 'anon cannot call dashboard_stats');
  perform t.denied('select count(*) from profiles', 'anon cannot read profiles');
end $$;
:as_super
do $$
declare v_code text := (select friend_code from profiles where id = t.u('alice'));
begin
  perform set_config('t.code', v_code, false);
end $$;
:as_anon
do $$ begin
  perform t.eq(friend_code_exists(lower(' ' || current_setting('t.code') || ' ')), true, 'friend_code_exists: known (trim + case-insensitive)');
end $$;

-- =============================================================================
-- 3. ROLES: set_role
-- =============================================================================
:as_alice
do $$ begin
  perform t.throws(format('select set_role(%L, ''admin'')', t.u('bob')), 'forbidden', 'participant cannot set_role');
end $$;
:as_chair1
do $$ begin
  perform t.throws(format('select set_role(%L, ''admin'')', t.u('unver')), 'not_verified', 'unconfirmed email cannot become admin');
  perform t.throws(format('select set_role(%L, ''participant'')', t.u('chair2')), 'forbidden', 'chair cannot demote the other chair');
  perform t.throws(format('select set_role(%L, ''participant'')', t.u('chair1')), 'forbidden', 'chair cannot demote self via set_role');
  perform t.throws(format('select set_role(%L, ''chair'')', t.u('unver')), 'not_verified', 'unconfirmed email cannot become chair');
  perform t.throws(format('select set_role(%L, ''owner'')', t.u('alice')), 'forbidden', 'set_role rejects unknown roles');
  perform t.throws(format('select set_role(%L, ''admin'')', gen_random_uuid()), 'not_found', 'set_role unknown user');
  perform set_role(t.u('admin'), 'admin');
  perform t.eq((select role from profiles where id = t.u('admin')), 'admin', 'chair makes a confirmed user admin');
  perform t.ok((select count(*) from notifications where user_id = t.u('admin')) = 0, 'chair cannot read other users notifications');
  perform t.ok((select count(*) from list_team()) = 3, 'list_team shows 2 chairs + 1 admin');
  perform t.ok((select email_verified from list_team() where id = t.u('admin')), 'list_team email_verified');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from notifications where user_id = t.u('admin') and title like '%admin%'), 'new admin notified');
end $$;
:as_admin
do $$ begin
  perform t.throws('select list_team()', 'forbidden', 'admin cannot list_team');
  perform t.throws(format('select set_role(%L, ''admin'')', t.u('bob')), 'forbidden', 'admin cannot set_role');
end $$;

-- =============================================================================
-- 4. EVENTS (admin)
-- =============================================================================
:as_alice
do $$ begin
  perform t.throws($q$select create_event('{"title":"Nope","campus":"duke","kind":"active","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T20:00:00Z","password":"abcd"}')$q$, 'forbidden', 'participant cannot create_event');
end $$;
:as_admin
do $$
declare
  mk jsonb;
  ev json;
begin
  perform t.throws($q$select create_event('{"title":"ab","campus":"duke","kind":"active","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T20:00:00Z","password":"abcd"}')$q$, 'title', 'event title too short');
  perform t.throws($q$select create_event('{"title":"Thing","campus":"duke","kind":"active","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T20:00:00Z","password":"abc"}')$q$, 'password', 'event password too short');
  perform t.throws($q$select create_event('{"title":"Thing","campus":"duke","kind":"active","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T17:00:00Z","password":"abcd"}')$q$, 'endsAt', 'event ends before start');

  ev := create_event(jsonb_build_object('title','Home Live','campus','duke','kind','active','location','Bryan Center',
          'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '2 hours', 'checkInGraceMinutes', 60, 'password', 'Secret1'));
  perform t.eq(ev->>'activityId', 'home_event', 'create_event derives home_event');
  perform t.eq(ev->>'password', 'Secret1', 'create_event returns password');
  perform t.eq((ev->>'attendeeCount')::int, 0, 'create_event camelCase attendeeCount');
  ev := create_event(jsonb_build_object('title','Panel Live','campus','unc','kind','active',
          'startsAt', now() - interval '10 minutes', 'endsAt', now() + interval '1 hour', 'password', 'panel'));
  perform t.eq(ev->>'activityId', 'home_event', 'active tier → home_event (Active Event)');
  ev := create_event(jsonb_build_object('title','Zoom Trivia','campus','all','kind','digital',
          'startsAt', now() + interval '1 day', 'endsAt', now() + interval '1 day 1 hour', 'password', 'zoom'));
  perform t.eq(ev->>'activityId', 'digital_event', 'digital tier → digital_event');
  perform delete_event((ev->>'id')::uuid);
  ev := create_event(jsonb_build_object('title','Cross Live','campus','all','kind','high_impact',
          'startsAt', now() + interval '20 minutes', 'endsAt', now() + interval '3 hours', 'password', 'triangle'));
  perform t.eq(ev->>'activityId', 'cross_campus_event', 'high_impact tier → cross_campus_event');
  perform t.eq(ev->>'campus', 'all', 'campus kept as chosen');
  perform t.ok((ev->>'crossCampus')::boolean, 'campus all sets crossCampus');
  perform t.throws($q$select create_event('{"title":"Thing","campus":"mars","kind":"active","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T20:00:00Z","password":"abcd"}')$q$, 'campus', 'invalid campus rejected');
  perform t.throws($q$select create_event('{"title":"Thing","campus":"duke","kind":"social","startsAt":"2026-12-01T18:00:00Z","endsAt":"2026-12-01T20:00:00Z","password":"abcd"}')$q$, 'kind', 'old kinds rejected');
  ev := create_event(jsonb_build_object('title','Social Live 2','campus','ncsu','kind','active',
          'startsAt', now() - interval '3 hours', 'endsAt', now() - interval '30 minutes', 'checkInGraceMinutes', 60, 'password', 'serve'));
  ev := create_event(jsonb_build_object('title','Future Event','campus','duke','kind','active',
          'startsAt', now() + interval '2 hours', 'endsAt', now() + interval '4 hours', 'password', 'future'));
  ev := create_event(jsonb_build_object('title','Past Event','campus','duke','kind','active',
          'startsAt', now() - interval '5 hours', 'endsAt', now() - interval '2 hours', 'checkInGraceMinutes', 60, 'password', 'past'));
  ev := update_event((select id from events where title = 'Future Event'),
          jsonb_build_object('title','Future Event','campus','duke','kind','high_impact',
          'startsAt', now() + interval '2 hours', 'endsAt', now() + interval '4 hours', 'password', 'future2'));
  perform t.eq(ev->>'activityId', 'cross_campus_event', 'update_event re-derives activity');
  perform t.eq(ev->>'password', 'future2', 'update_event updates password');
  perform t.eq((select count(*) from admin_list_events()), 6::bigint, 'admin_list_events lists all');
  perform t.ok((select bool_and(password is not null) from admin_list_events()), 'admin_list_events includes passwords');
  perform t.eq((select count(*) from event_secrets), 6::bigint, 'admin can read event_secrets');
end $$;

-- =============================================================================
-- 5. CHECK-IN + REFERRAL
-- =============================================================================
:as_alice
do $$
declare r json;
begin
  perform t.eq((select count(*) from events), 6::bigint, 'participant can read events');
  perform t.eq((select count(*) from event_secrets), 0::bigint, 'participant cannot read event_secrets');
  perform t.denied(format('select event_json(%L)', (select id from events where title = 'Home Live')), 'participant cannot call internal event_json');
  perform t.throws(format('select check_in(%L, %L)', gen_random_uuid(), 'x'), 'not_found', 'check_in unknown event');
  perform t.throws(format('select check_in(%L, %L)', (select id from events where title = 'Home Live'), 'wrong'), 'wrong_password', 'check_in wrong password');
  perform t.throws(format('select check_in(%L, %L)', (select id from events where title = 'Home Live'), ''), 'wrong_password', 'check_in empty password');
  perform t.throws(format('select check_in(%L, %L)', (select id from events where title = 'Future Event'), 'future2'), 'not_open', 'check_in too early');
  perform t.throws(format('select check_in(%L, %L)', (select id from events where title = 'Past Event'), 'past'), 'expired', 'check_in after grace');

  r := check_in((select id from events where title = 'Home Live'), '  sEcReT1 ');
  perform t.eq((r->>'points')::int, 20, 'home event = tier 2 = 20 (password trimmed, case-insensitive)');
  perform t.eq(r->>'activityId', 'home_event', 'returns activityId');
  perform t.throws(format('select check_in(%L, %L)', (select id from events where title = 'Home Live'), 'Secret1'), 'duplicate', 'check_in duplicate');
  r := check_in((select id from events where title = 'Panel Live'), 'PANEL');
  perform t.eq(r->>'activityId', 'home_event', 'active-tier check-in activity');
  perform t.eq((r->>'points')::int, 20, 'active tier = 20');
  r := check_in((select id from events where title = 'Cross Live'), 'triangle');  -- opens 30 min early
  perform t.eq((r->>'points')::int, 35, 'cross-campus = tier 1 = 35 (30-min early window)');
  r := check_in((select id from events where title = 'Social Live 2'), 'serve');  -- ended, within grace
  perform t.eq((r->>'points')::int, 20, 'check-in within grace period works');
  perform t.eq((select points from profiles where id = auth.uid()), 95, 'profile points maintained by trigger');
  perform t.eq((select attendee_count from events where title = 'Home Live'), 1, 'attendee_count bumped');
  perform t.eq((select count(*) from ledger where source = 'referral'), 0::bigint, 'no referral for non-referred user');
end $$;

:as_bob
do $$ begin
  perform check_in((select id from events where title = 'Home Live'), 'secret1');
  perform check_in((select id from events where title = 'Panel Live'), 'panel');
  perform t.eq((select points from profiles where id = auth.uid()), 75, 'bob has 40 + 35 joined-with-code bonus');
  perform t.eq((select count(*) from ledger where user_id <> auth.uid()), 0::bigint, 'RLS: bob cannot see alice''s ledger (incl. referral row)');
end $$;
:as_ref2
select check_in((select id from events where title = 'Home Live'), 'secret1') \g /dev/null
:as_ref3
select check_in((select id from events where title = 'Home Live'), 'secret1') \g /dev/null
:as_ref4
select check_in((select id from events where title = 'Home Live'), 'secret1') \g /dev/null
:as_super
do $$ begin
  perform t.eq((select count(*) from ledger where source = 'referral' and user_id = t.u('alice')), 3::bigint, 'referral bonus capped at 3 per cycle');
  perform t.eq((select count(*) from ledger where activity_id = 'joined_with_code'), 4::bigint, 'every new member who used a code gets the joined bonus once (even past the referrer cap)');
  perform t.eq((select count(*) from ledger where activity_id = 'joined_with_code' and user_id = t.u('bob')), 1::bigint, 'bob joined bonus only once');
  perform t.eq((select count(*) from ledger where source = 'referral' and ref_id = t.u('bob')::text), 1::bigint, 'only bob''s FIRST check-in pays a referral');
  perform t.ok((select bool_and(amount = 35 and activity_id in ('bring_new_alum','joined_with_code')) from ledger where source = 'referral'), 'referral rows are tier 1 (35)');
  perform t.eq((select points from profiles where id = t.u('alice')), 200, 'alice 95 + 3×35 referral');
  perform t.eq((select count(*) from notifications where user_id = t.u('alice') and title = '+35 for bringing a friend'), 3::bigint, 'referrer notified each time');
  perform t.eq((select attendee_count from events where title = 'Home Live'), 5, 'attendee_count = 5');
end $$;
:as_alice
do $$ begin
  perform t.eq((dashboard_stats()->>'referralsUsed')::int, 3, 'dashboard referralsUsed');
  perform t.eq((dashboard_stats()->>'points')::int, 200, 'dashboard points');
end $$;

-- =============================================================================
-- 6. SUBMISSIONS: can_submit / submit_proof
-- =============================================================================
:as_alice
do $$
declare
  me text := auth.uid()::text;
  s submissions;
begin
  perform t.ok(can_submit('home_event') like 'That quest can%', 'can_submit: event activities are not screenshot quests');
  perform t.ok(can_submit('nope') is not null, 'can_submit: unknown activity');
  perform t.ok(can_submit('survey') is null, 'can_submit: survey OK');
  perform t.throws(format('select submit_proof(%L, null, %L, %L)', 'survey', 'someone-else/x.jpg', ''), 'file_type', 'submit_proof: path must start with own uid');
  perform t.throws(format('select submit_proof(%L, null, %L, %L)', 'survey', me || '/x.jpg', repeat('x', 281)), 'note', 'submit_proof: note > 280');
  s := submit_proof('survey', null, me || '/survey.jpg', '  done ');
  perform t.eq(s.status, 'pending', 'submit_proof returns pending row');
  perform t.eq(s.note, 'done', 'note trimmed');
  perform t.ok(can_submit('poll') like 'Digital quests are limited to 1 per week%', 'can_submit: tier-3 weekly cap (combined)');
  perform t.throws(format('select submit_proof(%L, null, %L, %L)', 'poll', me || '/p.jpg', ''), 'limit', 'submit_proof: weekly cap enforced');

  perform submit_proof('annual_fund', null, me || '/af.jpg', '');
  perform t.ok(can_submit('annual_fund') = 'You already submitted this one for this cycle.', 'can_submit: once per cycle');

  perform submit_proof('social_tag', null, me || '/t1.jpg', '');
  perform submit_proof('social_tag', null, me || '/t2.jpg', '');
  perform t.ok(can_submit('social_tag') = 'Social tags are limited to 2 per month.', 'can_submit: social tag monthly cap');

  perform t.ok(can_submit('event_photos') = 'Pick the event the photo is from.', 'can_submit: photo needs event');
  perform t.ok(can_submit('event_photos', (select id from events where title = 'Past Event')) = 'You can only upload photos from events you checked in to.', 'can_submit: photo needs check-in');
  perform submit_proof('event_photos', (select id from events where title = 'Home Live'), me || '/ph1.jpg', '');
  perform t.ok(can_submit('event_photos', (select id from events where title = 'Home Live')) = 'You already uploaded a photo for that event.', 'can_submit: 1 photo per event');
  perform submit_proof('event_photos', (select id from events where title = 'Panel Live'), me || '/ph2.jpg', '');
  perform submit_proof('event_photos', (select id from events where title = 'Cross Live'), me || '/ph3.jpg', '');
  perform t.ok(can_submit('event_photos', (select id from events where title = 'Social Live 2')) is null, 'can_submit: 4th photo OK');
end $$;
:as_super
update app_config set photos_per_cycle = 3;
:as_alice
do $$ begin
  perform t.ok(can_submit('event_photos', (select id from events where title = 'Social Live 2')) = 'Photo points are limited to 3 per cycle.', 'can_submit: photos per cycle cap (from app_config)');
end $$;
:as_super
update app_config set photos_per_cycle = 4;
:as_bob
do $$ begin
  perform submit_proof('survey', null, auth.uid()::text || '/s.jpg', 'bob survey');
  perform t.eq((select count(*) from submissions), 1::bigint, 'RLS: bob sees only his own submission');
end $$;

-- =============================================================================
-- 7. REVIEW + POINTS (admin)
-- =============================================================================
:as_alice
do $$ begin
  perform t.throws(format('select review_submission(%L, ''approved'', null)', (select id from submissions where activity_id = 'survey' and user_id = auth.uid())), 'forbidden', 'participant cannot review');
  perform t.throws(format('select adjust_points(%L, 10, ''because'')', auth.uid()), 'forbidden', 'participant cannot adjust_points');
  perform t.throws(format('select award_activity(%L, ''game_win'', null)', auth.uid()), 'forbidden', 'participant cannot award_activity');
  perform t.throws('select admin_overview()', 'forbidden', 'participant cannot admin_overview');
  perform t.throws('select search_users(''a'')', 'forbidden', 'participant cannot search_users');
end $$;
:as_admin
do $$
declare v_sub uuid := (select id from submissions where activity_id = 'survey' and user_id = t.u('alice'));
begin
  perform t.eq((select count(*) from submissions), 8::bigint, 'admin sees all submissions');
  perform t.throws(format('select review_submission(%L, ''approved'', null)', gen_random_uuid()), 'not_found', 'review unknown submission');
  perform t.throws(format('select review_submission(%L, ''maybe'', null)', v_sub), 'decision', 'review bad decision');
  perform review_submission(v_sub, 'approved', null);
  perform t.eq((select status from submissions where id = v_sub), 'approved', 'submission approved');
  perform t.eq((select points from profiles where id = t.u('alice')), 205, 'approve adds tier-3 points (5)');
  perform t.ok(exists (select 1 from ledger where source = 'submission' and ref_id = v_sub::text and created_by = t.u('admin')), 'approval ledger row');
  perform t.throws(format('select review_submission(%L, ''approved'', null)', v_sub), 'already_reviewed', 'cannot review twice');
  v_sub := (select id from submissions where activity_id = 'annual_fund' and user_id = t.u('alice'));
  perform t.throws(format('select review_submission(%L, ''rejected'', ''  '')', v_sub), 'reason', 'reject needs a reason');
  perform review_submission(v_sub, 'reject', 'Receipt not readable');
  perform t.eq((select status || '|' || review_reason from submissions where id = v_sub), 'rejected|Receipt not readable', 'submission rejected with reason');
  perform t.eq((select points from profiles where id = t.u('alice')), 205, 'reject adds no points');

  perform t.throws(format('select adjust_points(%L, 0, ''because'')', t.u('alice')), 'amount', 'adjust 0');
  perform t.throws(format('select adjust_points(%L, 36, ''because'')', t.u('alice')), 'amount', 'manual add capped at tier 1 (35)');
  perform t.throws(format('select adjust_points(%L, -351, ''because'')', t.u('alice')), 'amount', 'manual removal capped at the goal (350)');
  perform t.throws(format('select adjust_points(%L, 10, ''ab'')', t.u('alice')), 'reason', 'adjust reason too short');
  perform t.throws(format('select adjust_points(%L, 10, ''because'')', gen_random_uuid()), 'not_found', 'adjust unknown user');
  perform adjust_points(t.u('alice'), -5, 'Duplicate survey');
  perform t.eq((select points from profiles where id = t.u('alice')), 200, 'admin adjust -5');
  perform award_activity(t.u('alice'), 'game_win', 'Cornhole');
  perform t.eq((select points from profiles where id = t.u('alice')), 220, 'award_activity game_win +20');
  perform t.ok(exists (select 1 from ledger where user_id = t.u('alice') and reason = 'Win a Game or Competition: Cornhole'), 'award reason "<title>: <note>"');
  perform t.throws(format('select award_activity(%L, ''nope'', null)', t.u('alice')), 'activity', 'award unknown activity');
  perform t.eq((select count(*) from search_users('ALI')), 1::bigint, 'search_users case-insensitive');
  perform t.eq((select points from search_users('alice')), 220, 'search_users returns points');
  perform t.throws(format('select delete_event(%L)', (select id from events where title = 'Home Live')), 'has_attendees', 'cannot delete event with attendees');
  perform delete_event((select id from events where title = 'Past Event'));
  perform t.ok(not exists (select 1 from events where title = 'Past Event'), 'delete_event');
end $$;
:as_alice
do $$ begin
  perform t.ok(exists (select 1 from notifications where title = '+5 pts — Complete a Feedback Survey'), 'approval notification');
  perform t.ok(exists (select 1 from notifications where title = 'Not approved — Give to the Annual Fund' and body = 'Receipt not readable'), 'rejection notification with reason');
  perform t.ok(exists (select 1 from notifications where title = '-5 pts from Helper' and body = 'Duplicate survey'), 'adjust notification');
  perform t.ok(can_submit('annual_fund') is null, 'rejected once-per-cycle submission can be resubmitted');
end $$;

-- =============================================================================
-- 8. RLS / direct writes
-- =============================================================================
:as_alice
do $$ begin
  perform t.eq((select count(*) from ledger where user_id <> auth.uid()), 0::bigint, 'RLS: no other users'' ledger');
  perform t.eq((select count(*) from submissions where user_id <> auth.uid()), 0::bigint, 'RLS: no other users'' submissions');
  perform t.eq((select count(*) from profiles), 1::bigint, 'RLS: only own profile');
  perform t.eq((select count(*) from notifications where user_id <> auth.uid()), 0::bigint, 'RLS: only own notifications');
  perform t.eq((select count(*) from prize_suggestions), 0::bigint, 'RLS: participant cannot read suggestions');
  perform t.eq((select count(*) from report_settings), 0::bigint, 'RLS: participant cannot read report_settings');
  perform t.denied(format('insert into ledger (cycle_id, user_id, amount, source) values (active_cycle_id(), %L, 999, ''manual'')', auth.uid()), 'participant cannot insert into ledger');
  perform t.denied('update profiles set role = ''chair'' where id = auth.uid()', 'participant cannot update own role');
  perform t.denied('update profiles set points = 9999 where id = auth.uid()', 'participant cannot update own points');
  perform t.denied('insert into prize_claims (cycle_id, spot, user_id, display_name, campus) values (active_cycle_id(), 1, auth.uid(), ''x'', ''duke'')', 'participant cannot insert prize_claims');
  perform t.denied('update submissions set status = ''approved''', 'participant cannot update submissions');
  perform t.denied('delete from notifications', 'participant cannot delete notifications');
  perform t.denied(format('select refresh_prize_race(%L)', active_cycle_id()), 'participant cannot call refresh_prize_race');
  -- storage
  insert into storage.objects (bucket_id, name, owner) values ('proofs', auth.uid()::text || '/a.jpg', auth.uid());
  perform t.pass('storage: upload under own uid folder');
  perform t.denied(format('insert into storage.objects (bucket_id, name) values (''proofs'', %L)', t.u('bob')::text || '/evil.jpg'), 'storage: cannot upload into another user''s folder');
  perform t.eq((select count(*) from storage.objects), 1::bigint, 'storage: reads own files');
end $$;
:as_bob
do $$ begin
  perform t.eq((select count(*) from storage.objects), 0::bigint, 'storage: cannot read others'' files');
end $$;
:as_admin
do $$ begin
  perform t.eq((select count(*) from storage.objects), 1::bigint, 'storage: admin reads all files');
  perform t.ok((select count(*) from ledger) > (select count(*) from ledger where user_id = auth.uid()), 'admin reads all ledger rows');
  perform t.ok((select count(*) from profiles) > 10, 'admin reads all profiles');
  perform t.denied(format('insert into ledger (cycle_id, user_id, amount, source) values (active_cycle_id(), %L, 1, ''manual'')', auth.uid()), 'admin cannot insert into ledger directly');
  perform t.eq((select count(*) from report_settings), 0::bigint, 'admin cannot read report_settings');
end $$;
:as_chair1
do $$ begin
  perform t.eq((select count(*) from report_settings), 1::bigint, 'chair reads report_settings');
end $$;
:as_super
do $$ begin
  perform t.throws('update ledger set amount = 1', 'forbidden', 'ledger is append-only even for the owner');
end $$;

-- =============================================================================
-- 9. PRIZE RACE  (goal 300, 2 spots for the test)
-- =============================================================================
:as_super
-- Big one-step boosts need a higher manual cap just for this section (cap = tier1_points).
update app_config set prize_goal = 300, prize_count = 2, tier1_points = 500;
:as_admin
select adjust_points(t.u('carol'), 300, 'race test') \g /dev/null
select adjust_points(t.u('dave'),  300, 'race test') \g /dev/null
select adjust_points(t.u('erin'),  300, 'race test') \g /dev/null
select adjust_points(t.u('frank'), 300, 'race test') \g /dev/null
select adjust_points(t.u('erin'),  -50, 'race test') \g /dev/null
select adjust_points(t.u('erin'),   50, 'race test: erin re-crosses AFTER frank') \g /dev/null
select adjust_points(t.u('admin'), 400, 'admins are not in the race') \g /dev/null
do $$ declare ps json := prize_status();
begin
  perform t.eq((ps->>'remaining')::int, 0, 'race: both spots taken');
  perform t.eq((ps->'claims'->0->>'userId')::uuid, t.u('carol'), 'race: spot 1 = first to cross (carol)');
  perform t.eq((ps->'claims'->1->>'userId')::uuid, t.u('dave'), 'race: spot 2 = second (dave)');
  perform t.eq((ps->'claims'->0->>'displayName'), 'Carol', 'race: prize_status camelCase displayName');
  perform t.ok((ps->'claims'->0) ->> 'contact' is null, 'race: prize_status has no contact info');
  perform t.ok(not exists (select 1 from prize_claims where user_id = t.u('admin')), 'race: admin never wins a spot');
  perform t.eq((admin_overview()->'prize'->>'remaining')::int, 0, 'admin_overview.prize');
  perform t.ok((select count(*) from json_array_elements(admin_overview()->'nearGoal') x
                 where (x->>'userId')::uuid in (t.u('erin'), t.u('frank'))) = 2, 'admin_overview nearGoal lists unclaimed erin + frank');
  perform t.ok((select count(*) from json_array_elements(admin_overview()->'nearGoal') x
                 where (x->>'userId')::uuid = t.u('carol')) = 0, 'nearGoal excludes claimed carol');

  -- carol drops below → revoked, spot 1 goes to frank (crossed before erin's re-cross)
  perform adjust_points(t.u('carol'), -1, 'correction');
  ps := prize_status();
  perform t.eq((ps->'claims'->0->>'userId')::uuid, t.u('frank'), 'race: revoked spot 1 refilled by next eligible (frank, by most recent crossing)');
  perform t.eq((ps->'claims'->0->>'spot')::int, 1, 'race: refill uses the freed spot number');
  perform t.ok(not exists (select 1 from json_array_elements(ps->'claims') x where (x->>'userId')::uuid = t.u('carol')), 'race: carol no longer in prize_status');
  perform t.eq((select count(*) from prize_claims), 0::bigint, 'RLS: admin (non-chair) cannot read prize_claims');

  perform adjust_points(t.u('dave'), -100, 'correction');
  ps := prize_status();
  perform t.eq((ps->'claims'->1->>'userId')::uuid, t.u('erin'), 'race: spot 2 refilled by erin');

  perform adjust_points(t.u('carol'), 1, 'back to 300');
  perform t.eq((prize_status()->>'remaining')::int, 0, 'race: carol back at goal but no spot left');
end $$;
:as_super
do $$ begin
  perform t.eq((select status from prize_claims where user_id = t.u('carol')), 'revoked', 'race: carol revoked, no active claim after re-crossing');
  perform t.eq((select revoke_reason from prize_claims where user_id = t.u('carol')), 'Points fell below the goal after a correction', 'race: revoke reason');
  perform t.eq((select status from prize_claims where user_id = t.u('dave')), 'revoked', 'race: dave revoked');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('carol') and kind = 'prize_update' and title = 'Your prize spot was released'), 'race: revoked user notified');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('frank') and kind = 'prize_qualified' and title = 'You won spot #1!'), 'race: refill winner notified');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('carol') and title = 'You won spot #1!'), 'race: original winner notified');
end $$;
:as_carol
do $$ begin
  perform t.eq((select count(*) from prize_claims), 1::bigint, 'RLS: carol sees only her own (revoked) claim');
  perform t.throws('select submit_claim_info(''Carol C'', ''carol@example.edu'', ''919-555-0100'', ''1 Main St, Durham NC 27701'', ''Amazon'', null)', 'no_claim', 'submit_claim_info without active claim');
  perform t.throws('select list_claims()', 'forbidden', 'participant cannot list_claims');
end $$;
:as_erin
do $$ declare c json;
begin
  perform t.throws('select submit_claim_info(''E'', ''erin@example.edu'', ''919-555-0100'', ''1 Main St, Durham NC 27701'', ''Amazon'', null)', 'fullName', 'claim info: full name');
  perform t.throws('select submit_claim_info(''Erin E'', ''nope'', ''919-555-0100'', ''1 Main St, Durham NC 27701'', ''Amazon'', null)', 'email', 'claim info: email');
  perform t.throws('select submit_claim_info(''Erin E'', ''erin@example.edu'', ''555-01'', ''1 Main St, Durham NC 27701'', ''Amazon'', null)', 'phone', 'claim info: phone needs 7 digits');
  perform t.throws('select submit_claim_info(''Erin E'', ''erin@example.edu'', ''(919) 555-0100'', ''Durham'', ''Amazon'', null)', 'address', 'claim info: address needs 10 chars');
  perform t.throws(format('select submit_claim_info(''Erin E'', ''erin@example.edu'', ''(919) 555-0100'', ''12 Oak Ave, Raleigh NC'', null, %L)', repeat('x', 281)), 'notes', 'claim info: notes <= 280');
  c := submit_claim_info('Erin E', 'erin@example.edu', '(919) 555-0100', '12 Oak Ave, Raleigh NC 27601', 'Amazon', 'thanks!');
  perform t.eq(c->'contact'->>'phone', '(919) 555-0100', 'claim contact phone');
  perform t.eq(c->'contact'->>'address', '12 Oak Ave, Raleigh NC 27601', 'claim contact address');
  perform t.eq(c->'contact'->>'preference', 'Amazon', 'claim contact preference');
  perform t.eq(c->>'status', 'info_submitted', 'claim info submitted');
  perform t.ok(c->>'reference' ~ ('^YQ-' || extract(year from now() at time zone 'America/New_York')::int || '-02[A-Z0-9]{4}$'), 'claim reference format YQ-<year>-<spot><4>');
  perform t.eq(c->'contact'->>'fullName', 'Erin E', 'claim contact json');
end $$;
:as_chair1
do $$ begin
  perform t.eq((select count(*) from list_claims()), 4::bigint, 'list_claims shows all statuses');
  perform t.eq((select array_agg(status) from list_claims()), array['qualified','info_submitted','revoked','revoked'], 'list_claims: active by spot, revoked last');
  perform mark_fulfilled(1);
  perform t.throws('select mark_fulfilled(5)', 'not_found', 'mark_fulfilled unknown spot');
  perform t.eq((select status from prize_claims where spot = 1 and status <> 'revoked'), 'fulfilled', 'mark_fulfilled');
end $$;
:as_admin
do $$ begin
  perform adjust_points(t.u('frank'), -100, 'post-fulfil correction');
end $$;
:as_super
do $$ begin
  perform t.eq((select status from prize_claims where user_id = t.u('frank') and status <> 'revoked'), 'fulfilled', 'race: fulfilled claims are never revoked');
end $$;

:as_super
update app_config set tier1_points = 35;

-- =============================================================================
-- 10. LEADERBOARD / RANKS
-- =============================================================================
-- points now: carol 300, erin 300, alice 220, dave 200, frank 200, bob 75, ref2..4 55 (joined-with-code bonus)
:as_carol
do $$ begin
  perform t.ok((select rank = 1 from leaderboard(10) where user_id = t.u('carol')), 'leaderboard: carol rank 1');
  perform t.ok((select rank = 1 from leaderboard(10) where user_id = t.u('erin')), 'leaderboard: tie shares rank 1 (erin)');
  perform t.ok((select rank = 3 from leaderboard(10) where user_id = t.u('alice')), 'leaderboard: rank skips after tie (alice 3)');
  perform t.ok((select rank = 4 from leaderboard(10) where user_id = t.u('dave')) and (select rank = 4 from leaderboard(10) where user_id = t.u('frank')), 'leaderboard: dave/frank tie at 4');
  perform t.eq((select array_agg(display_name) from leaderboard(2)), array['Carol','Erin'], 'leaderboard: ties ordered by display_name; limit');
  perform t.ok(not exists (select 1 from leaderboard(100) where user_id in (t.u('admin'), t.u('chair1'))), 'leaderboard: staff excluded');
  perform t.ok((select bool_and(campus = 'unc') from leaderboard(100, 'unc')), 'leaderboard campus filter');
  perform t.ok((select rank = 1 from leaderboard(10, 'unc') where user_id = t.u('dave')), 'campus leaderboard ranks within campus');
  perform t.eq((select rank from my_rank()), 1, 'my_rank');
  perform t.eq((dashboard_stats()->>'rankOverall')::int, 1, 'dashboard rankOverall');
  perform t.eq((dashboard_stats()->>'rankCampus')::int, 1, 'dashboard rankCampus');
  perform t.eq((dashboard_stats()->>'participants')::int, 11, 'dashboard participants count');
  perform t.ok((dashboard_stats()->>'unreadCount')::int > 0, 'dashboard unreadCount');
  perform mark_notifications_read();
  perform t.eq((dashboard_stats()->>'unreadCount')::int, 0, 'mark_notifications_read(all)');
  perform t.eq((select count(*) from campus_cup()), 3::bigint, 'campus_cup has 3 campuses');
  perform t.ok((select per_capita from campus_cup() limit 1) >= (select max(per_capita) from campus_cup()), 'campus_cup ordered per-capita desc');
end $$;
:as_admin
do $$ begin
  perform t.eq((select count(*) from my_rank()), 0::bigint, 'my_rank empty for non-participants');
  perform t.eq((dashboard_stats()->>'rankOverall')::int, 0, 'dashboard rank 0 for staff');
end $$;
:as_erin
do $$ declare p profiles;
begin
  p := update_profile('Erin the Great', 'mage', false);
  perform t.eq(p.display_name, 'Erin the Great', 'update_profile name');
  perform t.eq(p.email_opt_in, false, 'update_profile opt-in');
  perform t.eq((select display_name from prize_claims where status <> 'revoked'), 'Erin the Great', 'update_profile renames own claim');
  p := update_profile(null, null, null);
  perform t.eq(p.avatar, 'mage', 'update_profile nulls unchanged');
  perform t.throws('select update_profile(''E'', null, null)', 'displayName', 'update_profile bad name');
  perform t.throws('select suggest_prize(''hi'')', 'idea', 'suggest_prize too short');
  perform suggest_prize('Chick-fil-A gift cards!');
  perform t.pass('suggest_prize');
end $$;

-- =============================================================================
-- 11. TRANSFER CHAIR
-- =============================================================================
:as_admin
do $$ begin
  perform t.throws(format('select transfer_chair(%L)', t.u('admin')), 'forbidden', 'admin cannot transfer_chair');
end $$;
:as_chair1
do $$ begin
  perform t.throws(format('select transfer_chair(%L)', t.u('chair1')), 'forbidden', 'transfer_chair to self');
  perform t.throws(format('select transfer_chair(%L)', t.u('chair2')), 'forbidden', 'transfer_chair to other chair');
  perform t.throws(format('select transfer_chair(%L)', t.u('unver')), 'not_verified', 'transfer_chair needs confirmed email');
  perform transfer_chair(t.u('admin'));
end $$;
:as_super
do $$ begin
  perform t.eq((select role from profiles where id = t.u('admin')), 'chair', 'transfer_chair: target is chair');
  perform t.eq((select role from profiles where id = t.u('chair1')), 'admin', 'transfer_chair: caller is admin');
  perform t.eq((select count(*) from profiles where role = 'chair'), 2::bigint, 'still exactly 2 chairs');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('admin') and title like '%YACquest Chair%'), 'transfer_chair notifies target');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('chair1') and title like '%YACquest Chair seat%'), 'transfer_chair notifies caller');
end $$;
:as_chair1
do $$ begin
  perform t.throws('select list_team()', 'forbidden', 'former chair lost chair powers');
end $$;
:as_super
-- a bootstrap email signing up again can't go past max_chairs (set to 2 here; the real value is 6)
update app_config set max_chairs = 2 where id = 1;
delete from auth.users where id = t.u('chair2');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values (t.u('chair2'), 'jacob.rodriguez.yac@ncssm.edu', now(), '{"handle":"jacob","display_name":"Jacob","campus":"duke"}');
do $$ begin
  perform t.eq((select role from profiles where id = t.u('chair2')), 'chair', 'bootstrap re-signup when a seat is free → chair');
end $$;
delete from auth.users where id = t.u('chair2');
update profiles set role = 'chair' where id = t.u('chair1');   -- seats now: admin + chair1
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values (t.u('chair2'), 'jacob.rodriguez.yac@ncssm.edu', now(), '{"handle":"jacob","display_name":"Jacob","campus":"duke"}');
do $$ begin
  perform t.eq((select role from profiles where id = t.u('chair2')), 'participant', 'bootstrap email does not go past max_chairs (2)');
  perform t.eq((select count(*) from profiles where role = 'chair'), 2::bigint, 'chairs capped at max_chairs');
end $$;
update app_config set max_chairs = 6 where id = 1;

-- =============================================================================
-- 12. RESET CYCLE + ARCHIVES
-- =============================================================================
:as_admin
do $$ begin
  perform t.throws('select reset_cycle(''reset'', ''2027–28'', now() + interval ''300 days'')', 'confirm', 'reset_cycle needs RESET');
  perform t.throws('select reset_cycle(''RESET'', ''2027–28'', now() - interval ''1 day'')', 'endsAt', 'reset_cycle end in future');
  perform t.eq((select count(*) from archives()), 0::bigint, 'archives empty before reset');
end $$;
:as_super
do $$ begin perform set_config('t.old_cycle', active_cycle_id()::text, false); perform set_config('t.ledger_rows', (select count(*) from ledger)::text, false); end $$;
:as_alice
do $$ begin
  perform t.throws('select reset_cycle(''RESET'', ''2027–28'', now() + interval ''300 days'')', 'forbidden', 'participant cannot reset_cycle');
end $$;
:as_admin
do $$ begin
  perform reset_cycle('RESET', '2027–28', now() + interval '300 days');
  perform t.ok(active_cycle_id() <> current_setting('t.old_cycle')::uuid, 'reset: new active cycle');
  perform t.eq((select count(*) from cycles where is_active), 1::bigint, 'reset: exactly one active cycle');
  perform t.ok((select archived_at is not null and not is_active from cycles where id = current_setting('t.old_cycle')::uuid), 'reset: old cycle archived');
  perform t.eq((select coalesce(max(points), 0) from profiles), 0, 'reset: everyone at 0');
  perform t.eq((select count(*) from ledger), current_setting('t.ledger_rows')::bigint, 'reset: ledger rows kept');
  perform t.eq((prize_status()->>'remaining')::int, 2, 'reset: all prize spots open again');
  perform t.eq((select count(*) from archives()), 1::bigint, 'archives lists old cycle');
  perform t.eq((select json_array_length(winners) from archives()), 2, 'archives winners (non-revoked claims)');
  perform t.eq((select ledger_rows from archives()), current_setting('t.ledger_rows')::bigint, 'archives ledger_rows');
  perform adjust_points(t.u('alice'), 10, 'new cycle points');
  perform t.eq((select points from profiles where id = t.u('alice')), 10, 'new cycle: points count only the new cycle');
  perform t.eq((select count(*) from leaderboard(100) where points > 0), 1::bigint, 'new cycle leaderboard');
end $$;
:as_alice
do $$ begin
  perform t.ok(exists (select 1 from notifications where title = 'A new cycle has started!'), 'reset notifies participants');
  perform t.ok(can_submit('annual_fund') is null and can_submit('follow_ig') is not null, 'once-per-cycle resets with the cycle (follow_ig still weekly-capped)');
end $$;

-- =============================================================================
-- 13. 0004 — ADMIN ACTION LOG (from everything the sections above did)
-- =============================================================================
-- Display names: chair1 = Iesha, admin = Helper (chair since section 11).
:as_super
do $$
declare a admin_actions;
begin
  perform t.ok(exists (select 1 from admin_actions where action = 'role_changed' and actor_id = t.u('chair1') and actor_name = 'Iesha'
                        and target_user_id = t.u('admin') and target_name = 'Helper' and details = '{"from":"participant","to":"admin"}'),
               'log: role_changed (chair1 made Helper admin)');
  perform t.ok(exists (select 1 from admin_actions where action = 'role_changed' and actor_id = t.u('chair1')
                        and target_user_id = t.u('admin') and details->>'to' = 'chair'), 'log: transfer_chair logs target → chair');
  perform t.ok(exists (select 1 from admin_actions where action = 'role_changed' and actor_id = t.u('chair1')
                        and target_user_id = t.u('chair1') and details->>'to' = 'admin'), 'log: transfer_chair logs caller → admin');
  perform t.ok(exists (select 1 from admin_actions where action = 'event_created' and actor_name = 'Helper' and details->>'title' = 'Home Live'
                        and details->>'kind' = 'active' and details->>'campus' = 'duke'), 'log: event_created with title/kind/campus');
  perform t.eq((select count(*) from admin_actions where action = 'event_created'), 7::bigint, 'log: 7 events created (incl. the deleted Zoom test)');
  perform t.eq((select count(*) from admin_actions where action = 'event_updated'), 1::bigint, 'log: one event_updated (check-in attendee bumps are not logged)');
  perform t.ok(exists (select 1 from admin_actions where action = 'event_updated' and actor_id = t.u('admin') and details->>'title' = 'Future Event' and details->>'kind' = 'high_impact'), 'log: event_updated details');
  perform t.ok(exists (select 1 from admin_actions where action = 'event_deleted' and actor_id = t.u('admin') and details->>'title' = 'Past Event'), 'log: event_deleted');
  perform t.ok(exists (select 1 from admin_actions where action = 'submission_approved' and actor_id = t.u('admin')
                        and target_user_id = t.u('alice') and target_name = 'Alice A.' and details->>'activityId' = 'survey'), 'log: submission_approved');
  perform t.ok(exists (select 1 from admin_actions where action = 'submission_rejected' and actor_id = t.u('admin')
                        and target_user_id = t.u('alice') and details->>'reason' = 'Receipt not readable' and details->>'activityId' = 'annual_fund'), 'log: submission_rejected with reason');
  perform t.ok(not exists (select 1 from admin_actions where action like 'points_%' and target_user_id = t.u('alice') and (details->>'amount')::int = 5), 'log: approval is not double-logged as points_added');
  perform t.eq((select count(*) from admin_actions where action in ('points_added','points_removed')),
               (select count(*) from ledger where source = 'manual' and created_by is not null), 'log: one entry per manual ledger row');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_removed' and actor_name = 'Helper' and target_user_id = t.u('alice')
                        and (details->>'amount')::int = -5 and details->>'reason' = 'Duplicate survey'), 'log: points_removed');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_added' and target_user_id = t.u('alice')
                        and details->>'activityId' = 'game_win' and (details->>'amount')::int = 20), 'log: award_activity → points_added with activityId');
  perform t.ok(not exists (select 1 from admin_actions where action like 'points_%' and details->>'reason' like 'Checked in%'), 'log: check-ins / referrals not logged');
  perform t.ok(exists (select 1 from admin_actions where action = 'prize_fulfilled' and actor_id = t.u('chair1') and target_user_id = t.u('frank')
                        and (details->>'spot')::int = 1), 'log: prize_fulfilled');
  perform t.ok(exists (select 1 from admin_actions where action = 'prize_revoked' and target_user_id = t.u('carol')
                        and details->>'reason' = 'Points fell below the goal after a correction'), 'log: prize_revoked with reason');
  perform t.ok(exists (select 1 from admin_actions where action = 'cycle_reset' and actor_id = t.u('admin') and details->>'name' = '2027–28'), 'log: cycle_reset');
  perform t.throws('update admin_actions set action = ''x''', 'forbidden', 'admin_actions is append-only even for the owner');
  perform t.throws('delete from admin_actions', 'forbidden', 'admin_actions cannot be deleted');
end $$;

-- =============================================================================
-- 14. 0004 — PRIZE ALERTS from the race above (old cycle)
-- =============================================================================
:as_super
do $$
declare c prize_claims;
begin
  perform t.eq((select count(*) from email_outbox where kind = 'prize_qualified'),
               (select count(*) from prize_claims), 'alerts: one prize_qualified email per claim ever created');
  select * into c from prize_claims where user_id = t.u('carol');
  perform t.ok(exists (select 1 from email_outbox where dedupe_key = 'prize_qualified:' || c.id
                        and subject = 'YACquest: Carol won prize spot #1' and body_text like '%waiting%'), 'alerts: prize_qualified subject + dedupe key');
  perform t.ok((select to_emails from email_outbox where dedupe_key = 'prize_qualified:' || c.id)
               @> array['iesha.landis.yac@ncssm.edu','jacob.rodriguez.yac@ncssm.edu'], 'alerts: sent to the (lower-cased) chairs');
  select * into c from prize_claims where user_id = t.u('erin') and status <> 'revoked';
  perform t.ok(exists (select 1 from email_outbox where kind = 'prize_info' and dedupe_key = 'prize_info:' || c.id || ':' || md5(c.contact::text)
                        and subject = 'YACquest winner info received: Erin (spot #2)'
                        and body_text like 'Erin (%) sent their delivery details for prize spot #2. Open YACquest → Admin → Prizes to see them and send the $% gift card by %. For privacy, delivery details are only shown in the app.%'
                        and body_text like '%' || c.reference || '%' and body_html like '%' || c.reference || '%'
                        and body_html like '%/#/admin/prizes%' and body_text like '%A YACquest chair can see them in Admin → Prizes%'),
               'alerts: prize_info (0039): who, spot, where to look, deadline, reference');
  perform t.ok(not exists (select 1 from email_outbox where kind = 'prize_info' and dedupe_key = 'prize_info:' || c.id || ':' || md5(c.contact::text)
                            and (subject || body_text || body_html) ~* '555-0100|12 Oak Ave|Raleigh|@example|preference|Phone|Mailing address'),
               'alerts: prize_info (0039): no phone, address, email, gift card preference or notes');
end $$;

-- =============================================================================
-- 15. 0004 — REPORT SETTINGS + RECIPIENTS
-- =============================================================================
:as_chair1
do $$ begin
  perform set_role(t.u('bob'), 'admin');   -- bob = a plain admin from here on
end $$;
:as_bob
do $$ begin
  perform t.throws('select get_report_settings()', 'forbidden', 'admin cannot get_report_settings');
  perform t.throws('select update_report_settings(''{"weeklyHour":8}'')', 'forbidden', 'admin cannot update_report_settings');
  perform t.throws('select send_weekly_report_now()', 'forbidden', 'admin cannot send_weekly_report_now');
  perform t.throws('select send_test_email()', 'forbidden', 'admin cannot send_test_email');
  perform t.throws('select email_log()', 'forbidden', 'admin cannot email_log');
  perform t.throws(format('select retry_email(%L)', gen_random_uuid()), 'forbidden', 'admin cannot retry_email');
  perform t.throws('select admin_action_log()', 'forbidden', 'admin cannot admin_action_log');
  perform t.eq((select count(*) from email_outbox), 0::bigint, 'RLS: admin cannot read email_outbox');
  perform t.eq((select count(*) from admin_actions), 0::bigint, 'RLS: admin cannot read admin_actions');
  perform t.eq((select count(*) from report_settings), 0::bigint, 'RLS: admin cannot read report_settings');
  perform t.denied('insert into admin_actions (action) values (''fake'')', 'admin cannot insert admin_actions');
  perform t.denied('select claim_email_batch(10)', 'authenticated cannot call claim_email_batch');
  perform t.denied(format('select mark_email_result(%L, true, null)', gen_random_uuid()), 'authenticated cannot call mark_email_result');
  perform t.denied('select enqueue_weekly_report_if_due()', 'authenticated cannot call enqueue_weekly_report_if_due');
  perform t.denied('select report_recipients()', 'authenticated cannot call internal report_recipients');
  perform t.denied('select build_weekly_report()', 'authenticated cannot call internal build_weekly_report');
end $$;
:as_alice
do $$ begin
  perform t.eq((select count(*) from email_outbox), 0::bigint, 'RLS: participant cannot read email_outbox');
  perform t.eq((select count(*) from admin_actions), 0::bigint, 'RLS: participant cannot read admin_actions');
  perform t.throws('select weekly_report_preview()', 'forbidden', 'participant cannot weekly_report_preview');
  perform t.denied('insert into email_outbox (kind, to_emails, dedupe_key) values (''test'', ''{a@b.co}'', ''x'')', 'participant cannot insert email_outbox');
  perform t.denied('update report_settings set weekly_hour = 3', 'participant cannot update report_settings');
end $$;
:as_anon
do $$ begin
  perform t.denied('select get_report_settings()', 'anon cannot call get_report_settings');
  perform t.denied('select submit_claim_info(''a'',''b'',''c'',''d'',null,null)', 'anon cannot call submit_claim_info');
end $$;
:as_chair1
do $$
declare s json;
begin
  perform t.ok((select count(*) from email_outbox) > 0, 'chair reads email_outbox');
  perform t.ok((select count(*) from admin_actions) > 0, 'chair reads admin_actions');
  s := get_report_settings();
  perform t.ok((s->>'weeklyEnabled')::boolean and (s->>'weeklyDay')::int = 1 and (s->>'weeklyHour')::int = 9
               and (s->>'nearGoalPoints')::int = 75 and json_array_length(s->'recipients') = 0
               and (s->>'includeChairs')::boolean and (s->>'includeAdmins')::boolean and (s->>'prizeAlertsEnabled')::boolean
               and s->>'updatedAt' is not null, 'get_report_settings defaults (camelCase)');
  perform t.throws('select update_report_settings(''{"weeklyDay":7}'')', 'weeklyDay', 'settings: day 0–6');
  perform t.throws('select update_report_settings(''{"weeklyDay":"1"}'')', 'weeklyDay', 'settings: day must be a number');
  perform t.throws('select update_report_settings(''{"weeklyHour":24}'')', 'weeklyHour', 'settings: hour 0–23');
  perform t.throws('select update_report_settings(''{"weeklyHour":-1}'')', 'weeklyHour', 'settings: hour not negative');
  perform t.throws('select update_report_settings(''{"nearGoalPoints":1001}'')', 'nearGoalPoints', 'settings: near goal 0–1000');
  perform t.throws('select update_report_settings(''{"recipients":["ok@example.org","not-an-email"]}'')', 'recipients', 'settings: invalid recipient email');
  perform t.throws('select update_report_settings(''{"recipients":"a@b.co"}'')', 'recipients', 'settings: recipients must be a list');
  perform t.throws(format('select update_report_settings(%L)', jsonb_build_object('recipients', (select jsonb_agg('p' || g || '@example.org') from generate_series(1, 21) g))), 'recipients', 'settings: at most 20 recipients');
  perform t.throws('select update_report_settings(''{"weeklyEnabled":"yes"}'')', 'weeklyEnabled', 'settings: booleans must be booleans');
  perform t.eq((get_report_settings()->>'weeklyHour')::int, 9, 'settings: failed updates change nothing');

  s := update_report_settings('{"recipients":[" Extra@Example.org ","extra@example.org","helper@example.edu",""],"nearGoalPoints":200}');
  perform t.eq((select array_agg(x order by x) from json_array_elements_text(s->'recipients') x), array['extra@example.org','helper@example.edu'], 'settings: recipients trimmed, lower-cased, deduped');
  perform t.eq((s->>'nearGoalPoints')::int, 200, 'settings: partial update applied');
  perform t.eq((s->>'weeklyHour')::int, 9, 'settings: omitted keys unchanged');
end $$;
:as_super
do $$
declare a admin_actions;
begin
  select * into a from admin_actions where action = 'report_settings_changed' order by id desc limit 1;
  perform t.ok(a.actor_id = t.u('chair1') and a.actor_name = 'Iesha', 'log: report_settings_changed actor');
  perform t.ok((a.details->>'nearGoalPoints')::int = 200 and a.details ? 'recipients' and not a.details ? 'weeklyHour', 'log: report_settings_changed details = changed keys only');
  perform t.eq((select updated_by from report_settings), t.u('chair1'), 'settings: updated_by');

  perform t.eq(report_recipients(), array['bob@example.edu','extra@example.org','helper@example.edu','iesha.landis.yac@ncssm.edu'],
               'recipients: chairs + admins + extras, lower-case, deduped');
  update profiles set role = 'admin' where id = t.u('unver');   -- unconfirmed admin (only possible via SQL)
  perform t.ok(not ('unver@example.edu' = any (report_recipients())), 'recipients: unconfirmed email excluded');
  update profiles set role = 'participant' where id = t.u('unver');
  perform t.ok(not ('chair2' = any (report_recipients())) and not ('jacob.rodriguez.yac@ncssm.edu' = any (report_recipients())), 'recipients: participants excluded');
  update report_settings set include_admins = false;
  perform t.eq(report_recipients(), array['extra@example.org','helper@example.edu','iesha.landis.yac@ncssm.edu'], 'recipients: include_admins=false drops admins');
  update report_settings set include_chairs = false;
  perform t.eq(report_recipients(), array['extra@example.org','helper@example.edu'], 'recipients: include_chairs=false leaves only extras');
  update report_settings set include_chairs = true, include_admins = true;
end $$;

-- =============================================================================
-- 16. 0004 — WEEKLY REPORT
-- =============================================================================
:as_super
-- new cycle (goal 300 for the test). Big boosts need a higher manual cap.
update app_config set prize_goal = 300, prize_count = 4, tier1_points = 500;
:as_bob
select adjust_points(t.u('dave'), 150, 'near goal test') \g /dev/null
:as_dave
select update_profile('Dave <b>&', null, null) \g /dev/null
:as_bob
do $$
declare p json := weekly_report_preview();
begin
  perform t.ok(p->>'subject' like 'YACquest weekly report%4 of 4 prize spots left', 'preview: subject has spots left');
  perform t.ok(p->>'text' like '%PRIZE SPOTS: 4 of 4 left%', 'preview: text spots left');
  perform t.ok(p->>'text' like '%CLOSE TO THE PRIZE (within 200 points of 300)%Dave <b>& (UNC) — 150 pts, 150 to go%TOP 5%', 'preview: close-to-prize list with points to go');
  perform t.ok(p->>'text' not like '%Alice A. (Duke) — 10 pts, 290 to go%', 'preview: people far from the goal are not "close"');
  perform t.ok(p->>'text' like '%TOP 5 OVERALL%1. Dave <b>& (UNC) — 150 pts%', 'preview: top 5');
  perform t.ok(p->>'text' like '%CAMPUS CUP%' and p->>'text' like '%THIS WEEK%' and p->>'text' like '%PENDING REVIEWS:%' and p->>'text' like '%DAYS LEFT IN CYCLE (2027–28): 30_%', 'preview: campus cup, this week, pending, days left');
  perform t.ok(p->>'html' like '<!doctype html>%#0b2a5b%#f2b33d%', 'preview: html uses navy/gold');
  perform t.ok(p->>'html' like '%Dave &lt;b&gt;&amp;%' and p->>'html' not like '%Dave <b>%', 'preview: names are HTML-escaped');
  perform t.ok(p->>'html' like '%4 of 4</div>%prize spots left%', 'preview: html spots left');
  perform t.eq((select array_agg(x order by x) from json_array_elements_text(p->'recipients') x),
               array['bob@example.edu','extra@example.org','helper@example.edu','iesha.landis.yac@ncssm.edu'], 'preview: recipients');
end $$;

-- enqueue_weekly_report_if_due: service_role / pg_cron only
:as_alice
reset role;   -- superuser connection, but with a logged-in user's JWT
do $$ begin
  perform t.throws('select enqueue_weekly_report_if_due()', 'forbidden', 'enqueue refused for a logged-in user even with EXECUTE');
  perform t.throws('select claim_email_batch(5)', 'forbidden', 'claim_email_batch refused for a logged-in user even with EXECUTE');
end $$;
:as_super
update report_settings set weekly_day = 0, weekly_hour = 23;   -- Sunday 11 pm NY: not due (except during that hour)
:as_service
do $$ begin
  if not (extract(dow from now() at time zone 'America/New_York') = 0 and extract(hour from now() at time zone 'America/New_York') = 23) then
    perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue: not due before the scheduled day/hour');
  end if;
end $$;
:as_super
update report_settings set weekly_day = 1, weekly_hour = 0, recipients = '{}', include_chairs = false, include_admins = false;
:as_service
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue: no recipients → nothing');
end $$;
:as_super
update report_settings set include_chairs = true, include_admins = true, weekly_enabled = false;
:as_service
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue: disabled → nothing');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from email_outbox where kind = 'weekly_report'), 0::bigint, 'enqueue: nothing queued so far');
end $$;
update report_settings set weekly_enabled = true;   -- Monday 00:00 → always due
:as_service
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), true, 'enqueue: due → queued (service_role)');
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue: same week → deduped');
end $$;
:as_cron
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue: callable by superuser (pg_cron), still deduped');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from email_outbox where kind = 'weekly_report'), 1::bigint, 'enqueue: exactly one weekly row');
  perform t.ok(exists (select 1 from email_outbox where kind = 'weekly_report'
                        and dedupe_key = 'weekly:' || to_char(now() at time zone 'America/New_York', 'IYYY-IW')
                        and to_emails = report_recipients()
                        and status = 'pending' and body_html like '<!doctype html>%' and body_text like '%CLOSE TO THE PRIZE%'),
               'enqueue: dedupe key weekly:<IYYY-IW>, html + text');
end $$;
:as_chair1
do $$ begin
  perform send_weekly_report_now();
  perform send_weekly_report_now();
  perform send_test_email();
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from email_outbox where kind = 'weekly_report' and dedupe_key like 'weekly-manual:%'), 2::bigint, 'send_weekly_report_now queues a new report each time');
  perform t.ok(exists (select 1 from email_outbox where kind = 'test' and to_emails = array['iesha.landis.yac@ncssm.edu'] and dedupe_key like 'test:%'), 'send_test_email goes to the caller only');
end $$;

-- =============================================================================
-- 17. 0004 — PRIZE ALERTS (new cycle) + WINNER FORM
-- =============================================================================
:as_bob
select adjust_points(t.u('carol'), 300, 'alert test') \g /dev/null
select adjust_points(t.u('alice'), 1, 'trigger another race refresh') \g /dev/null
:as_super
do $$
declare c prize_claims;
begin
  select * into c from prize_claims where user_id = t.u('carol') and cycle_id = active_cycle_id();
  perform t.eq(c.spot, 1, 'new cycle: carol wins spot 1');
  perform t.eq((select count(*) from email_outbox where dedupe_key = 'prize_qualified:' || c.id), 1::bigint, 'alert: prize_qualified queued once');
  perform t.eq((select count(*) from email_outbox where kind = 'prize_qualified' and subject = 'YACquest: Carol won prize spot #1'), 2::bigint, 'alert: (old + new cycle) carol alerts');
  perform t.eq((prize_status()->>'total')::int, 4, 'prize_status total = 4');
  perform t.eq((prize_status()->>'remaining')::int, 3, 'prize_status remaining = 3');
  update report_settings set prize_alerts_enabled = false;
end $$;
:as_bob
select adjust_points(t.u('dave'), 150, 'wins with alerts off') \g /dev/null
:as_super
do $$ begin
  perform t.ok(exists (select 1 from prize_claims where user_id = t.u('dave') and cycle_id = active_cycle_id() and status = 'qualified'), 'dave wins spot 2');
  perform t.ok(not exists (select 1 from email_outbox where dedupe_key = 'prize_qualified:' || (select id from prize_claims where user_id = t.u('dave') and cycle_id = active_cycle_id())), 'alert: none when prize alerts are off');
  update report_settings set prize_alerts_enabled = true;
end $$;
:as_carol
do $$ declare c json;
begin
  perform t.throws('select submit_claim_info(''C'', ''carol@example.edu'', ''919 555 0100'', ''1 Main St, Durham NC'')', 'fullName', 'winner form: name');
  perform t.throws('select submit_claim_info(''Carol C'', ''carol@'', ''919 555 0100'', ''1 Main St, Durham NC'')', 'email', 'winner form: email');
  perform t.throws('select submit_claim_info(''Carol C'', ''carol@example.edu'', ''phone'', ''1 Main St, Durham NC'')', 'phone', 'winner form: phone without digits');
  perform t.throws('select submit_claim_info(''Carol C'', ''carol@example.edu'', null, ''1 Main St, Durham NC'')', 'phone', 'winner form: phone required');
  perform t.throws('select submit_claim_info(''Carol C'', ''carol@example.edu'', ''919 555 0100'', ''  Durham  '')', 'address', 'winner form: short address');
  c := submit_claim_info('Carol C', 'carol@example.edu', '919 555 0100', '1 Main St, Durham NC 27701');   -- preference/notes default
  perform t.eq(c->>'status', 'info_submitted', 'winner form: 4-arg call works (defaults)');
  perform t.ok((c->'contact')::jsonb ?& array['fullName','email','phone','address','preference'] and not ((c->'contact')::jsonb ? 'notes'), 'winner form: contact keys');
  perform submit_claim_info('Carol C', 'carol@example.edu', '919 555 0100', '1 Main St, Durham NC 27701');   -- same info again
end $$;
:as_super
do $$ declare c prize_claims;
begin
  select * into c from prize_claims where user_id = t.u('carol') and cycle_id = active_cycle_id();
  perform t.eq((select count(*) from email_outbox where kind = 'prize_info' and dedupe_key like 'prize_info:' || c.id || ':%'), 1::bigint, 'alert: resubmitting the same info sends no second email');
  perform t.ok(exists (select 1 from email_outbox where kind = 'prize_info' and dedupe_key = 'prize_info:' || c.id || ':' || md5(c.contact::text)
                        and subject = 'YACquest winner info received: Carol (spot #1)'
                        and body_text like 'Carol (Duke) sent their delivery details for prize spot #1.%'
                        and body_text not like '%919 555 0100%' and body_text not like '%1 Main St%'
                        and body_html not like '%1 Main St%' and body_html not like '%carol@example.edu%'), 'alert: prize_info names the campus, not the phone or address');
end $$;
:as_carol
select submit_claim_info('Carol C', 'carol@example.edu', '919 555 0100', '2 Elm St, Durham NC 27701', 'Target', 'moved!') \g /dev/null
:as_super
do $$ begin
  perform t.eq((select count(*) from email_outbox e join prize_claims c on e.dedupe_key like 'prize_info:' || c.id || ':%'
                 where c.user_id = t.u('carol') and c.cycle_id = active_cycle_id()), 2::bigint, 'alert: changed info sends a new prize_info email');
end $$;

-- =============================================================================
-- 18. 0004 + 0032 — SENDING: per-recipient messages, claim_email_messages / mark_email_message / retry_email
--     (0032 replaced the BCC batch claim; claim_email_batch now only serves outbox rows without messages)
-- =============================================================================
:as_super
do $$ begin
  perform set_config('t.pending', (select count(*) from email_messages where status = 'queued')::text, false);
  perform t.ok(current_setting('t.pending')::int >= 3, '0032: queued emails are split into per-recipient messages');
  perform t.ok(not exists (select 1 from email_outbox o where not exists (select 1 from email_messages m where m.outbox_id = o.id)),
               '0032: every outbox row has its per-recipient messages');
  perform t.ok((select bool_and(m.email = any (o.to_emails) or m.email = 'deleted-account')
                  from email_messages m join email_outbox o on o.id = m.outbox_id)
               and (select count(*) from email_messages) = (select count(*) from email_outbox o, lateral (select distinct lower(trim(x)) from unnest(o.to_emails) x) d),
               '0032: one message per address, one address per message');
end $$;
:as_service
do $$
declare
  ids uuid[];
  v_fail uuid;
  v_ok uuid;
begin
  perform t.eq((select count(*) from claim_email_batch(50)), 0::bigint, '0032: legacy claim_email_batch returns nothing (an old BCC sender can''t double-send)');
  select array_agg(id) into ids from claim_email_messages(2);
  perform t.eq(cardinality(ids), 2, 'claim: respects p_limit');
  select array_agg(id) into ids from claim_email_messages(50);
  perform t.eq(cardinality(ids), least(50, current_setting('t.pending')::int - 2), 'claim: picks the next pending messages');
  while (select count(*) from email_messages where status = 'queued') > 0 loop
    perform claim_email_messages(50);
  end loop;
  perform t.eq((select count(*) from claim_email_messages()), 0::bigint, 'claim: sending rows are not picked again');
  v_ok := ids[1]; v_fail := ids[2];
  perform set_config('t.fail', v_fail::text, false);
  perform set_config('t.ok', v_ok::text, false);
  perform mark_email_message(v_ok, true, null);
  perform mark_email_message(v_fail, false, repeat('x', 600));
  perform t.throws(format('select mark_email_message(%L, true, null)', gen_random_uuid()), 'not_found', 'mark_email_message unknown id');
end $$;
:as_super
do $$ begin
  perform t.ok((select status = 'sent' and sent_at is not null and error is null and attempts = 1 and body_html = '' and body_text = ''
                  from email_messages where id = current_setting('t.ok')::uuid), 'mark ok → sent (bodies not kept after sending)');
  perform t.ok((select status = 'failed' and length(error) = 500 and attempts = 1 from email_messages where id = current_setting('t.fail')::uuid), 'mark failed → failed, error truncated to 500');
  perform t.eq((select count(*) from email_messages where status = 'sending'), current_setting('t.pending')::bigint - 2, 'others still sending');
end $$;
:as_service
do $$
declare ids uuid[]; i int;
begin
  select array_agg(id) into ids from claim_email_messages(50);
  perform t.eq(ids, array[current_setting('t.fail')::uuid], 'claim: failed row is retried');
  perform t.eq((select attempts from email_messages where id = ids[1]), 2, 'claim: attempts + 1');
  for i in 1..3 loop
    perform mark_email_message(ids[1], false, 'SMTP down');
    perform claim_email_messages(50);
  end loop;
  perform t.eq((select attempts from email_messages where id = ids[1]), 5, 'claim: attempt 5');
  perform mark_email_message(ids[1], false, 'SMTP down');
  perform t.eq((select count(*) from claim_email_messages(50)), 0::bigint, 'claim: gives up after 5 attempts');
end $$;
:as_super
update email_messages set claimed_at = now() - interval '20 minutes'
 where id = (select id from email_messages where status = 'sending' order by created_at, id limit 1);
:as_service
do $$ begin
  perform t.eq((select count(*) from claim_email_messages(50)), 1::bigint, 'claim: rows stuck in sending > 15 min are picked again');
end $$;
:as_chair1
do $$
declare l record;
begin
  perform t.ok((select bool_and(a.created_at >= b.created_at)
                  from (select created_at, row_number() over () rn from email_log(1000)) a
                  join (select created_at, row_number() over () rn from email_log(1000)) b on b.rn = a.rn + 1), 'email_log newest first');
  perform t.eq((select count(*) from email_log(3)), 3::bigint, 'email_log limit');
  select * into l from email_log(1000) where id = current_setting('t.fail')::uuid;
  perform t.ok(l.status = 'failed' and l.attempts = 5 and l.last_error = 'SMTP down' and l.kind is not null and cardinality(l.to_emails) = 1, 'email_log fields (one address per row)');
  perform retry_email(current_setting('t.fail')::uuid);
  perform t.throws(format('select retry_email(%L)', gen_random_uuid()), 'not_found', 'retry_email unknown id');
  perform t.throws(format('select retry_email(%L)', current_setting('t.ok')), 'not_failed', '0032: only failed emails can be retried');
end $$;
:as_super
do $$ begin
  perform t.ok((select status = 'queued' and attempts = 0 from email_messages where id = current_setting('t.fail')::uuid), 'retry_email → queued, attempts 0');
end $$;
:as_service
do $$ begin
  perform t.ok(exists (select 1 from claim_email_messages(50) where id = current_setting('t.fail')::uuid), 'claim: retried row is picked up again');
end $$;

-- =============================================================================
-- 19. 0004 — admin_action_log (chair, keyset paging)
-- =============================================================================
:as_chair1
do $$
declare
  p1 bigint[];
  p2 bigint[];
  total bigint := (select count(*) from admin_actions);
begin
  select array_agg(id order by id desc) into p1 from admin_action_log(5);
  perform t.eq(cardinality(p1), 5, 'action log: page size');
  perform t.eq(p1[1], (select max(id) from admin_actions), 'action log: newest first');
  select array_agg(id order by id desc) into p2 from admin_action_log(5, p1[5]);
  perform t.ok(cardinality(p2) = 5 and p2[1] < p1[5], 'action log: next page strictly older (p_before)');
  perform t.eq((select count(*) from admin_action_log(1000)), total, 'action log: everything reachable');
  perform t.ok(exists (select 1 from admin_action_log(1000) where action = 'role_changed' and actor_name = 'Iesha' and target_name = 'Bob'
                        and details = '{"from":"participant","to":"admin"}'::jsonb), 'action log: row shape (actor_name, target_name, details)');
  perform t.ok(exists (select 1 from admin_action_log(1000) where action = 'points_added' and actor_name = 'Bob' and target_name = 'Carol'
                        and (details->>'amount')::int = 300 and details->>'reason' = 'alert test'), 'action log: manual add by admin');
end $$;


-- =============================================================================
-- 20. 0006 — ANNOUNCEMENTS
-- =============================================================================
:as_alice
do $$ begin
  perform t.throws('select send_announcement(''Hello all'', ''Hi'', ''all'')', 'forbidden', 'participant cannot send announcements');
  perform t.throws('select * from list_announcements()', 'forbidden', 'participant cannot list announcements');
  perform t.eq((select count(*) from announcements), 0::bigint, 'RLS: participant cannot read announcements table');
end $$;
:as_super
update profiles set role = 'admin' where id = t.u('bob');  -- a plain admin (the seeded 'admin' became a chair earlier)
:as_bob
do $$
declare r json; n_duke bigint := (select count(*) from profiles where campus = 'duke');
begin
  perform t.throws('select send_announcement(''Hi'', ''x'', ''all'')', 'title', 'announcement title too short');
  perform t.throws('select send_announcement(''Hello there'', '''', ''all'')', 'body', 'announcement body required');
  perform t.throws('select send_announcement(''Hello there'', ''x'', ''campus'', ''mars'')', 'campus', 'announcement bad campus');
  perform t.throws('select send_announcement(''Hello there'', ''x'', ''user'', null, gen_random_uuid())', 'user', 'announcement unknown user');
  r := send_announcement('Pickleball Sunday', 'Courts at 2pm!', 'campus', 'duke', null, false);
  perform t.eq((r->>'recipients')::bigint, n_duke, 'campus announcement reaches every duke profile');
  perform t.eq((r->>'emailed')::int, 0, 'in-app only: no emails');
  perform t.eq((select count(*) from email_outbox where kind = 'announcement'), 0::bigint, 'in-app only: outbox untouched');
  perform t.eq((select count(*) from list_announcements() where title = 'Pickleball Sunday'), 1::bigint, 'admin can list announcements');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from notifications where kind = 'announcement' and title = 'Pickleball Sunday'),
               (select count(*) from profiles where campus = 'duke'), 'one notification per duke profile');
  perform t.eq((select count(*) from notifications n join profiles p on p.id = n.user_id where n.title = 'Pickleball Sunday' and p.campus <> 'duke'), 0::bigint, 'no notifications outside the campus');
  perform t.ok(exists (select 1 from admin_actions where action = 'announcement_sent' and actor_id = t.u('bob') and details->>'title' = 'Pickleball Sunday'), 'announcement logged');
end $$;
-- 0012: a plain admin can EMAIL everyone too (rolled back so the chair checks below are unchanged)
select set_config('t.optin', (select count(*) from profiles p join auth.users u on u.id = p.id
                              where p.email_opt_in and u.email_confirmed_at is not null)::text, false) \g /dev/null
begin;
:as_bob
do $$
declare r json; opted_in bigint := current_setting('t.optin')::bigint;
begin
  perform t.eq((select role from profiles where id = auth.uid()), 'admin', 'bob is a plain admin');
  r := send_announcement('Admin news', 'Hello everyone!', 'all', null, null, true);
  perform t.eq((r->>'recipients')::bigint, (select count(*) from profiles), 'admin: everyone gets the in-app message');
  perform t.eq((r->>'emailed')::bigint, opted_in, 'admin can EMAIL everyone (0012): opted-in confirmed people');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from email_outbox where kind = 'announcement' and subject = 'YACquest: Admin news'), 'admin email to everyone queued (0032: no emoji in the subject)');
end $$;
rollback;
:as_alice
do $$ begin
  perform t.throws('select send_announcement(''Hello all'', ''Hi'', ''all'', null, null, true)', 'forbidden', 'participant still cannot send (or email) announcements (0012)');
end $$;
:as_super
select set_config('t.optin', (select count(*) from profiles p join auth.users u on u.id = p.id
                              where p.email_opt_in and u.email_confirmed_at is not null)::text, false) \g /dev/null
:as_chair1
do $$
declare r json; opted_in bigint := current_setting('t.optin')::bigint;
begin
  r := send_announcement('Big news', 'New prize alert!', 'all', null, null, true);
  perform t.eq((r->>'recipients')::bigint, (select count(*) from profiles), 'chair: everyone gets the in-app message');
  perform t.eq((r->>'emailed')::bigint, opted_in, 'chair: email only to opted-in confirmed people');
  perform t.ok(not (select bool_or('erin@example.edu' = any (to_emails)) from email_outbox where kind = 'announcement'), 'opted-out erin not emailed');
  r := send_announcement('Just for you', 'Your prize is ready', 'user', null, t.u('erin'), true);
  perform t.eq((r->>'emailed')::int, 0, '0032: a direct message respects “email me announcements” too (in-app only)');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from email_outbox where kind = 'announcement' and subject = 'YACquest: Big news'), 1::bigint, '0032: one outbox row per announcement');
  perform t.eq((select count(*) from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'YACquest: Big news'),
               (select cardinality(to_emails)::bigint from email_outbox where subject = 'YACquest: Big news'), '0032: … split into one email per person (no BCC)');
  perform t.ok(exists (select 1 from email_outbox where kind = 'announcement' and subject = 'YACquest: Big news' and body_html like '%New prize alert!%'), 'announcement email content');
end $$;


-- =============================================================================
-- 21. 0007 — new characters
-- =============================================================================
:as_alice
do $$ declare p profiles;
begin
  p := update_profile(null, 'unicorn', null);
  perform t.eq(p.avatar, 'unicorn', 'can pick the unicorn');
  p := update_profile(null, 'dragon', null);
  perform t.eq(p.avatar, 'dragon', 'can pick the dragon');
  perform t.throws('select update_profile(null, ''griffin'', null)', 'avatar', 'unknown avatar rejected');
end $$;


-- =============================================================================
-- 22. 0008 — feedback
-- =============================================================================
:as_alice
do $$ declare r json;
begin
  perform t.throws('select submit_feedback(''rant'', ''hello there'')', 'category', 'feedback bad category');
  perform t.throws('select submit_feedback(''idea'', ''hi'')', 'message', 'feedback too short');
  r := submit_feedback('idea', 'Can we do a bowling night?');
  perform t.ok((r->>'id') is not null, 'participant can send feedback');
  perform submit_feedback('bug', 'The <b>check-in</b> button was slow');
  perform t.eq((select count(*) from feedback), 0::bigint, 'RLS: participant cannot read feedback table');
  perform t.throws('select * from list_feedback()', 'forbidden', 'participant cannot list feedback');
  perform suggest_prize('Movie tickets please');
end $$;
:as_bob
do $$ declare fid uuid; n bigint;
begin
  perform t.ok((select count(*) from list_feedback() where display_name = 'Alice A.') >= 3, 'admin sees feedback + prize ideas');
  perform t.ok(exists (select 1 from list_feedback() where kind = 'prize' and message = 'Movie tickets please'), 'prize suggestions included');
  select id into fid from list_feedback('new') where message = 'Can we do a bowling night?';
  perform mark_feedback_reviewed('feedback', fid);
  perform t.eq((select status from list_feedback() where id = fid), 'reviewed', 'mark reviewed');
  perform t.eq((select reviewed_by_name from list_feedback() where id = fid), 'Bob', 'reviewer recorded');
  perform t.ok(not exists (select 1 from list_feedback('new') where id = fid), 'filter new excludes reviewed');
  perform t.throws(format('select mark_feedback_reviewed(''feedback'', %L)', gen_random_uuid()), 'not_found', 'unknown feedback');
end $$;
:as_super
do $$ declare rep json := public.build_weekly_report();
begin
  perform t.ok(rep->>'text' like '%FEEDBACK (last 7 days)%' and rep->>'text' like '%bowling night%', 'weekly report text includes feedback');
  perform t.ok(rep->>'html' like '%Prize idea%' and rep->>'html' like '%Movie tickets please%', 'weekly report html includes prize ideas');
  perform t.ok(rep->>'html' like '%&lt;b&gt;check-in&lt;/b&gt;%', 'feedback is HTML-escaped in the email');
  perform t.ok(exists (select 1 from admin_actions where action = 'feedback_reviewed' and actor_id = t.u('bob')), 'review logged');
end $$;

-- =============================================================================
-- 23. 0009 — badges, looks, leaderboard looks (+ 0012 Adventurer of the Month)
-- =============================================================================
\set as_gina   'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000006a0''; set role authenticated;'
:as_super
-- (this section keeps the old 650 goal on purpose: halfway = half of it = 325; section 25 covers 350)
update app_config set prize_goal = 650, tier1_points = 40, tier2_points = 20, tier3_points = 5;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006a0', 'gina@example.edu', now(),
   '{"handle":"gina","display_name":"Gina <i>G","campus":"ncsu","avatar":"yak"}');
-- an event + check-in from an OLD cycle must not count
insert into events (id, cycle_id, title, campus, kind, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-00000000e000', (select id from cycles where not is_active order by starts_at limit 1),
   'Old social', 'duke', 'active', now() - interval '1 year', now() - interval '1 year' + interval '2 hours', 'home_event');
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at)
values ((select id from cycles where not is_active order by starts_at limit 1), '00000000-0000-0000-0000-0000000006a0',
        20, 'checkin', 'home_event', '00000000-0000-0000-0000-00000000e000', 'old check-in', now() - interval '1 year');

:as_anon
do $$ begin
  perform t.denied('select * from my_badges()', 'anon cannot call my_badges');
  perform t.denied('select monthly_shoutout()', 'anon cannot call monthly_shoutout');
  perform t.eq((select count(*) from cosmetics), 45::bigint, 'anon can read the cosmetics catalogue (17 + 7 seasonal from 0028 + Three Sisters Garden from 0031 + 3 Latte Night Scholar from 0033 + 14 winter from 0035 + 3 Kwanzaa from 0036)');
end $$;
:as_gina
do $$
declare ids text[];
begin
  select array_agg(id order by ord) into ids from (select id, row_number() over () ord from my_badges()) x;
  perform t.eq(ids, array['first_checkin','regular','veteran','explorer','big_moment','seasons','digital','shutterbug',
                          'recruiter','giver','champion','voice','halfway','legend','monthly_star','hot_streak','early_bird'], 'my_badges: 16 core badges in badges.ts order (0022: + hot_streak) + 0033 special Early Bird last');
  perform t.ok((select bool_and(not earned and progress = 0) from my_badges()), 'my_badges: fresh player has nothing (old-cycle check-in ignored)');
  perform t.eq((select goal from my_badges() where id = 'legend'), 650, 'legend goal = prize_goal');
  perform t.eq((select goal from my_badges() where id = 'halfway'), 325, 'halfway goal = half of prize_goal 650 (325)');
  perform t.eq(my_unlocks(), array['meadow','campus'], 'my_unlocks: only the free backgrounds at first');
  perform t.denied('select * from badges_for(auth.uid())', 'badges_for is internal');
  perform t.denied('select unlocks_for(auth.uid())', 'unlocks_for is internal');
  perform t.denied('select monthly_shoutout_data()', 'monthly_shoutout_data is internal');
  perform t.denied('select * from monthly_standings()', 'monthly_standings is internal');
  perform t.eq((select count(*) from pg_proc where proname in ('weekly_shoutout', 'weekly_shoutout_data') and pronamespace = 'public'::regnamespace), 0::bigint, 'weekly shout-out functions dropped (0012)');
  perform t.denied('insert into cosmetics (id, slot, name, rule_type) values (''x'', ''hat'', ''X'', ''free'')', 'nobody writes cosmetics');
  perform t.throws('select equip_look(''party_hat'', null, null)', 'locked', 'equip: locked hat refused');
end $$;

-- check-ins at Duke (2 months ago), UNC high-impact (1 month ago), NC State (now), all-campus digital (now)
:as_super
insert into events (id, cycle_id, title, campus, cross_campus, kind, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-00000000e001', active_cycle_id(), 'Duke social', 'duke', false, 'active', now() - interval '2 months', now() - interval '2 months' + interval '2 hours', 'home_event'),
  ('00000000-0000-0000-0000-00000000e002', active_cycle_id(), 'UNC gala',    'unc',  false, 'high_impact', now() - interval '1 month', now() - interval '1 month' + interval '2 hours', 'cross_campus_event'),
  ('00000000-0000-0000-0000-00000000e003', active_cycle_id(), 'NCSU trivia', 'ncsu', false, 'active', now() - interval '1 hour', now() + interval '1 hour', 'home_event'),
  ('00000000-0000-0000-0000-00000000e004', active_cycle_id(), 'Zoom poll',   'all',  true,  'digital', now() - interval '1 hour', now() + interval '1 hour', 'digital_event');
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at)
select active_cycle_id(), '00000000-0000-0000-0000-0000000006a0', 20, 'checkin', e.activity_id, e.id::text, 'Check-in', e.starts_at
  from events e where e.id in ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e002',
                               '00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000e004');
-- 0012: Hank out-earns Gina in both earlier months (same timestamps), so Hank is last month's
-- Adventurer of the Month and Gina does NOT get the monthly_star badge from those months.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006a1', 'hank@example.edu', now(),
   '{"handle":"hank","display_name":"Hank","campus":"duke","avatar":"knight"}');
insert into ledger (cycle_id, user_id, amount, source, reason, created_at)
select active_cycle_id(), '00000000-0000-0000-0000-0000000006a1', 50, 'manual', 'Monthly test', e.starts_at
  from events e where e.id in ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e002');
insert into submissions (cycle_id, user_id, activity_id, image_path, note)
select active_cycle_id(), '00000000-0000-0000-0000-0000000006a0', a, '00000000-0000-0000-0000-0000000006a0/' || a || '.jpg', 'digital'
  from unnest(array['poll','repost','story_game']) a;
:as_gina
do $$ begin
  perform t.ok((select earned and progress = 1 and goal = 1 from my_badges() where id = 'first_checkin'), 'first_checkin earned');
  perform t.ok((select not earned and progress = 4 and goal = 5 from my_badges() where id = 'regular'), 'regular: 4 of 5');
  perform t.ok((select not earned and progress = 4 and goal = 10 from my_badges() where id = 'veteran'), 'veteran: 4 of 10');
  perform t.ok((select earned and progress = 3 and goal = 3 from my_badges() where id = 'explorer'), 'explorer: Duke + UNC + NC State (all-campus ignored)');
  perform t.ok((select earned from my_badges() where id = 'big_moment'), 'big_moment: high-impact check-in');
  perform t.ok((select earned and progress = 3 from my_badges() where id = 'seasons'), 'seasons: 3 different months');
  perform t.ok((select not earned and progress = 0 and goal = 3 from my_badges() where id = 'digital'), 'digital: tier-3 check-ins and pending submissions do not count');
  perform t.eq(my_unlocks(), array['party_hat','explorer_cap','meadow','campus','sunset'], 'my_unlocks: badge + points (80 ≥ 50) rules');
end $$;
:as_bob
do $$ declare s uuid;
begin
  for s in select id from submissions where user_id = '00000000-0000-0000-0000-0000000006a0' and status = 'pending' loop
    perform review_submission(s, 'approve', null);
  end loop;
end $$;
:as_gina
do $$ begin
  perform t.ok((select earned and progress = 3 and goal = 3 from my_badges() where id = 'digital'), 'digital: 3 approved tier-3 submissions');
  -- 0022: check-ins 2 months ago, last month and this month = a 3-month streak → Hot Streak is badge #6
  perform t.ok((select earned and progress = 3 and goal = 3 from my_badges() where id = 'hot_streak'), '0022: hot_streak earned (3 months in a row)');
  perform t.eq((select count(*) from my_badges() where earned), 6::bigint, '6 badges earned (5 + Hot Streak)');
  perform t.ok('rainbow' = any (my_unlocks()) and 'wizard_hat' = any (my_unlocks()), 'rainbow at 6 badges (Hot Streak counts); wizard hat unlocked by digital');
  perform t.ok(not ('flower_crown' = any (my_unlocks())), 'flower crown needs 100 points (has 95)');
  perform t.ok((select not earned and progress = 0 and goal = 1 from my_badges() where id = 'monthly_star'), 'monthly_star: Gina never won a finished month');
end $$;
:as_bob
select award_activity('00000000-0000-0000-0000-0000000006a0', 'game_win', 'Trivia champ') \g /dev/null
select award_activity('00000000-0000-0000-0000-0000000006a0', 'annual_fund', 'Gave') \g /dev/null
:as_gina
do $$ declare r json;
begin
  perform t.ok((select earned from my_badges() where id = 'champion'), 'champion: game_win award');
  perform t.ok((select earned from my_badges() where id = 'giver'), 'giver: annual_fund');
  perform t.ok((select not earned from my_badges() where id = 'voice'), 'voice: not yet');
  perform submit_feedback('idea', 'More trivia please!');
  perform t.ok((select earned from my_badges() where id = 'voice'), 'voice: after sending feedback');
  perform t.ok((select not earned and progress = 0 from my_badges() where id in ('shutterbug')), 'shutterbug not earned');
  perform t.ok((select not earned from my_badges() where id = 'recruiter'), 'recruiter not earned');
  perform t.ok((select not earned and progress = 155 and goal = 325 from my_badges() where id = 'halfway'), 'halfway: progress = points (155)');
  perform t.eq(my_unlocks(), array['party_hat','flower_crown','explorer_cap','wizard_hat','pearls','medal','meadow','campus','sunset','rainbow'],
               'my_unlocks: 9 badges → rainbow; 155 pts → flower crown');
  -- equip_look
  r := equip_look('party_hat', 'medal', 'rainbow');
  perform t.eq(r::jsonb, '{"hat":"party_hat","accessory":"medal","background":"rainbow"}'::jsonb, 'equip_look returns the look');
  perform t.ok((select hat = 'party_hat' and accessory = 'medal' and background = 'rainbow' from profiles where id = auth.uid()), 'equip_look saved on profile');
  perform t.throws('select equip_look(''crown'', null, null)', 'locked', 'equip: legend crown locked');
  perform t.throws('select equip_look(null, ''gold_chain'', null)', 'locked', 'equip: gold chain locked (250 pts)');
  perform t.throws('select equip_look(''meadow'', null, null)', 'look', 'equip: background in the hat slot');
  perform t.throws('select equip_look(null, null, ''nope'')', 'look', 'equip: unknown item');
  perform t.ok((select hat = 'party_hat' from profiles where id = auth.uid()), 'failed equip changes nothing');
  r := equip_look('', null, 'meadow');
  perform t.eq(r::jsonb, '{"hat":null,"accessory":null,"background":"meadow"}'::jsonb, 'equip_look: empty/null clears slots');
  perform equip_look('flower_crown', 'medal', 'rainbow');
end $$;
:as_super
update app_config set tier1_points = 500;   -- big manual boosts for the test (cap = tier-1 points)
:as_bob
select adjust_points('00000000-0000-0000-0000-0000000006a0', 230, 'halfway test') \g /dev/null
:as_gina
do $$ declare r json; begin
  perform t.ok((select earned and progress = 325 from my_badges() where id = 'halfway'), 'halfway: 385 pts, progress capped at 325');
  perform t.ok((select not earned and progress = 385 and goal = 650 from my_badges() where id = 'legend'), 'legend: 385 of 650');
  perform t.ok('gold_chain' = any (my_unlocks()) and 'night_sky' = any (my_unlocks()) and 'sparkles' = any (my_unlocks()), 'points unlocks at 385 (sparkles at 300)');
  -- 0042: several accessories at once, as long as they don't clash
  r := equip_look('flower_crown', 'medal,sparkles', 'rainbow');
  perform t.eq(r->>'accessory', 'medal,sparkles', '0042: neck item + aura together');
  perform t.ok((select accessory = 'medal,sparkles' from profiles where id = auth.uid()), '0042: list saved on profile');
  r := equip_look('flower_crown', ' sparkles , medal,,sparkles', 'rainbow');
  perform t.eq(r->>'accessory', 'sparkles,medal', '0042: trimmed, blanks and repeats dropped, order kept');
  perform t.throws('select equip_look(null, ''medal,pearls'', null)', 'look', '0042: two neck items clash');
  perform t.throws('select equip_look(null, ''gold_chain,medal'', null)', 'look', '0042: chain + medal clash');
  perform t.throws('select equip_look(null, ''medal,crown'', null)', 'look', '0042: a hat in the accessory list');
  perform t.throws('select equip_look(null, ''sparkles,hero_cape'', null)', 'look', '0042: participant can''t list a staff item');
  perform t.ok((select accessory = 'sparkles,medal' from profiles where id = auth.uid()), '0042: failed equip changes nothing');
  perform equip_look('flower_crown', 'medal', 'rainbow');
end $$;
:as_super
do $$ begin
  perform t.eq(accessory_list(' a, b,,a ,c'), array['a','b','c'], '0042 accessory_list');
  perform t.eq(accessory_list(null), '{}'::text[], '0042 accessory_list(null)');
  perform t.eq(accessory_without('kwanzaa_scarf,zawadi', array['zawadi']), 'kwanzaa_scarf', '0042 accessory_without keeps the rest');
  perform t.ok(accessory_without('zawadi', array['zawadi']) is null, '0042 accessory_without → null when empty');
  perform t.ok(accessories_clash('candy_cane', 'dreidel'), '0042 two held items clash');
  perform t.ok(not accessories_clash('kwanzaa_scarf', 'zawadi'), '0042 scarf + gift fit together');
  perform t.ok(accessories_clash('hero_cape', 'kwanzaa_scarf'), '0042 cape covers the neck');
  perform t.ok(not accessories_clash('sparkles', 'gatekeeper_monocle'), '0042 aura + monocle fit');
  perform t.ok(accessories_clash('sparkles', 'not_a_real_item'), '0042 unknown item clashes with everything');
end $$;
:as_bob
select adjust_points('00000000-0000-0000-0000-0000000006a0', 400, 'legend test') \g /dev/null
select adjust_points('00000000-0000-0000-0000-0000000006a0', -5, 'small correction') \g /dev/null
:as_super
update app_config set tier1_points = 40;
:as_gina
do $$ declare sh json; me record;
begin
  perform t.ok((select earned and progress = 650 and goal = 650 from my_badges() where id = 'legend'), 'legend: 780 pts, progress capped at goal');
  perform t.ok(array['crown','sparkles','treasure'] <@ my_unlocks(), 'legend unlocks crown + treasure; sparkles still unlocked');
  perform t.ok((select not ('castle' = any (my_unlocks()))), 'castle still needs veteran');
  -- leaderboard / my_rank with looks
  perform t.ok((select rank = 1 and points = 780 and hat = 'flower_crown' and accessory = 'medal' and background = 'rainbow'
                  from leaderboard(10) where user_id = auth.uid()), 'leaderboard: rank 1 with look columns');
  perform t.ok((select rank = 1 from leaderboard(10, 'ncsu') where user_id = auth.uid()) and (select bool_and(campus = 'ncsu') from leaderboard(100, 'ncsu')), 'campus leaderboard still filters + ranks');
  perform t.ok((select bool_and(hat is null) from leaderboard(100) where user_id <> auth.uid()), 'others have no look yet');
  select * into me from my_rank();
  perform t.ok(me.rank = 1 and me.hat = 'flower_crown' and me.background = 'rainbow' and me.points = 780, 'my_rank includes look');
  perform t.eq((select rank from my_rank('ncsu')), 1, 'my_rank(campus)');
  perform t.eq((select count(*) from my_rank('duke')), 0::bigint, 'my_rank for another campus is empty');
  perform t.eq((select count(*) from pg_proc where proname in ('leaderboard', 'my_rank') and pronamespace = 'public'::regnamespace), 2::bigint, 'old leaderboard/my_rank versions dropped');
  -- Adventurer of the Month (0012): Gina leads THIS month (745), but last month is finished → Hank
  sh := monthly_shoutout();
  perform t.eq(sh->>'userId', '00000000-0000-0000-0000-0000000006a1', 'shout-out: last completed month''s winner beats this month''s leader');
  perform t.eq((sh->>'pointsThisMonth')::int, 50, 'shout-out: points in that month');
  perform t.eq((sh->>'final')::boolean, true, 'shout-out: final (completed month)');
  perform t.eq(sh->>'month', (select to_char(starts_at at time zone 'America/New_York', 'YYYY-MM') from events where id = '00000000-0000-0000-0000-00000000e002'), 'shout-out: month key YYYY-MM');
  perform t.ok(sh->>'displayName' = 'Hank' and sh->>'campus' = 'duke' and sh->>'avatar' = 'knight' and (sh::jsonb) ? 'look'
               and (sh::jsonb) ? 'hat' and not ((sh::jsonb) ? 'pointsThisWeek'), 'shout-out keys');
  perform t.ok((select not earned from my_badges() where id = 'monthly_star'), 'monthly_star: leading the current month is not enough');
end $$;
:as_super
do $$ begin
  perform t.ok((select earned and progress = 1 and goal = 1 from badges_for('00000000-0000-0000-0000-0000000006a1') where id = 'monthly_star'), 'monthly_star: Hank won a finished month');
end $$;
:as_bob
do $$ begin
  perform t.ok(json_array_length(admin_overview()->'nearGoal') >= 0 and (admin_overview()->'prize') is not null, 'admin_overview still works with the new leaderboard');
end $$;
:as_super
do $$ declare rep json := public.build_weekly_report();
begin
  perform t.ok(rep->>'text' like '%DAYS LEFT IN CYCLE%⭐ ADVENTURER OF THE MONTH%Hank (Duke) — 50 points in ' || month_label(monthly_shoutout_data()->>'month') || '. Give them a shout-out!%TOP 5 OVERALL%FEEDBACK (last 7 days)%THIS WEEK (since Monday)%',
               'weekly report text: Adventurer of the month near the top (weekly sections kept)');
  perform t.ok(rep->>'html' like '%prize spots left%⭐ Adventurer of the month%Hank%50 points</b> in ' || month_label(monthly_shoutout_data()->>'month') || '. Give%',
               'weekly report html: Adventurer of the month section');
  perform t.ok(rep->>'text' not like '%ADVENTURER OF THE WEEK%', 'weekly report: no weekly shout-out any more');
  delete from email_outbox where dedupe_key = 'weekly:' || to_char(now() at time zone 'America/New_York', 'IYYY-IW');
end $$;
:as_service
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), true, 'enqueue (0009): queued');
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue (0009): deduped');
end $$;
:as_cron
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), false, 'enqueue (0009): deduped for pg_cron too');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from notifications where user_id = '00000000-0000-0000-0000-0000000006a1'
                 and kind = 'announcement' and title = '⭐ You’re Adventurer of the Month!' and body like '%50 points in %'), 1::bigint,
               'Adventurer of the Month notified exactly once');
  perform t.eq((select count(*) from notifications where title = '⭐ You’re Adventurer of the Month!'), 1::bigint,
               'nobody notified while only the current month counts (section 16: leader so far, not final)');
  delete from email_outbox where dedupe_key = 'weekly:' || to_char(now() at time zone 'America/New_York', 'IYYY-IW');
end $$;
:as_service
do $$ begin
  perform t.eq(enqueue_weekly_report_if_due(), true, 'enqueue (0012): queued again');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from notifications where title = '⭐ You’re Adventurer of the Month!'), 1::bigint,
               'Adventurer of the Month: one notification per month even across several weekly reports');
end $$;
-- nobody gained points (fresh cycle, rolled back afterwards)
begin;
update cycles set is_active = false where is_active;
insert into cycles (name, starts_at, ends_at, is_active) values ('Empty test cycle', now(), now() + interval '30 days', true);
:as_gina
select (monthly_shoutout() is null) as sh_null \gset
:as_super
select (build_weekly_report()->>'text' like '%ADVENTURER OF THE MONTH%No points earned this month yet.%') as rep_none,
       (build_weekly_report()->>'html' like '%Adventurer of the month%No points earned this month yet.%') as rep_none_html \gset
rollback;
select t.ok(:'sh_null'::boolean, 'shout-out: null when nobody gained points') \g /dev/null
select t.ok(:'rep_none'::boolean and :'rep_none_html'::boolean, 'weekly report: "No points earned this month yet."') \g /dev/null

-- =============================================================================
-- 24. 0012 — Adventurer of the Month: fallback, ties, roles, cycles, badge
--     (fresh cycle that started 3 months ago; everything rolled back afterwards)
-- =============================================================================
:as_super
-- t.at(k, h): h hours into the NY calendar month k months from now (k = 0 → this month).
create function t.at(k int, h int) returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/New_York') + make_interval(months => k, hours => h))
         at time zone 'America/New_York';
$$;
create function t.mkey(k int) returns text language sql stable as $$
  select to_char(date_trunc('month', now() at time zone 'America/New_York') + make_interval(months => k), 'YYYY-MM');
$$;
create function t.give(p_user text, p_amount int, p_at timestamptz, p_cycle uuid default null) returns void language sql as $$
  insert into public.ledger (cycle_id, user_id, amount, source, reason, created_at)
  values (coalesce(p_cycle, public.active_cycle_id()), t.u(p_user), p_amount, 'manual', 'monthly test', p_at);
$$;
begin;
update cycles set is_active = false where is_active;
insert into cycles (name, starts_at, ends_at, is_active) values ('Monthly test cycle', now() - interval '100 days', now() + interval '30 days', true);
do $$
declare sh json;
begin
  perform t.ok((select bool_and(role = 'participant') from profiles where id in (t.u('alice'), t.u('carol'), t.u('erin'))), 'section 24: alice, carol, erin are participants');
  perform t.eq((select role from profiles where id = t.u('bob')), 'admin', 'section 24: bob is an admin');
  perform t.ok(monthly_shoutout_data() is null, 'monthly: null when nobody earned points this cycle');

  -- Only the current month has points → leader so far (not final). Admins never count.
  perform t.give('alice', 30, t.at(0, 1));
  perform t.give('carol', 10, t.at(0, 1));
  perform t.give('bob', 999, t.at(0, 1));
  sh := monthly_shoutout_data();
  perform t.eq(sh->>'userId', t.u('alice')::text, 'monthly fallback: current month leader (admin excluded)');
  perform t.eq((sh->>'final')::boolean, false, 'monthly fallback: not final');
  perform t.eq(sh->>'month', t.mkey(0), 'monthly fallback: current month key');
  perform t.eq((sh->>'pointsThisMonth')::int, 30, 'monthly fallback: points so far');

  -- Two months ago doesn't help: last month is still empty → still the current-month fallback.
  perform t.give('carol', 20, t.at(-2, 5));
  sh := monthly_shoutout_data();
  perform t.eq(sh->>'userId', t.u('alice')::text, 'monthly: empty last month → current month (older months ignored)');
  perform t.ok((select earned and progress = 1 from badges_for(t.u('carol')) where id = 'monthly_star'), 'monthly_star: won a finished month (two months ago)');
  perform t.ok((select not earned and progress = 0 from badges_for(t.u('alice')) where id = 'monthly_star'), 'monthly_star: current-month leader has not earned it');
  perform t.eq((select count(*) from badges_for(t.u('carol')) where id <> 'early_bird'), 16::bigint, '16 core badges (0022; 0033 adds the special Early Bird row)');

  -- Last month: carol and erin tie on 40 positive points; carol reached 40 first (8h vs 10h).
  perform t.give('carol', 25, t.at(-1, 3));
  perform t.give('carol', 15, t.at(-1, 8));
  perform t.give('erin', -5, t.at(-1, 1));                 -- corrections don't count
  perform t.give('erin', 40, t.at(-1, 10));
  perform t.give('bob', 500, t.at(-1, 2));                 -- admin: never counts
  perform t.give('dave', 1000, t.at(-1, 2), (select id from cycles where not is_active order by starts_at desc limit 1));  -- other cycle
  sh := monthly_shoutout_data();
  perform t.eq(sh->>'userId', t.u('carol')::text, 'monthly: last completed month''s winner; tie → reached the total first');
  perform t.eq((sh->>'final')::boolean, true, 'monthly: completed month is final');
  perform t.eq(sh->>'month', t.mkey(-1), 'monthly: last month key');
  perform t.eq((sh->>'pointsThisMonth')::int, 40, 'monthly: positive points that month, this cycle only');
  perform t.ok((select not earned from badges_for(t.u('erin')) where id = 'monthly_star'), 'monthly_star: tie loser has not earned it');

  -- Erin earns 1 more point last month (after carol) → erin wins outright.
  perform t.give('erin', 1, t.at(-1, 11));
  perform t.eq(monthly_shoutout_data()->>'userId', t.u('erin')::text, 'monthly: more points beats earlier time');
  perform t.ok((select earned from badges_for(t.u('erin')) where id = 'monthly_star'), 'monthly_star: earned by last month''s winner');
  perform t.ok((select earned from badges_for(t.u('carol')) where id = 'monthly_star'), 'monthly_star: carol keeps hers (two months ago)');
  perform t.ok((select not earned from badges_for(t.u('bob')) where id = 'monthly_star'), 'monthly_star: admins never earn it');
end $$;
:as_alice
do $$ begin
  perform t.eq(monthly_shoutout()->>'userId', t.u('erin')::text, 'participant can call monthly_shoutout()');
  perform t.ok((select not earned from my_badges() where id = 'monthly_star'), 'my_badges: alice has no monthly_star');
end $$;
:as_erin
do $$ begin
  perform t.ok((select earned and progress = 1 and goal = 1 from my_badges() where id = 'monthly_star'), 'my_badges: erin has monthly_star');
end $$;
:as_super
rollback;
drop function t.at(int, int);
drop function t.mkey(int);
drop function t.give(text, int, timestamptz, uuid);

-- =============================================================================
-- 0010. NAME FILTER: name_is_clean, sign-up, update_profile, handle_available, admin_rename_user
-- =============================================================================
:as_super
do $$
declare n text;
begin
  foreach n in array array['Alice A.', 'Cassie', 'Classy Cat', 'Dickens', 'Peacock', 'Hancock', 'Sussex', 'Essex',
                           'Titan', 'Matilda', 'Grape Ape', 'player_42', 'Erin the Great', 'Analyst'] loop
    perform t.ok(name_is_clean(n), format('name_is_clean: %s is clean', n));
  end loop;
  foreach n in array array['f.u.c.k', 'Sh1t', 'big ass', 'ASS', 'b1tch', 'xXslutXx', 'Scunthorpe', 'a.s.s', 'Mr Dick',
                           'peacock cock', 'S3XY', 'p0rn_star', 'hoe', '$h!t'] loop
    perform t.ok(not name_is_clean(n), format('name_is_clean: %s is blocked', n));
  end loop;
  perform t.ok(name_is_clean(''), 'name_is_clean: empty string has nothing blocked');
  perform t.ok(name_is_clean(null), 'name_is_clean: null treated as empty');
  perform t.ok((select provolatile = 'i' from pg_proc where proname = 'name_is_clean'), 'name_is_clean is immutable');

  -- sign-up
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('nf1@example.edu', '{"handle":"sh1tlord","display_name":"Nice Name","campus":"unc"}')$q$, 'handle', 'sign-up: unclean handle rejected');
  perform t.throws($q$insert into auth.users (email, raw_user_meta_data) values ('nf2@example.edu', '{"handle":"nicehandle","display_name":"big ass","campus":"unc"}')$q$, 'displayName', 'sign-up: unclean display name rejected');
  perform t.ok(not exists (select 1 from profiles where handle in ('sh1tlord', 'nicehandle')), 'sign-up: no profile created for rejected names');
  insert into auth.users (email) values ('fuckface99@example.edu');
  perform t.ok((select handle::text ~ '^player[0-9]{1,4}$' and display_name = handle::text
                  from profiles where email = 'fuckface99@example.edu'), 'sign-up: unclean email fallback → player#### handle and name');
  insert into auth.users (email, raw_user_meta_data) values ('nf3@example.edu', '{"handle":"peacock","display_name":"Classy Cassie","campus":"duke"}');
  perform t.ok(exists (select 1 from profiles where handle = 'peacock' and display_name = 'Classy Cassie'), 'sign-up: tricky-but-clean names accepted');
end $$;

:as_anon
do $$ begin
  perform t.eq(handle_available('b1tch'), false, 'handle_available: unclean handle is not available');
  perform t.eq(handle_available('xXslutXx'), false, 'handle_available: squashed unclean handle is not available');
  perform t.eq(handle_available('dickens'), true, 'handle_available: Dickens is fine');
  perform t.denied('select name_is_clean(''x'')', 'anon cannot call name_is_clean');
  perform t.denied($q$select admin_rename_user('00000000-0000-0000-0000-0000000000a1', 'Hi there')$q$, 'anon cannot call admin_rename_user');
end $$;

:as_carol
do $$ declare v_before text := (select display_name from profiles where id = auth.uid());
begin
  perform t.ok((select role = 'participant' from profiles where id = auth.uid()), 'name filter: carol is a participant');
  perform t.throws('select update_profile(''Sh1t Head'', null, null)', 'displayName', 'update_profile rejects unclean name');
  perform t.throws('select update_profile(''big  ass'', null, null)', 'displayName', 'update_profile rejects unclean whole word');
  perform t.eq((select display_name from profiles where id = auth.uid()), v_before, 'update_profile: name unchanged after rejection');
  perform t.eq((update_profile('Classy Cat', null, null)).display_name, 'Classy Cat', 'update_profile accepts Classy Cat');
  perform t.denied('select name_is_clean(''x'')', 'authenticated cannot call name_is_clean (internal)');
  perform t.throws($q$select admin_rename_user('00000000-0000-0000-0000-000000000e70', 'Hi there')$q$, 'forbidden', 'admin_rename_user: participant forbidden');
end $$;

:as_bob
do $$ begin
  perform t.throws($q$select admin_rename_user('00000000-0000-0000-0000-000000000e70', 'b1tch')$q$, 'displayName', 'admin_rename_user rejects unclean name');
  perform t.throws($q$select admin_rename_user('00000000-0000-0000-0000-000000000e70', ' E ')$q$, 'displayName', 'admin_rename_user rejects too-short name');
  perform t.throws($q$select admin_rename_user('00000000-0000-0000-0000-000000000e70', repeat('x', 25))$q$, 'displayName', 'admin_rename_user rejects too-long name');
  perform t.throws($q$select admin_rename_user('00000000-0000-0000-0000-00000000dead', 'Nice Name')$q$, 'not_found', 'admin_rename_user: unknown user');
  perform admin_rename_user(t.u('erin'), '  Erin the Kind  ');
end $$;

:as_super
do $$ begin
  perform t.eq((select display_name from profiles where id = t.u('erin')), 'Erin the Kind', 'admin_rename_user: profile renamed (trimmed)');
  perform t.eq((select display_name from prize_claims where user_id = t.u('erin') and status <> 'revoked'), 'Erin the Kind', 'admin_rename_user: active claim renamed');
  perform t.eq((select count(*) from notifications where user_id = t.u('erin') and title = 'Your display name was updated'
                  and body like '%Erin the Kind%' and body like '%YAC admin%'), 1::bigint, 'admin_rename_user: user notified');
  perform t.ok(exists (select 1 from admin_actions where action = 'user_renamed' and actor_id = t.u('bob') and target_user_id = t.u('erin')
                         and details = jsonb_build_object('from', 'Erin the Great', 'to', 'Erin the Kind')), 'admin_rename_user: logged with from/to');
  perform t.eq((select count(*) from admin_actions where action = 'user_renamed'), 1::bigint, 'admin_rename_user: rejected renames not logged');
end $$;

-- =============================================================================
-- 0011 — CHAIR LIMIT (max_chairs; tested here with 5, real value 6)
-- =============================================================================
\set as_seat3 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000110c3''; set role authenticated;'
:as_super
insert into t.users values
  ('seat3', '00000000-0000-0000-0000-0000000110c3'),
  ('seat4', '00000000-0000-0000-0000-0000000110c4'),
  ('seat5', '00000000-0000-0000-0000-0000000110c5'),
  ('seat6', '00000000-0000-0000-0000-0000000110c6'),
  ('seat7', '00000000-0000-0000-0000-0000000110c7'),
  ('seatx', '00000000-0000-0000-0000-0000000110cf');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select t.u(n), n || '@example.edu', case when n = 'seatx' then null else now() end,
       jsonb_build_object('handle', n, 'display_name', initcap(n), 'campus', 'unc', 'avatar', 'yak')
  from unnest(array['seat3','seat4','seat5','seat6','seat7','seatx']) n;
-- start from exactly one chair: chair1
update profiles set role = 'admin' where role = 'chair' and id <> t.u('chair1');
update profiles set role = 'chair' where id = t.u('chair1');
update app_config set max_chairs = 5 where id = 1;   -- a smaller limit for this test (the real value is 6)
do $$ begin
  perform t.eq((select max_chairs from app_config), 5, '0011: max_chairs set to 5 for this test');
  perform t.eq((select count(*) from profiles where role = 'chair'), 1::bigint, '0011: setup has one chair');
end $$;
:as_chair1
do $$
declare v_msg text;
begin
  perform t.throws('select step_down_chair()', 'last_chair', 'step_down_chair refused for the only chair');
  perform t.throws(format('select set_role(%L, ''chair'')', t.u('seatx')), 'not_verified', 'set_role chair: email must be confirmed');
  perform t.throws(format('select set_role(%L, ''chair'')', gen_random_uuid()), 'not_found', 'set_role chair: unknown user');
  perform set_role(t.u('seat3'), 'chair');
  perform set_role(t.u('seat4'), 'admin');
  perform set_role(t.u('seat4'), 'chair');   -- admin → chair
  perform set_role(t.u('seat5'), 'chair');
  perform set_role(t.u('seat6'), 'chair');
  perform t.eq((select count(*) from profiles where role = 'chair'), 5::bigint, 'chairs can make up to 5 chairs');
  perform t.throws(format('select set_role(%L, ''chair'')', t.u('seat7')), 'chair_limit', '6th chair → chair_limit');
  begin
    perform set_role(t.u('seat7'), 'chair');
  exception when others then v_msg := sqlerrm;
  end;
  perform t.eq(v_msg, 'chair_limit: There are already 5 YACquest Chairs.', 'chair_limit message uses max_chairs');
  perform t.eq((select role from profiles where id = t.u('seat7')), 'participant', 'refused 6th chair keeps their role');
  perform set_role(t.u('seat3'), 'chair');   -- already a chair → no-op
  perform t.pass('set_role chair on an existing chair is a no-op');
  perform t.throws(format('select set_role(%L, ''participant'')', t.u('seat3')), 'forbidden', 'chair cannot demote another chair to participant');
  perform t.throws(format('select set_role(%L, ''admin'')', t.u('seat3')), 'forbidden', 'chair cannot demote another chair to admin');
  perform t.ok((select count(*) from list_team() where role = 'chair') = 5, 'list_team shows 5 chairs');
end $$;
:as_seat3
do $$ begin
  perform t.ok(is_chair(), 'new chair has chair powers');
  perform t.throws(format('select set_role(%L, ''participant'')', t.u('chair1')), 'forbidden', 'new chair cannot demote an older chair');
  perform step_down_chair();
  perform t.ok(not is_chair() and is_admin(), 'step_down_chair: caller is now an admin');
  perform t.ok(exists (select 1 from notifications where title = 'You stepped down as YACquest Chair'), 'step_down_chair notifies the caller');
  perform t.throws('select step_down_chair()', 'forbidden', 'admin cannot step_down_chair');
  perform t.throws(format('select set_role(%L, ''chair'')', t.u('seat7')), 'forbidden', 'admin cannot make a chair');
end $$;
:as_alice
do $$ begin
  perform t.throws('select step_down_chair()', 'forbidden', 'participant cannot step_down_chair');
  perform t.throws(format('select set_role(%L, ''chair'')', t.u('alice')), 'forbidden', 'participant cannot make a chair');
end $$;
:as_anon
do $$ begin
  perform t.denied('select step_down_chair()', 'anon cannot call step_down_chair');
end $$;
:as_chair1
do $$ begin
  perform set_role(t.u('seat7'), 'chair');   -- the freed seat can be filled
  perform t.eq((select count(*) from profiles where role = 'chair'), 5::bigint, 'freed chair seat can be filled again');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from notifications where user_id = t.u('seat4') and title = 'You’re now a YACquest Chair'), 1::bigint, 'new chair notified once');
  perform t.eq((select count(*) from admin_actions where action = 'role_changed' and target_user_id = t.u('seat3')
                  and actor_id = t.u('chair1') and details = '{"from":"participant","to":"chair"}'), 1::bigint, 'log: making a chair logged once');
  perform t.eq((select count(*) from admin_actions where action = 'role_changed' and target_user_id = t.u('seat3')
                  and actor_id = t.u('seat3') and details = '{"from":"chair","to":"admin"}'), 1::bigint, 'log: step_down_chair logged once');
  perform t.eq((select count(*) from admin_actions where target_user_id = t.u('seat3')), 2::bigint, 'log: seat3 has exactly 2 entries (no double-logging, no-op not logged)');
  perform t.eq((select count(*) from admin_actions where target_user_id = t.u('seat7')), 1::bigint, 'log: refused chair_limit attempt not logged');

  -- bootstrap honours max_chairs (5 chairs now)
  insert into chair_bootstrap (email) values ('boot.one@example.edu'), ('boot.two@example.edu') on conflict do nothing;
  insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
  values ('boot.one@example.edu', now(), '{"handle":"bootone","display_name":"Boot One","campus":"unc"}');
  perform t.eq((select role from profiles where email = 'boot.one@example.edu'), 'participant', 'bootstrap: no chair seat when 5 chairs');
  update app_config set max_chairs = 6 where id = 1;
  insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
  values ('boot.two@example.edu', now(), '{"handle":"boottwo","display_name":"Boot Two","campus":"unc"}');
  perform t.eq((select role from profiles where email = 'boot.two@example.edu'), 'chair', 'bootstrap: chair when under max_chairs (6)');
  update app_config set max_chairs = 6 where id = 1;   -- back to the real value
  delete from chair_bootstrap where email in ('boot.one@example.edu', 'boot.two@example.edu');
end $$;

-- =============================================================================
-- 0013 — LAUNCH EXTRAS: sign-up email opt-in, anonymous feedback, event attendees
-- =============================================================================
\set as_optin  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000013001''; set role authenticated;'
\set as_optout 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000013002''; set role authenticated;'
:as_super
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000013001', 'optin@example.edu', now(), '{"handle":"optin13","display_name":"Optin Otto","campus":"duke"}'),
  ('00000000-0000-0000-0000-000000013002', 'optout@example.edu', now(), '{"handle":"optout13","display_name":"Optout Olive","campus":"unc","email_opt_in":false}'),
  ('00000000-0000-0000-0000-000000013003', 'optyes@example.edu', now(), '{"handle":"optyes13","display_name":"Optyes Yan","campus":"ncsu","email_opt_in":true}');
do $$ begin
  perform t.eq((select email_opt_in from profiles where handle = 'optin13'), true, '0013: sign-up without email_opt_in → opted in');
  perform t.eq((select email_opt_in from profiles where handle = 'optout13'), false, '0013: sign-up with email_opt_in false → opted out');
  perform t.eq((select email_opt_in from profiles where handle = 'optyes13'), true, '0013: sign-up with email_opt_in true → opted in');
  perform t.ok(not exists (select 1 from pg_proc where proname = 'submit_feedback' and pronargs = 2), '0013: old 2-arg submit_feedback dropped');
  perform t.eq((select count(*) from pg_proc where proname = 'list_feedback'), 1::bigint, '0013: one list_feedback');
end $$;

-- anonymous feedback
:as_optout
do $$ declare r json;
begin
  r := submit_feedback('idea', 'secret anon note about pizza', true);
  perform t.ok((r->>'id') is not null, '0013: anonymous feedback accepted');
  perform submit_feedback('bug', 'named note from olive');            -- 2-arg call still works (not anonymous)
  perform submit_feedback(p_category => 'other', p_message => 'named args note', p_anonymous => false);
  perform t.pass('0013: submit_feedback keeps 2-arg and named-arg calls');
  perform t.ok((select earned from my_badges() where id = 'voice'), '0013: anonymous sender still earns the voice badge');
  perform t.throws('select * from admin_event_attendees(gen_random_uuid())', 'forbidden', '0013: participant cannot list attendees');
end $$;
:as_super
do $$ begin
  perform t.eq((select user_id from feedback where message = 'secret anon note about pizza'), '00000000-0000-0000-0000-000000013002'::uuid, '0013: anonymous feedback still records the sender');
  perform t.eq((select anonymous from feedback where message = 'secret anon note about pizza'), true, '0013: anonymous flag stored');
  perform t.eq((select anonymous from feedback where message = 'named note from olive'), false, '0013: default not anonymous');
end $$;
:as_admin
do $$ declare r record;
begin
  select * into r from list_feedback() where message = 'secret anon note about pizza';
  perform t.ok(r.anonymous and r.display_name = 'Anonymous' and r.handle is null and r.campus is null, '0013: list_feedback hides name/handle/campus for anonymous');
  select * into r from list_feedback('new', 200) where message = 'named note from olive';
  perform t.ok(not r.anonymous and r.display_name = 'Optout Olive' and r.handle = 'optout13' and r.campus = 'unc', '0013: list_feedback shows sender when not anonymous');
end $$;
:as_super
do $$ declare rep json := public.build_weekly_report();
begin
  perform t.ok(rep->>'text' like '%[Idea] Anonymous: secret anon note about pizza%', '0013: weekly text shows Anonymous');
  perform t.ok(rep->>'text' not like '%Optout Olive (UNC): secret anon%', '0013: weekly text hides anonymous sender');
  perform t.ok(rep->>'text' like '%Optout Olive (UNC): named note from olive%', '0013: weekly text still names normal feedback');
  perform t.ok(rep->>'html' like '%Anonymous</div><div style="font-size:14px;white-space:pre-wrap;">secret anon note about pizza%', '0013: weekly html shows Anonymous');
  perform t.ok(rep->>'html' not like '%optout13%', '0013: weekly html never shows the handle');
end $$;

-- event attendees
:as_admin
do $$ begin
  perform create_event(jsonb_build_object('title','Attendance Test','campus','all','kind','active','location','Quad',
          'startsAt', now() - interval '30 minutes', 'endsAt', now() + interval '1 hour', 'password', 'herd13'));
  perform t.eq((select count(*) from admin_event_attendees((select id from events where title = 'Attendance Test'))), 0::bigint, '0013: no attendees yet');
  perform t.throws(format('select * from admin_event_attendees(%L)', gen_random_uuid()), 'not_found', '0013: attendees of unknown event');
end $$;
:as_optin
select check_in((select id from events where title = 'Attendance Test'), 'herd13') \g /dev/null
:as_optout
select check_in((select id from events where title = 'Attendance Test'), 'HERD13') \g /dev/null
:as_admin
do $$ declare r record; v_ev uuid := (select id from events where title = 'Attendance Test');
begin
  perform t.eq((select count(*) from admin_event_attendees(v_ev)), 2::bigint, '0013: admin sees 2 attendees');
  select * into r from admin_event_attendees(v_ev) limit 1;
  perform t.ok(r.user_id = '00000000-0000-0000-0000-000000013001'::uuid and r.display_name = 'Optin Otto' and r.handle = 'optin13'
               and r.campus = 'duke' and r.points = 20 and r.checked_in_at is not null, '0013: attendee row content, oldest first');
  perform t.eq((select array_agg(handle order by checked_in_at) from admin_event_attendees(v_ev)), array['optin13', 'optout13'], '0013: ordered by check-in time');
end $$;
:as_chair1
do $$ begin
  perform t.eq((select count(*) from admin_event_attendees((select id from events where title = 'Attendance Test'))), 2::bigint, '0013: chair sees attendees');
end $$;
:as_anon
do $$ begin
  perform t.denied(format('select * from admin_event_attendees(%L)', gen_random_uuid()), '0013: anon cannot call admin_event_attendees');
  perform t.denied('select submit_feedback(''idea'', ''hello there'', true)', '0013: anon cannot call submit_feedback');
end $$;

-- =============================================================================
-- 25. 0014/0016/0018 — prize goal 350: halfway 175, reaching 350 claims a spot
--     (fresh cycle, real config values; everything rolled back afterwards)
-- =============================================================================
:as_super
begin;
update app_config set prize_goal = 350, prize_count = 4, prize_value_usd = 75, tier1_points = 35, tier2_points = 20, tier3_points = 5;
update cycles set is_active = false where is_active;
insert into cycles (name, starts_at, ends_at, is_active) values ('Goal 350 test cycle', now() - interval '10 days', now() + interval '100 days', true);
update profiles set points = 0 where points <> 0;   -- as reset_cycle() does
do $$
declare ps json;
begin
  perform t.eq((select count(*) from prize_claims where cycle_id = active_cycle_id()), 0::bigint, 'goal 350: fresh cycle has no claims');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 174, 'manual', 'goal 350 test');
  perform t.ok((select not earned and progress = 174 and goal = 175 from badges_for(t.u('alice')) where id = 'halfway'), 'goal 350: halfway not earned at 174');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 1, 'manual', 'goal 350 test');
  perform t.ok((select earned and progress = 175 and goal = 175 from badges_for(t.u('alice')) where id = 'halfway'), 'goal 350: halfway earned at 175');
  perform t.ok((select not earned and progress = 175 and goal = 350 from badges_for(t.u('alice')) where id = 'legend'), 'goal 350: legend 175 of 350');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 124, 'manual', 'goal 350 test');
  perform t.ok(not ('sparkles' = any (unlocks_for(t.u('alice')))), 'goal 350: Sparkle Aura still locked at 299');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 1, 'manual', 'goal 350 test');
  perform t.ok('sparkles' = any (unlocks_for(t.u('alice'))), 'goal 350: Sparkle Aura unlocked at 300');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 49, 'manual', 'goal 350 test');
  perform t.eq((select points from profiles where id = t.u('alice')), 349, 'goal 350: alice at 349');
  perform t.eq((select count(*) from prize_claims where cycle_id = active_cycle_id()), 0::bigint, 'goal 350: 349 does not qualify');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('alice'), 1, 'manual', 'goal 350 test');
  ps := prize_status();
  perform t.eq((ps->>'goal')::int, 350, 'goal 350: prize_status goal');
  perform t.eq((ps->>'remaining')::int, 3, 'goal 350: 3 of 4 spots left');
  perform t.ok((select spot = 1 and status = 'qualified' from prize_claims
                 where cycle_id = active_cycle_id() and user_id = t.u('alice')), 'goal 350: reaching exactly 350 claims spot #1');
  perform t.ok((select earned and progress = 350 from badges_for(t.u('alice')) where id = 'legend'), 'goal 350: legend earned at 350');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'prize_qualified'
                        and body like 'You reached 350 points%'), 'goal 350: winner notified with the new goal');
  -- admin "Close to the goal": within 75 → 275+ and unclaimed
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('carol'), 275, 'manual', 'goal 350 test');
  insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('erin'), 270, 'manual', 'goal 350 test');
end $$;
:as_bob
do $$ begin
  perform t.ok((select count(*) from json_array_elements(admin_overview()->'nearGoal') x where (x->>'userId')::uuid = t.u('carol')) = 1
               and (select count(*) from json_array_elements(admin_overview()->'nearGoal') x where (x->>'userId')::uuid in (t.u('erin'), t.u('alice'))) = 0,
               'goal 350: admin nearGoal = within 75, unclaimed (carol 275 yes; erin 270 and winner alice no)');
end $$;
:as_super
rollback;

-- =============================================================================
-- 26. 0015 — yak puns: weekly report + prize alerts get a "Yak of the week" line
-- =============================================================================
:as_super
do $$ declare rep json := public.build_weekly_report(); v_pun text := public.yak_pun_of_the_week();
begin
  perform t.eq((select count(distinct public.yak_pun(i)) from generate_series(0, 37) i), 38::bigint, 'yak: 38 distinct puns (0039 removed two)');
  perform t.eq(public.yak_pun(0), 'Yak to the future!', 'yak: seed 0 is the first pun');
  perform t.eq(public.yak_pun(38), public.yak_pun(0), 'yak: seed wraps around');
  perform t.eq(public.yak_pun(-5), public.yak_pun(5), 'yak: negative seed uses |seed|');
  perform t.eq(public.yak_pun(null), public.yak_pun(0), 'yak: null seed is seed 0');
  perform t.eq(public.yak_pun(202645), 'Aim high. Yaks live at 15,000 feet.', 'yak: 202645 mod 38 = 29 (same as yakPun() in the app)');
  perform t.eq(v_pun, public.yak_pun(to_char(now() at time zone 'America/New_York', 'IYYYIW')::int), 'yak: pun of the week seeded by ISO week');
  perform t.ok(exists (select 1 from generate_series(0, 37) i where public.yak_pun(i) = v_pun), 'yak: pun of the week is from the list');
  perform t.ok(rep->>'text' like '%' || E'\n\n🐂 Yak of the week: ' || v_pun || E'\n', 'yak: weekly text ends with the pun line');
  perform t.ok(rep->>'html' like '%🐂 Yak of the week: ' || public.html_escape(v_pun) || '</p>%', 'yak: weekly html has the pun line');
  perform t.ok(rep->>'text' like '%PENDING REVIEWS:%', 'yak: weekly text otherwise unchanged (pending reviews still there)');
  perform t.ok(not exists (select 1 from email_outbox where kind = 'prize_qualified'
                            and (body_text not like '%🐂 Yak of the week: %' or body_html not like '%🐂 Yak of the week: %'))
               and exists (select 1 from email_outbox where kind = 'prize_qualified'),
               'yak: every "won a prize spot" alert has the pun line (0039: the winner-info email is kept short)');
  perform t.ok(not exists (select 1 from email_outbox where kind = 'announcement' and body_text like '%Yak of the week%'),
               'yak: announcement emails unchanged');
end $$;
:as_anon
do $$ begin
  perform t.denied('select yak_pun(1)', 'yak: anon cannot call yak_pun');
  perform t.denied('select yak_pun_of_the_week()', 'yak: anon cannot call yak_pun_of_the_week');
end $$;
:as_bob
do $$ begin
  perform t.denied('select yak_pun(1)', 'yak: authenticated cannot call internal yak_pun');
end $$;

-- =============================================================================
-- 27. 0017 — consistency: column defaults, announcement email footer names the setting
-- =============================================================================
:as_super
do $$ begin
  perform t.eq((select column_default from information_schema.columns
                 where table_schema = 'public' and table_name = 'app_config' and column_name = 'tier1_points'), '35', '0017: tier1_points default 35');
  perform t.eq((select column_default from information_schema.columns
                 where table_schema = 'public' and table_name = 'app_config' and column_name = 'max_chairs'), '6', '0017: max_chairs default 6');
  perform t.ok(exists (select 1 from email_outbox where kind = 'announcement'), '0017: announcement emails exist to check');
  -- 0032 replaced the 0017 footer: every participant email now ends with the unsubscribe footer (added per recipient).
  perform t.ok(not exists (select 1 from email_messages where kind = 'announcement' and status = 'queued'
                            and (body_text not like '%You''re getting this because you have YACquest announcement emails on.%Unsubscribe from these in one click: %&k=announcement%Manage all email choices in the app: Me → Settings%'
                                 or body_html not like '%You''re getting this because you have YACquest announcement emails on.%Unsubscribe from these in one click</a> · Manage all email choices in the app (Me → Settings)%')),
               '0032/0039: announcement emails end with “you have YACquest announcement emails on” + one-click unsubscribe (this type) + Me → Settings');
  perform t.ok(not exists (select 1 from email_outbox where kind = 'announcement' and body_text like '%Change email updates%'),
               '0017: old “Change email updates” footer is gone');
end $$;

-- =============================================================================
-- 28. 0019 — consistency pass for the 350 goal: final state + re-run safety
-- =============================================================================
:as_super
do $$ begin
  perform t.eq((select string_agg(id || '=' || rule_value, ',' order by rule_value::int) from cosmetics where rule_type = 'points'),
               'sunset=50,flower_crown=100,night_sky=200,gold_chain=250,sparkles=300', '0019: point cosmetics 50/100/200/250/300 (matches src/lib/cosmetics.ts)');
  perform t.eq((select max_chairs from app_config), 6, '0019: max_chairs 6');
  perform t.ok(position('coalesce(max_chairs, 6)' in pg_get_functiondef('public.set_role(uuid, text)'::regprocedure)) > 0
               and position(', 5)' in pg_get_functiondef('public.set_role(uuid, text)'::regprocedure)) = 0, '0019: set_role chair fallback 6');
  perform t.ok(position('coalesce(v_max, 6)' in pg_get_functiondef('public.transfer_chair(uuid)'::regprocedure)) > 0
               and position(', 5)' in pg_get_functiondef('public.transfer_chair(uuid)'::regprocedure)) = 0, '0019: transfer_chair chair fallback 6');
  perform t.ok(position('cfg.prize_goal - 75' in pg_get_functiondef('public.admin_overview()'::regprocedure)) > 0, '0019: admin nearGoal within 75 (ADMIN_NEAR_GOAL_POINTS)');
  perform t.ok(position('p_amount < -cfg.prize_goal' in pg_get_functiondef('public.adjust_points(uuid, integer, text)'::regprocedure)) > 0, '0019: manual removals down to -prize_goal');
  perform t.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                            where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ '\m(650|325)\M'),
               '0019: no public function mentions 650 or 325');
  perform t.eq((select count(*) from pg_proc where proname in ('set_role', 'transfer_chair') and has_function_privilege('anon', oid, 'execute')), 0::bigint, '0019: anon cannot run set_role / transfer_chair');
end $$;

-- Re-running 0003 and 0016 on a live database must not touch the goal or the race.
begin;
update app_config set prize_goal = 350, prize_count = 4, prize_value_usd = 75, tier1_points = 35, tier2_points = 20, tier3_points = 5;
update report_settings set near_goal_points = 75;
update cycles set is_active = false where is_active;
insert into cycles (name, starts_at, ends_at, is_active) values ('Rerun test cycle', now() - interval '10 days', now() + interval '100 days', true);
update profiles set points = 0 where points <> 0;
insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), t.u('carol'), 320, 'manual', 'rerun test');
\ir ../migrations/0003_points_and_referrals.sql
\ir ../migrations/0016_goal_300.sql
do $$ begin
  perform t.eq((select prize_goal from app_config), 350, '0019: re-running 0003 + 0016 keeps the goal at 350');
  perform t.eq((select rule_value from cosmetics where id = 'sparkles'), '300', '0019: re-running 0016 keeps Sparkle Aura at 300');
  perform t.eq((select near_goal_points from report_settings), 75, '0019: re-running 0016 keeps the close-to-the-prize range at 75');
  perform t.eq((select count(*) from prize_claims where cycle_id = active_cycle_id()), 0::bigint, '0019: re-running 0016 gives nobody at 320 a spot');
end $$;
rollback;

-- =============================================================================
-- 29. 0020 — STAFF-ONLY rewards: Hero of the Week, Council wardrobe + badges, Golden Yak
--     Own cast: hc (chair), ha + hb (admins), hp (participant).
-- =============================================================================
\set as_hc 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000020c01''; set role authenticated;'
\set as_ha 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000020a01''; set role authenticated;'
\set as_hb 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000020b01''; set role authenticated;'
\set as_hp 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000020f01''; set role authenticated;'
:as_super
insert into t.users values
  ('hc', '00000000-0000-0000-0000-000000020c01'), ('ha', '00000000-0000-0000-0000-000000020a01'),
  ('hb', '00000000-0000-0000-0000-000000020b01'), ('hp', '00000000-0000-0000-0000-000000020f01');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.u('hc'), 'hc20@example.edu', now(), '{"handle":"hc20","display_name":"Hero Chair","campus":"duke","avatar":"mage"}'),
  (t.u('ha'), 'ha20@example.edu', now(), '{"handle":"ha20","display_name":"Hero Admin A","campus":"unc","avatar":"ranger"}'),
  (t.u('hb'), 'hb20@example.edu', now(), '{"handle":"hb20","display_name":"Hero Admin B","campus":"ncsu","avatar":"knight"}'),
  (t.u('hp'), 'hp20@example.edu', now(), '{"handle":"hp20","display_name":"Plain Player","campus":"duke","avatar":"yak"}'),
  ('00000000-0000-0000-0000-000000020f02', 'gy20@example.edu', now(), '{"handle":"gy20","display_name":"Sneaky Gold","campus":"duke","avatar":"golden_yak"}');
update profiles set role = 'chair' where id = t.u('hc');
create table t.staff_items as select id from staff_cosmetics;
grant select on t.staff_items to public;
update profiles set role = 'admin' where id in (t.u('ha'), t.u('hb'));
do $$ begin
  perform t.eq((select avatar from profiles where handle = 'gy20'), 'yak', '0020: sign-up can''t pick the Golden Yak (falls back to yak)');
  perform t.ok(exists (select 1 from pg_constraint where conname = 'profiles_avatar_check' and pg_get_constraintdef(oid) like '%golden_yak%'), '0020: avatar check accepts golden_yak');
  perform t.eq((select count(*) from staff_cosmetics), 10::bigint, '0020: 10 staff cosmetics (7 Council + 3 hero)');
  perform t.eq((select string_agg(id || '=' || coalesce(rule_value::text, rule_type), ',' order by sort_order) from staff_cosmetics),
    'host_top_hat=3,gatekeeper_monocle=25,heralds_horn=5,council_chamber=staff,wizard_council_hat=grant,royal_scepter=grant,starlit_throne=grant,hero_crown=hero,hero_cape=hero,hall_of_heroes=hero',
    '0020: staff cosmetics + rules (matches src/lib/staffRewards.ts)');
  perform t.ok(not exists (select 1 from cosmetics c join staff_cosmetics s on s.id = c.id), '0020: staff items are not in the public cosmetics table');
end $$;
-- a participant: nothing staff-only, anywhere
:as_hp
do $$ begin
  perform t.ok(my_staff_rewards() is null, '0020: participant my_staff_rewards() is null');
  perform t.ok(not exists (select 1 from my_badges() b where b.id in ('gatekeeper', 'town_crier', 'event_host', 'hero_week', 'council_legend')), '0020: participant my_badges() has no Council badges');
  perform t.ok(not exists (select 1 from unnest(my_unlocks()) u join (values ('host_top_hat'),('gatekeeper_monocle'),('heralds_horn'),('council_chamber'),('wizard_council_hat'),('royal_scepter'),('starlit_throne'),('hero_crown'),('hero_cape'),('hall_of_heroes')) v(id) on v.id = u), '0020: participant my_unlocks() has no staff items');
  perform t.throws('select equip_look(''hero_crown'', null, null)', 'look', '0020: participant can''t equip the Hero''s Crown');
  perform t.throws('select equip_look(null, null, ''council_chamber'')', 'look', '0020: participant can''t equip the (free-for-staff) Council Chamber');
  perform t.throws('select update_profile(null, ''golden_yak'', null)', 'avatar', '0020: participant can''t pick the Golden Yak');
  perform t.throws('select hero_board()', 'forbidden', '0020: participant can''t see the hero board');
  perform t.throws(format('select crown_hero(%L, '''')', t.u('ha')), 'forbidden', '0020: participant can''t crown');
  perform t.throws('select clear_hero()', 'forbidden', '0020: participant can''t clear');
  perform t.throws(format('select grant_staff_reward(%L, ''royal_scepter'')', t.u('ha')), 'forbidden', '0020: participant can''t grant');
  perform t.denied('select * from staff_grants', '0020: staff_grants not readable');
  perform t.denied('select * from hero_reigns', '0020: hero_reigns not readable');
  perform t.denied('select * from staff_cosmetics', '0020: staff_cosmetics not readable');
  perform t.denied(format('select staff_stats(%L)', t.u('hp')), '0020: staff_stats internal');
  perform t.denied(format('select staff_unlocks_for(%L)', t.u('hp')), '0020: staff_unlocks_for internal');
  perform t.denied(format('select legendary_for(%L)', t.u('hp')), '0020: legendary_for internal');
end $$;
:as_anon
do $$ begin
  perform t.denied('select my_staff_rewards()', '0020: anon can''t call my_staff_rewards');
  perform t.denied('select hero_board()', '0020: anon can''t call hero_board');
  perform t.denied(format('select crown_hero(%L, '''')', gen_random_uuid()), '0020: anon can''t call crown_hero');
end $$;
-- an admin: Council basics, can't crown or grant
:as_ha
do $$ declare r json;
begin
  r := my_staff_rewards();
  perform t.ok(r is not null and not (r->>'isHero')::boolean and (r->>'heroCount')::int = 0, '0020: admin gets staff rewards (not hero yet)');
  perform t.eq((select string_agg(x->>'id', ',') from json_array_elements(r->'badges') x), 'gatekeeper,town_crier,event_host,hero_week,council_legend', '0020: Council badges in order');
  perform t.eq((select array_agg(x) from json_array_elements_text(r->'unlocks') x), array['council_chamber'], '0020: new admin has just the Council Chamber');
  perform t.throws('select equip_look(''hero_crown'', null, null)', 'locked', '0020: admin can''t wear the Hero''s Crown without being hero');
  perform t.throws('select equip_look(null, ''royal_scepter'', null)', 'locked', '0020: granted item locked until granted');
  perform t.throws('select update_profile(null, ''golden_yak'', null)', 'avatar', '0020: admin without Legend/MVP can''t pick the Golden Yak');
  perform t.throws(format('select crown_hero(%L, '''')', t.u('ha')), 'forbidden', '0020: admin can''t crown');
  perform t.throws('select clear_hero()', 'forbidden', '0020: admin can''t clear');
  perform t.throws(format('select grant_staff_reward(%L, ''royal_scepter'')', t.u('ha')), 'forbidden', '0020: admin can''t grant');
  perform t.ok((hero_board()->'current')::text = 'null', '0020: no hero yet');
  perform equip_look(null, null, 'council_chamber');
  perform t.pass('0020: admin can wear the Council Chamber');
end $$;
-- automatic unlocks at the thresholds (all-time staff work)
:as_super
insert into submissions (cycle_id, user_id, activity_id, image_path, status, reviewer_id, review_reason, reviewed_at)
  select active_cycle_id(), t.u('hp'), 'repost', 'x/' || g || '.jpg', 'rejected', t.u('ha'), 'test', now() from generate_series(1, 24) g;
insert into announcements (title, body, audience, created_by) select 'Hello ' || g, 'body', 'all', t.u('ha') from generate_series(1, 4) g;
insert into events (title, campus, kind, location, starts_at, ends_at, activity_id, attendee_count, created_by)
  select 'Hosted ' || g, 'duke', 'active', 'Quad', now() - interval '3 hours', now() - interval '2 hours', 'home_event', case when g = 3 then 4 else 5 end, t.u('ha')
    from generate_series(1, 3) g;
:as_ha
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok((select (x->>'progress')::int = 24 and not (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'gatekeeper'), '0020: Gatekeeper 24/25 not yet');
  perform t.ok((select (x->>'progress')::int = 4 and not (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'town_crier'), '0020: Town Crier 4/5 not yet');
  perform t.ok((select (x->>'progress')::int = 2 and not (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'event_host'), '0020: Event Host 2/3 (an event with 4 check-ins doesn''t count)');
  perform t.ok(not exists (select 1 from json_array_elements_text(r->'unlocks') x where x in ('gatekeeper_monocle', 'heralds_horn', 'host_top_hat')), '0020: no auto unlocks below the thresholds');
end $$;
:as_super
insert into submissions (cycle_id, user_id, activity_id, image_path, status, reviewer_id, review_reason, reviewed_at)
  values (active_cycle_id(), t.u('hp'), 'repost', 'x/25.jpg', 'approved', t.u('ha'), null, now());
insert into submissions (cycle_id, user_id, activity_id, image_path, status, reviewer_id) values (active_cycle_id(), t.u('hp'), 'repost', 'x/p.jpg', 'pending', t.u('ha'));
insert into announcements (title, body, audience, created_by) values ('Hello 5', 'body', 'all', t.u('ha'));
update events set attendee_count = 5 where title = 'Hosted 3' and created_by = t.u('ha');
:as_ha
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok((select (x->>'progress')::int = 25 and (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'gatekeeper'), '0020: Gatekeeper at 25 reviews (pending ones don''t count)');
  perform t.ok((select (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'town_crier'), '0020: Town Crier at 5 announcements');
  perform t.ok((select (x->>'progress')::int = 3 and (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'event_host'), '0020: Event Host at 3 events with 5+ check-ins');
  perform t.eq((select array_agg(x) from json_array_elements_text(r->'unlocks') x), array['host_top_hat', 'gatekeeper_monocle', 'heralds_horn', 'council_chamber'], '0020: auto unlocks at the thresholds');
  perform t.ok((select (x->>'progress')::int = 3 and not (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'council_legend'), '0020: Council Legend 3/4 before being hero');
  perform t.ok(not (r->>'legendary')::boolean, '0020: no Golden Yak before Council Legend');
  perform equip_look('host_top_hat', 'gatekeeper_monocle', 'council_chamber');
  perform t.pass('0020: admin wears earned Council items');
end $$;
-- the chair crowns heroes
:as_hc
do $$ declare b json;
begin
  perform t.throws(format('select crown_hero(%L, '''')', t.u('hp')), 'not_staff', '0020: participants can''t be crowned');
  perform t.throws(format('select crown_hero(%L, %L)', t.u('ha'), repeat('x', 121)), 'note', '0020: note max 120');
  perform t.throws('select clear_hero()', 'not_found', '0020: nothing to clear yet');
  perform crown_hero(t.u('ha'), '  ran the pickleball check-in table ');
  b := hero_board();
  perform t.ok((b->'current'->>'userId')::uuid = t.u('ha') and b->'current'->>'note' = 'ran the pickleball check-in table'
               and b->'current'->>'displayName' = 'Hero Admin A' and b->'current'->>'crownedByName' = 'Hero Chair', '0020: chair crowned ha (note trimmed)');
  perform t.ok((select (x->>'isHero')::boolean and (x->>'heroCount')::int = 1 from json_array_elements(b->'team') x where (x->>'userId')::uuid = t.u('ha')), '0020: hero_board team row shows the hero');
  perform t.ok(not exists (select 1 from json_array_elements(b->'team') x where (x->>'userId')::uuid = t.u('hp')), '0020: hero_board team lists staff only');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from notifications where user_id = t.u('ha') and kind = 'hero_crowned' and title = 'You’re Hero of the Week!' and body = 'ran the pickleball check-in table'), '0020: hero notified');
  perform t.ok(exists (select 1 from admin_actions where action = 'hero_crowned' and actor_id = t.u('hc') and target_user_id = t.u('ha') and details->>'note' = 'ran the pickleball check-in table'), '0020: crowning logged');
end $$;
:as_ha
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok((r->>'isHero')::boolean and (r->>'heroCount')::int = 1, '0020: ha is hero ×1');
  perform t.ok((select count(*) from json_array_elements_text(r->'unlocks') x where x in ('hero_crown', 'hero_cape', 'hall_of_heroes')) = 3, '0020: hero perks unlocked while reigning');
  perform t.ok((r->>'legendary')::boolean and (select (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'council_legend'), '0020: Council Legend earned → Golden Yak unlocked');
  perform equip_look('hero_crown', 'hero_cape', 'hall_of_heroes');
  perform t.pass('0020: hero wears the crown, cape and hall');
  perform t.eq((update_profile(null, 'golden_yak', null)).avatar, 'golden_yak', '0020: Council Legend can pick the Golden Yak');
  perform t.eq((select normal_avatar from profiles where id = auth.uid()), 'ranger', '0020: previous character remembered');
end $$;
-- crowning someone else moves the perks
:as_super
update profiles set accessory = 'hero_cape,sparkles' where id = t.u('ha');  -- 0042: a list; only the cape is a hero perk
:as_hc
select crown_hero(t.u('hb'), '') \g /dev/null
:as_super
do $$ begin
  perform t.ok((select hat is null and accessory = 'sparkles' and background is null from profiles where id = t.u('ha')), '0020: old hero''s crown/cape/hall taken off (0042: the rest of the list stays)');
  perform t.ok(not ('hero_crown' = any (staff_unlocks_for(t.u('ha')))) and 'hero_crown' = any (staff_unlocks_for(t.u('hb'))), '0020: perks moved to the new hero');
  perform t.eq((select count(*) from hero_reigns where ended_at is null), 1::bigint, '0020: one current hero');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('hb') and kind = 'hero_crowned' and body = 'Hero Chair crowned you at the YAC meeting. Thank you!'), '0020: default hero message');
end $$;
:as_hb
select equip_look('hero_crown', null, null) \g /dev/null
:as_hc
select crown_hero(t.u('ha'), 'again!') \g /dev/null
do $$ declare b json := hero_board();
begin
  perform t.ok((select (x->>'heroCount')::int = 2 from json_array_elements(b->'team') x where (x->>'userId')::uuid = t.u('ha')), '0020: hero count increments (×2)');
  perform t.eq((select string_agg(x->>'displayName', ',') from json_array_elements(b->'history') x), 'Hero Admin A,Hero Admin B,Hero Admin A', '0020: Hall of Heroes newest first');
  perform t.ok((select hat is null from profiles where id = t.u('hb')), '0020: hb''s crown taken off when ha is re-crowned');
  perform clear_hero();
  perform t.ok((hero_board()->'current')::text = 'null', '0020: clear_hero ends the reign');
  perform t.throws('select clear_hero()', 'not_found', '0020: clearing twice');
end $$;
:as_ha
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok(not (r->>'isHero')::boolean and (r->>'heroCount')::int = 2, '0020: after clear: not hero, count kept');
  perform t.ok((select (x->>'progress')::int = 2 and (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'hero_week'), '0020: Hero of the Week badge shows ×2');
  perform t.throws('select equip_look(''hero_crown'', null, null)', 'locked', '0020: hero items locked again after the reign');
  perform t.ok((r->>'legendary')::boolean, '0020: Council Legend (and the Golden Yak) is permanent');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from admin_actions where action = 'hero_cleared' and actor_id = t.u('hc') and target_user_id = t.u('ha')), '0020: clear logged');
end $$;
-- Council MVP + chair grants
:as_hc
do $$ begin
  perform t.throws(format('select grant_staff_reward(%L, ''council_mvp'')', t.u('hp')), 'not_staff', '0020: can''t grant to a participant');
  perform t.throws(format('select grant_staff_reward(%L, ''sparkles'')', t.u('hb')), 'reward', '0020: unknown reward');
  perform grant_staff_reward(t.u('hb'), 'council_mvp');
  perform grant_staff_reward(t.u('hb'), 'royal_scepter');
  perform t.throws(format('select grant_staff_reward(%L, ''council_mvp'')', t.u('hb')), 'already', '0020: granting twice');
  perform t.ok((select (x->>'legendary')::boolean and (x->'grants')::jsonb @> '["council_mvp","royal_scepter"]'::jsonb from json_array_elements(hero_board()->'team') x where (x->>'userId')::uuid = t.u('hb')), '0020: hero_board shows grants + legendary');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from admin_actions where action = 'staff_reward_granted' and target_user_id = t.u('hb') and details->>'reward' = 'council_mvp'), '0020: MVP grant logged');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('hb') and kind = 'staff_reward' and title = 'Council MVP: the Golden Yak is yours!'), '0020: MVP notified');
end $$;
:as_hb
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok((r->>'legendary')::boolean and not (select (x->>'earned')::boolean from json_array_elements(r->'badges') x where x->>'id' = 'council_legend'), '0020: MVP grant unlocks the Golden Yak without Council Legend');
  perform t.ok('royal_scepter' = any (array(select json_array_elements_text(r->'unlocks'))), '0020: granted item unlocked');
  perform t.eq((update_profile(null, 'golden_yak', null)).avatar, 'golden_yak', '0020: MVP can pick the Golden Yak');
  perform equip_look(null, 'royal_scepter', 'council_chamber');
end $$;
:as_hc
select crown_hero(t.u('hb'), 'MVP week') \g /dev/null
-- staff looks never reach participants
:as_hp
do $$ begin
  perform t.ok(not exists (select 1 from leaderboard(1000) l where l.avatar = 'golden_yak'
                            or l.hat in (select id from t.staff_items) or l.accessory in (select id from t.staff_items) or l.background in (select id from t.staff_items)), '0020: leaderboard never shows staff looks');
  perform t.ok(not exists (select 1 from leaderboard(1000) l join profiles p on p.id = l.user_id where p.role <> 'participant'), '0020: leaderboard lists participants only');
  perform t.ok(coalesce((monthly_shoutout()->>'userId')::uuid, gen_random_uuid()) not in (t.u('ha'), t.u('hb'), t.u('hc')), '0020: shout-out never a staff member');
  perform t.ok(not exists (select 1 from notifications n where n.kind in ('hero_crowned', 'staff_reward')), '0020: participant sees no staff notifications');
end $$;
-- back to participant: looks + Golden Yak off, reign ends, history kept
:as_hc
select set_role(t.u('hb'), 'participant') \g /dev/null
:as_super
do $$ begin
  perform t.ok((select avatar = 'knight' and hat is null and accessory is null and background is null from profiles where id = t.u('hb')), '0020: demoted → Golden Yak back to knight, staff items off');
  perform t.ok(not exists (select 1 from hero_reigns where user_id = t.u('hb') and ended_at is null), '0020: demoted hero''s reign ends');
  perform t.ok(exists (select 1 from admin_actions where action = 'hero_cleared' and target_user_id = t.u('hb') and details->>'reason' = 'role_changed'), '0020: reign end logged');
  perform t.eq((select count(*) from staff_grants where user_id = t.u('hb')), 2::bigint, '0020: grants kept');
end $$;
:as_hb
do $$ begin
  perform t.ok(my_staff_rewards() is null, '0020: demoted → no staff rewards');
  perform t.throws('select equip_look(null, ''royal_scepter'', null)', 'look', '0020: demoted → can''t equip staff items');
  perform t.throws('select update_profile(null, ''golden_yak'', null)', 'avatar', '0020: demoted → can''t pick the Golden Yak');
end $$;
:as_hc
select set_role(t.u('hb'), 'admin') \g /dev/null
:as_hb
do $$ declare r json := my_staff_rewards();
begin
  perform t.ok((r->>'legendary')::boolean and (r->>'heroCount')::int = 2 and 'royal_scepter' = any (array(select json_array_elements_text(r->'unlocks'))), '0020: staff again → everything is back');
end $$;
-- 0021: Council team board (staff only, view-only)
:as_hc
select crown_hero(t.u('hb'), 'board test') \g /dev/null
:as_hb
select equip_look(null, 'royal_scepter', null) \g /dev/null
:as_hp
do $$ begin
  perform t.throws('select council_board()', 'forbidden', '0021: participant can''t read the Council board');
end $$;
:as_anon
do $$ begin
  perform t.denied('select council_board()', '0021: anon can''t call council_board');
end $$;
:as_ha
do $$ declare b json := council_board(); r json; v_first text; v_chairs_before_admins boolean;
begin
  perform t.ok(not exists (select 1 from json_array_elements(b) x join profiles p on p.id = (x->>'userId')::uuid where p.role = 'participant'), '0021: staff only on the board');
  perform t.eq((b->0->>'userId')::uuid, t.u('hb'), '0021: reigning hero first');
  perform t.ok(not exists (
      select 1 from json_array_elements(b) with ordinality a(x, i), json_array_elements(b) with ordinality c(y, j)
       where a.i > 1 and c.j > a.i and a.x->>'role' = 'admin' and c.y->>'role' = 'chair'), '0021: then chairs before admins');
  select x into r from json_array_elements(b) x where (x->>'userId')::uuid = t.u('ha');
  perform t.eq((select string_agg(y->>'id', ',') from json_array_elements(r->'badges') y), 'gatekeeper,town_crier,event_host,hero_week,council_legend', '0021: badges in order');
  perform t.ok((select (y->>'progress')::int = 25 and (y->>'earned')::boolean from json_array_elements(r->'badges') y where y->>'id' = 'gatekeeper'), '0021: Gatekeeper 25/25');
  perform t.ok((select (y->>'progress')::int = 2 from json_array_elements(r->'badges') y where y->>'id' = 'hero_week'), '0021: hero ×2');
  perform t.eq((r->>'unlockCount')::int, 4, '0021: ha has 4 Council items (top hat, monocle, horn, chamber)');
  perform t.ok((r->>'legendary')::boolean and not (r->>'isHero')::boolean and r->>'avatar' = 'golden_yak' and r->>'role' = 'admin', '0021: legendary, look and role');
  select x into r from json_array_elements(b) x where (x->>'userId')::uuid = t.u('hb');
  perform t.ok((r->>'isHero')::boolean and (r->>'unlockCount')::int = 5 and r->>'accessory' = 'royal_scepter', '0021: hb hero with 5 items (chamber, scepter, 3 perks) and look');
end $$;

-- tidy: nobody stays a Golden Yak (0007 re-runs would refuse it)
:as_super
update profiles set avatar = coalesce(normal_avatar, 'yak') where avatar = 'golden_yak';
do $$ begin
  perform t.eq((select count(*) from profiles where avatar = 'golden_yak'), 0::bigint, '0020: test leaves no Golden Yak behind');
end $$;

-- =============================================================================
-- 26. 0022 — Event RSVPs, monthly check-in streaks, Hot Streak badge, my_recap
--     (fresh cycle; everything rolled back afterwards)
-- =============================================================================
:as_super
create function t.at22(k int, h int) returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/New_York') + make_interval(months => k, hours => h))
         at time zone 'America/New_York';
$$;
-- a check-in ledger row k months from now (k = 0 → this month)
create function t.ci(p_user text, k int, p_cycle uuid default null) returns void language sql as $$
  insert into public.ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at)
  values (coalesce(p_cycle, public.active_cycle_id()), t.u(p_user), 20, 'checkin', 'home_event', gen_random_uuid()::text, 'streak test', t.at22(k, 30));
$$;
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('carol'), t.u('erin'), t.u('dave')) and role <> 'participant';
update cycles set is_active = false where is_active;
insert into cycles (name, starts_at, ends_at, is_active) values ('RSVP test cycle', now() - interval '200 days', now() + interval '30 days', true);
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000022e1', active_cycle_id(), 'RSVP Mixer',     'duke', 'active', 'Quad', now() + interval '2 days', now() + interval '2 days 2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000022e2', active_cycle_id(), 'Started Social', 'unc',  'active', 'Pit',  now() - interval '1 hour', now() + interval '1 hour', 'home_event'),
  ('00000000-0000-0000-0000-0000000022e3', active_cycle_id(), 'Past Panel',     'ncsu', 'active', 'Hall', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000022e4', (select id from cycles where not is_active order by starts_at limit 1), 'Old cycle event', 'duke', 'active', 'X', now() + interval '1 day', now() + interval '1 day 1 hour', 'home_event'),
  ('00000000-0000-0000-0000-0000000022e5', active_cycle_id(), 'Soon <Social>',  'unc',  'active', 'Pit',  now() + interval '3 days', now() + interval '3 days 2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000022e6', active_cycle_id(), 'Far Gala',       'all',  'high_impact', 'Durham', now() + interval '10 days', now() + interval '10 days 3 hours', 'cross_campus_event');
-- the past event: alice + carol RSVP'd before it started; only alice came
insert into event_rsvps (event_id, user_id, created_at) values
  ('00000000-0000-0000-0000-0000000022e3', t.u('alice'), now() - interval '5 days'),
  ('00000000-0000-0000-0000-0000000022e3', t.u('carol'), now() - interval '4 days');
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at)
values (active_cycle_id(), t.u('alice'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000022e3', 'Checked in: Past Panel', now() - interval '3 days');

:as_alice
do $$ declare r json; s json;
begin
  r := set_rsvp('00000000-0000-0000-0000-0000000022e1', true);
  perform t.ok((r->>'going')::boolean and (r->>'goingCount')::int = 1 and (r->>'eventId')::uuid = '00000000-0000-0000-0000-0000000022e1', '0022: RSVP on → going, count 1');
  r := set_rsvp('00000000-0000-0000-0000-0000000022e1', true);
  perform t.eq((r->>'goingCount')::int, 1, '0022: RSVP twice is idempotent');
  perform t.throws('select set_rsvp(''00000000-0000-0000-0000-0000000022e2'', true)', 'closed', '0022: can''t RSVP after the event starts');
  perform t.throws('select set_rsvp(''00000000-0000-0000-0000-0000000022e2'', false)', 'closed', '0022: can''t un-RSVP after the event starts either');
  perform t.throws('select set_rsvp(''00000000-0000-0000-0000-0000000022e4'', true)', 'not_found', '0022: other cycle''s event');
  perform t.throws(format('select set_rsvp(%L, true)', gen_random_uuid()), 'not_found', '0022: unknown event');
  perform t.throws('select set_rsvp(''00000000-0000-0000-0000-0000000022e1'', null)', 'going', '0022: going is required');
  perform t.throws('select * from admin_event_rsvps(''00000000-0000-0000-0000-0000000022e1'')', 'forbidden', '0022: participant can''t see who''s going');
  perform t.throws('select * from admin_event_rsvp_counts()', 'forbidden', '0022: participant can''t read RSVP counts per person');
  s := event_rsvp_summary();
  perform t.eq(json_array_length(s), 5, '0022: summary lists the active cycle''s events only');
  perform t.ok((select (x->>'myRsvp')::boolean and (x->>'goingCount')::int = 1 from json_array_elements(s) x where x->>'eventId' = '00000000-0000-0000-0000-0000000022e1'), '0022: summary: my RSVP + count');
  perform t.ok((select not (x->>'myRsvp')::boolean and (x->>'goingCount')::int = 0 from json_array_elements(s) x where x->>'eventId' = '00000000-0000-0000-0000-0000000022e5'), '0022: summary: not going, 0');
  perform t.eq((select count(*) from event_rsvps), 2::bigint, '0022: participant reads only their own RSVPs (RLS)');
  perform t.denied(format('insert into event_rsvps (event_id, user_id) values (%L, %L)', '00000000-0000-0000-0000-0000000022e5', auth.uid()), '0022: no direct inserts');
  perform t.denied('delete from event_rsvps', '0022: no direct deletes');
end $$;
:as_carol
do $$ declare r json;
begin
  r := set_rsvp('00000000-0000-0000-0000-0000000022e1', true);
  perform t.eq((r->>'goingCount')::int, 2, '0022: second person → 2 going');
  perform t.eq((select count(*) from event_rsvps where user_id = t.u('alice')), 0::bigint, '0022: can''t read someone else''s RSVPs');
  r := set_rsvp('00000000-0000-0000-0000-0000000022e1', false);
  perform t.ok(not (r->>'going')::boolean and (r->>'goingCount')::int = 1, '0022: toggle off → 1 going');
  perform t.ok((select not (x->>'myRsvp')::boolean and (x->>'goingCount')::int = 1 from json_array_elements(event_rsvp_summary()) x where x->>'eventId' = '00000000-0000-0000-0000-0000000022e1'), '0022: summary after toggle off');
end $$;
:as_anon
do $$ begin
  perform t.denied('select set_rsvp(''00000000-0000-0000-0000-0000000022e1'', true)', '0022: anon can''t RSVP');
  perform t.denied('select event_rsvp_summary()', '0022: anon can''t read RSVP counts');
  perform t.denied('select my_recap()', '0022: anon can''t call my_recap');
  perform t.denied('select my_streak()', '0022: anon can''t call my_streak');
end $$;
:as_chair1
do $$ declare rep json; n int;
begin
  perform t.eq((select string_agg(handle || ':' || email || ':' || checked_in, ',') from admin_event_rsvps('00000000-0000-0000-0000-0000000022e1')),
               'alice:alice@example.edu:false', '0022: staff see who''s going (name, email, not checked in yet)');
  perform t.eq((select string_agg(handle || ':' || checked_in, ',' order by rsvp_at) from admin_event_rsvps('00000000-0000-0000-0000-0000000022e3')),
               'alice:true,carol:false', '0022: past event: who came ✓, oldest RSVP first');
  perform t.ok((select going = 2 and going_came = 1 from admin_event_rsvp_counts() where event_id = '00000000-0000-0000-0000-0000000022e3'), '0022: counts: 2 going, 1 came (1 RSVP''d but didn''t come)');
  perform t.throws(format('select * from admin_event_rsvps(%L)', gen_random_uuid()), 'not_found', '0022: admin_event_rsvps unknown event');
  perform t.eq((set_rsvp('00000000-0000-0000-0000-0000000022e1', true)->>'goingCount')::int, 2, '0022: staff can RSVP too');
  perform t.denied('select * from checkin_streak(auth.uid())', '0022: checkin_streak is internal');
  rep := weekly_report_preview();
  perform t.ok(rep->>'text' like '%FEEDBACK (last 7 days)%📅 NEXT 7 DAYS (RSVPs): RSVP Mixer (% · 2 going; Soon <Social> (% · 0 going%THIS WEEK (since Monday)%', '0022: weekly email: next-7-days RSVP line (text, before This week)');
  perform t.ok(rep->>'text' not like '%Far Gala%' and rep->>'text' not like '%Started Social%' and rep->>'text' not like '%Old cycle event%', '0022: weekly line: only events starting in the next 7 days');
  perform t.ok(rep->>'html' like '%Next 7 days (RSVPs):</b> <b>RSVP Mixer</b> (%) · 2 going; <b>Soon &lt;Social&gt;</b>%', '0022: weekly line in HTML (escaped)');
  perform t.ok(rep->>'text' like '%🐂 Yak of the week:%', '0022: rest of the weekly report unchanged (yak footer)');
end $$;

-- Streaks: months are America/New_York calendar months of the active cycle
:as_super
select t.ci('erin', -4), t.ci('erin', -3), t.ci('erin', -1) \g /dev/null
-- don't count: a manual award this month, and a check-in from another cycle this month
insert into ledger (cycle_id, user_id, amount, source, reason, created_at) values (active_cycle_id(), t.u('erin'), 5, 'manual', 'not a check-in', t.at22(0, 30));
select t.ci('erin', 0, (select id from cycles where not is_active order by starts_at limit 1)) \g /dev/null
:as_erin
do $$ declare s json;
begin
  s := my_streak();
  perform t.ok((s->>'current')::int = 1 and (s->>'best')::int = 2 and not (s->>'checkedInThisMonth')::boolean,
               '0022: streak: gap resets; no check-in this month yet → current counts through last month (1), best 2');
  perform t.ok((select not earned and progress = 2 and goal = 3 from my_badges() where id = 'hot_streak'), '0022: hot_streak 2/3');
end $$;
:as_super
select t.ci('erin', 0) \g /dev/null
:as_erin
do $$ declare s json;
begin
  s := my_streak();
  perform t.ok((s->>'current')::int = 2 and (s->>'best')::int = 2 and (s->>'checkedInThisMonth')::boolean, '0022: streak: checked in this month → 2, this month true');
end $$;
:as_super
select t.ci('erin', -2), t.ci('erin', -2) \g /dev/null
:as_erin
do $$ declare s json; r json;
begin
  s := my_streak();
  perform t.ok((s->>'current')::int = 5 and (s->>'best')::int = 5, '0022: filling the gap → 5 months in a row (two check-ins in one month count once)');
  perform t.ok((select earned and progress = 3 and goal = 3 from my_badges() where id = 'hot_streak'), '0022: Hot Streak earned (progress capped at 3)');
  r := my_recap();
  perform t.ok((r->>'currentStreak')::int = 5 and (r->>'bestStreak')::int = 5, '0022: recap streaks');
  perform t.eq((r->>'eventsAttended')::int, 6, '0022: recap: events attended this cycle (other cycle ignored)');
  perform t.ok((r->'earnedBadgeIds')::jsonb ? 'hot_streak' and (r->>'badgesEarned')::int = jsonb_array_length((r->'earnedBadgeIds')::jsonb), '0022: recap badges include Hot Streak');
end $$;
:as_super
select t.ci('dave', -3) \g /dev/null
:as_dave
do $$ declare s json;
begin
  s := my_streak();
  perform t.ok((s->>'current')::int = 0 and (s->>'best')::int = 1 and not (s->>'checkedInThisMonth')::boolean, '0022: streak: last check-in 3 months ago → current 0, best 1');
end $$;

-- my_recap: own stats only, participant vs staff
:as_super
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000022a0', 'newbie22@example.edu', now(), '{"handle":"newbie22","display_name":"Newbie","campus":"unc","avatar":"unicorn"}');
\set as_newbie22 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000022a0''; set role authenticated;'
:as_alice
do $$ declare r json; d json := dashboard_stats();
begin
  r := my_recap();
  perform t.ok(r->>'displayName' = (select display_name from profiles where id = t.u('alice')) and r->>'handle' = 'alice' and r->>'campus' = 'duke' and r->>'role' = 'participant', '0022: recap is the caller''s own');
  perform t.eq((r->>'points')::int, (select points from profiles where id = auth.uid()), '0022: recap points = profile points');
  perform t.ok((r->>'rankOverall')::int = (d->>'rankOverall')::int and (r->>'rankCampus')::int = (d->>'rankCampus')::int, '0022: recap ranks match the dashboard');
  perform t.ok((r->>'participants')::int = (d->>'participants')::int and (r->>'campusParticipants')::int between 1 and (r->>'participants')::int - 1, '0022: recap participant counts');
  perform t.ok(not ((r)::jsonb ? 'councilBadges'), '0022: participant recap has no staff info');
  perform t.ok((r->>'eventsAttended')::int = 1 and (r->>'badgeTotal')::int = 17 and (r->>'badgesEarned')::int = (select count(*) from my_badges() where earned), '0022: recap events + badges (0033: 16 core + Early Bird row; the app shows x / 16)');
  perform t.ok(r->>'cycleName' = 'RSVP test cycle' and (r->>'monthWins')::int >= 0, '0022: recap cycle + month wins');
  perform t.eq((select count(*) from pg_proc where proname = 'my_recap' and pronamespace = 'public'::regnamespace and pronargs = 0), 1::bigint, '0022: my_recap takes no user argument');
  perform t.eq((select count(*) from pg_proc where proname = 'my_recap' and pronamespace = 'public'::regnamespace), 1::bigint, '0022: no other my_recap overload (can''t read someone else''s)');
end $$;
:as_newbie22
do $$ declare r json;
begin
  r := my_recap();
  perform t.ok((r->>'points')::int = 0 and (r->>'badgesEarned')::int = 0 and (r->>'eventsAttended')::int = 0
               and (r->>'bestStreak')::int = 0 and (r->>'currentStreak')::int = 0 and json_array_length(r->'earnedBadgeIds') = 0
               and (r->>'rankOverall')::int >= 1, '0022: brand-new user recap works (all zeros)');
  perform t.ok((my_streak()->>'best')::int = 0, '0022: brand-new user streak 0');
end $$;
:as_chair1
do $$ declare r json := my_recap();
begin
  perform t.ok(r->>'role' = 'chair' and (r)::jsonb ? 'councilBadges' and (r->>'councilBadges')::int >= 0, '0022: staff recap shows Council badges');
  perform t.ok(not ((r)::jsonb ? 'rankOverall') and not ((r)::jsonb ? 'rankCampus'), '0022: staff recap has no rank');
end $$;
:as_super
rollback;
drop function t.ci(text, int, uuid);
drop function t.at22(int, int);

-- =============================================================================
-- 27. 0023 — the chair role reads "YACquest Chair" in server messages; error codes unchanged
--     (everything rolled back afterwards)
-- =============================================================================
:as_super
begin;
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'participant' where id = t.u('alice');
:as_admin
do $$ declare v_msg text;
begin
  begin
    perform clear_hero();
  exception when others then v_msg := sqlerrm;
  end;
  perform t.eq(v_msg, 'forbidden: Only a YACquest Chair can do that.', '0023: chair-only call by an admin → forbidden + "YACquest Chair"');
  perform t.ok(split_part(v_msg, ':', 1) = 'forbidden' and v_msg like '%YACquest Chair%', '0023: code kept, message names the YACquest Chair');
  v_msg := null;
  begin
    perform step_down_chair();
  exception when others then v_msg := sqlerrm;
  end;
  perform t.eq(v_msg, 'forbidden: Only a YACquest Chair can do that.', '0023: step_down_chair by an admin → same forbidden message');
end $$;
:as_alice
do $$ declare v_msg text;
begin
  begin
    perform * from admin_event_rsvps(gen_random_uuid());
  exception when others then v_msg := sqlerrm;
  end;
  perform t.eq(v_msg, 'forbidden: Only admins and YACquest Chairs can see who’s going.', '0023: participant RSVP list → forbidden + "YACquest Chairs"');
end $$;
:as_super
do $$
begin
  perform t.eq((select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~* 'YAC chair'), 0::bigint,
               '0023: no public function still says "YAC chair"');
end $$;
rollback;

-- =============================================================================
-- 28. 0024 — RSVP reminders (fixed dates) + quick game-win award (everything rolled back afterwards)
-- =============================================================================
:as_super
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('carol'), t.u('erin'), t.u('bob'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set email_opt_in = true  where id in (t.u('alice'), t.u('carol'), t.u('chair1'), t.u('bob'));
update profiles set email_opt_in = false where id = t.u('erin');
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000024e1', active_cycle_id(), 'Pickleball', 'duke', 'active', 'Wilson Courts', '2030-03-14 14:00-04', '2030-03-14 16:00-04', 'home_event'),
  ('00000000-0000-0000-0000-0000000024e2', active_cycle_id(), 'Late Gala',  'all',  'high_impact', 'Durham', '2030-03-14 15:30-04', '2030-03-14 18:00-04', 'cross_campus_event'),
  ('00000000-0000-0000-0000-0000000024e3', active_cycle_id(), 'Started Mixer', 'unc', 'active', 'Pit', '2030-03-14 12:30-04', '2030-03-14 14:30-04', 'home_event'),
  ('00000000-0000-0000-0000-0000000024e4', active_cycle_id(), 'Gone Social', 'unc', 'active', 'Pit', '2030-03-14 15:40-04', '2030-03-14 17:00-04', 'home_event');
insert into event_rsvps (event_id, user_id) values
  ('00000000-0000-0000-0000-0000000024e1', t.u('alice')),
  ('00000000-0000-0000-0000-0000000024e1', t.u('carol')),
  ('00000000-0000-0000-0000-0000000024e1', t.u('chair1')),
  ('00000000-0000-0000-0000-0000000024e1', t.u('erin')),
  ('00000000-0000-0000-0000-0000000024e2', t.u('alice')),
  ('00000000-0000-0000-0000-0000000024e3', t.u('alice')),
  ('00000000-0000-0000-0000-0000000024e4', t.u('bob'));
-- carol already checked in to Pickleball (check-in opens 30 min early)
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
values (active_cycle_id(), t.u('carol'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000024e1', 'Checked in: Pickleball');

:as_alice
do $$ begin
  perform t.denied('select queue_event_reminders(''2030-03-14 13:00-04'')', '0024: participants can''t run the reminder job');
end $$;
:as_admin
do $$ begin
  perform t.denied('select queue_event_reminders()', '0024: admins can''t run the reminder job either');
end $$;
:as_service
do $$ begin
  perform t.eq(queue_event_reminders('2030-03-14 11:00-04'), 0, '0024: 90+ min before every event → too early, nothing queued');
  perform t.eq(queue_event_reminders('2030-03-14 13:00-04'), 3, '0024: 1 h before → alice, erin and the chair (staff included); not carol (checked in)');
  perform t.eq(queue_event_reminders('2030-03-14 13:00-04'), 0, '0024: same run again → no duplicates');
  perform t.eq(queue_event_reminders('2030-03-14 13:10-04'), 0, '0024: 10 minutes later → still no duplicates');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from event_reminders_sent where event_id = '00000000-0000-0000-0000-0000000024e1'), 3::bigint, '0024: 3 reminders recorded for Pickleball');
  perform t.eq((select count(*) from notifications where kind = 'event_reminder' and user_id = t.u('alice')), 1::bigint, '0024: alice: one reminder notification');
  perform t.ok((select title = '⏰ Starts in 1 hour: Pickleball at Wilson Courts'
                       and body = 'Pickleball starts at 2:00 PM at Wilson Courts. Check in at the event to earn 20 points.'
                  from notifications where kind = 'event_reminder' and user_id = t.u('alice')), '0024: reminder title + body (Eastern time, event points)');
  perform t.eq((select count(*) from notifications where kind = 'event_reminder' and user_id = t.u('carol')), 0::bigint, '0024: carol checked in → no reminder');
  perform t.eq((select count(*) from notifications where kind = 'event_reminder' and user_id = t.u('chair1')), 1::bigint, '0024: staff who RSVP''d get one too');
  perform t.eq((select count(*) from email_outbox where kind = 'event_reminder'), 2::bigint, '0024: emails only for alice + chair (erin has email updates off)');
  perform t.ok((select to_emails = array['alice@example.edu'] and subject = 'Reminder: Pickleball starts at 2:00 PM ET' and body_text like 'Pickleball starts at 2:00 PM ET.%'
                       and body_text like '%Where: Wilson Courts%' and body_text like '%Check in at the event to earn 20 points.%'
                       and body_text not ilike '%yak%' and body_html like '%Wilson Courts%' and status = 'pending'
                  from email_outbox where kind = 'event_reminder' and dedupe_key = 'reminder:00000000-0000-0000-0000-0000000024e1:' || t.u('alice')),
               '0024: reminder email: subject, location, points, no yak pun');
  perform t.eq((select count(*) from notifications where kind = 'event_reminder' and body like 'Started Mixer%'), 0::bigint, '0024: an event that already started gets no reminder');
end $$;
-- a deleted event gets nothing (its RSVPs go with it)
delete from events where id = '00000000-0000-0000-0000-0000000024e4';
:as_service
do $$ begin
  perform t.eq(queue_event_reminders('2030-03-14 14:25-04'), 1, '0024: Late Gala 65 min ahead → alice; deleted event skipped');
end $$;
:as_super
do $$ begin
  perform t.eq((select title || ' | ' || body from notifications where kind = 'event_reminder' and user_id = t.u('alice') and title like '%Late Gala%'),
               '⏰ Starts in 1 hour: Late Gala at Durham | Late Gala starts at 3:30 PM at Durham. Check in at the event to earn ' || tier_points(1) || ' points.',
               '0024: high-impact event → Tier 1 points in the reminder');
  perform t.eq((select count(*) from notifications where kind = 'event_reminder' and user_id = t.u('bob')), 0::bigint, '0024: no reminder for a deleted event');
end $$;
-- short notice: an event made 20 minutes ahead says "in 20 min"
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000024e5', active_cycle_id(), 'Pop-up Trivia', 'duke', 'active', 'Bryan Center', '2030-03-15 19:20-04', '2030-03-15 20:00-04', 'home_event');
insert into event_rsvps (event_id, user_id) values ('00000000-0000-0000-0000-0000000024e5', t.u('bob'));
:as_service
do $$ begin
  perform t.eq(queue_event_reminders('2030-03-15 19:00-04'), 1, '0024: short-notice event reminded once');
end $$;
:as_super
do $$ begin
  perform t.eq((select title from notifications where kind = 'event_reminder' and user_id = t.u('bob')), '⏰ Starts in 20 min: Pop-up Trivia at Bryan Center', '0024: short notice → "in 20 min"');
end $$;
-- the send-emails run (enqueue_weekly_report_if_due, every 10 min) queues reminders on its own
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000024e6', active_cycle_id(), 'Cron Social', 'duke', 'active', 'Quad', now() + interval '55 minutes', now() + interval '2 hours', 'home_event');
insert into event_rsvps (event_id, user_id) values ('00000000-0000-0000-0000-0000000024e6', t.u('erin'));
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.ok(exists (select 1 from event_reminders_sent where event_id = '00000000-0000-0000-0000-0000000024e6' and user_id = t.u('erin')), '0024: the every-10-minutes send-emails call queues reminders (no new cron)');
  perform t.ok(position('queue_event_reminders' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0, '0024: enqueue_weekly_report_if_due calls queue_event_reminders');
end $$;

-- award_game_win
:as_alice
do $$ begin
  perform t.throws('select award_game_win(''00000000-0000-0000-0000-0000000024e1'', ''00000000-0000-0000-0000-000000000ca0'')', 'forbidden', '0024: participants can''t award a game win');
end $$;
:as_anon
do $$ begin
  perform t.denied('select award_game_win(''00000000-0000-0000-0000-0000000024e1'', ''00000000-0000-0000-0000-000000000ca0'')', '0024: anon can''t call award_game_win');
end $$;
:as_admin
do $$ declare r json; v_before int := (select points from profiles where id = t.u('carol'));
begin
  perform t.throws(format('select award_game_win(%L, %L)', '00000000-0000-0000-0000-0000000024e1', t.u('alice')), 'not_checked_in', '0024: game win needs a check-in at that event');
  perform t.throws(format('select award_game_win(%L, %L)', gen_random_uuid(), t.u('carol')), 'not_found', '0024: unknown event');
  perform t.throws(format('select award_game_win(%L, %L)', '00000000-0000-0000-0000-0000000024e1', gen_random_uuid()), 'not_found', '0024: unknown person');
  r := award_game_win('00000000-0000-0000-0000-0000000024e1', t.u('carol'));
  perform t.eq((r->>'points')::int, 20, '0024: game win = Tier 2 points');
  perform t.eq((select points from profiles where id = t.u('carol')), v_before + 20, '0024: points added');
  perform t.throws(format('select award_game_win(%L, %L, %L)', '00000000-0000-0000-0000-0000000024e1', t.u('carol'), 'again'), 'duplicate', '0024: no second game win for the same event');
  perform t.throws(format('select award_game_win(%L, %L, %L)', '00000000-0000-0000-0000-0000000024e1', t.u('carol'), repeat('x', 121)), 'note', '0024: note max 120');
end $$;
:as_super
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
values (active_cycle_id(), t.u('erin'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000024e1', 'Checked in: Pickleball');
:as_chair1
do $$ begin
  perform t.eq((award_game_win('00000000-0000-0000-0000-0000000024e1', t.u('erin'), '  Cornhole champ ')->>'points')::int, 20, '0024: chairs can award too, with a custom note');
end $$;
:as_super
do $$ begin
  perform t.ok((select created_by = t.u('admin') and amount = 20 and source = 'manual' and activity_id = 'game_win'
                       and reason = 'Win a Game or Competition: Won a game at Pickleball'
                  from ledger where user_id = t.u('carol') and activity_id = 'game_win' and ref_id = '00000000-0000-0000-0000-0000000024e1'),
               '0024: ledger row: manual game_win, ref = event, default note');
  perform t.ok(exists (select 1 from ledger where user_id = t.u('erin') and activity_id = 'game_win' and reason = 'Win a Game or Competition: Cornhole champ'), '0024: custom note trimmed into the reason');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_added' and actor_id = t.u('admin') and target_user_id = t.u('carol')
                        and details->>'activityId' = 'game_win' and (details->>'amount')::int = 20), '0024: logged in the admin action log');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('carol') and kind = 'points_adjusted'
                        and title = '+20 pts — Win a Game or Competition' and body = 'Won a game at Pickleball'), '0024: winner notified');
  perform t.ok(exists (select 1 from pg_indexes where indexname = 'ledger_one_game_win'), '0024: unique index guards (person, event)');
end $$;
rollback;

-- =============================================================================
-- 29. 0025 — admin tools: bulk approve, stats, exports, templates, staff notes, undo
--     Fixed dates: a fresh test cycle from Mon 2030-01-07; admin_stats(p_now = 2030-01-25).
--     Everything is rolled back afterwards.
-- =============================================================================
:as_super
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('carol'), t.u('erin'), t.u('bob'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id in (t.u('chair1'), t.u('chair2'));
update app_config set prize_goal = 350 where id = 1;
update cycles set is_active = false where is_active;
insert into cycles (id, name, starts_at, ends_at, is_active) values
  ('00000000-0000-0000-0000-000000025c00', 'Test 2030', '2030-01-07 00:00-05', '2030-06-30 00:00-04', true);
update profiles set points = 0 where points <> 0;   -- as reset_cycle() does
-- three sign-ups during the cycle (weeks of Jan 7, Jan 7, Jan 21) + a staff member who must not count
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000025a01', 'stat1@example.edu', now(), '{"handle":"stat1","display_name":"Stat One","campus":"duke","avatar":"yak"}'),
  ('00000000-0000-0000-0000-000000025a02', 'stat2@example.edu', now(), '{"handle":"stat2","display_name":"Stat Two","campus":"unc","avatar":"yak"}'),
  ('00000000-0000-0000-0000-000000025a03', 'stat3@example.edu', now(), '{"handle":"stat3","display_name":"Stat Three","campus":"ncsu","avatar":"yak"}');
update profiles set created_at = '2030-01-08 10:00-05' where id = '00000000-0000-0000-0000-000000025a01';
update profiles set created_at = '2030-01-13 23:30-05' where id = '00000000-0000-0000-0000-000000025a02';  -- Sunday night Eastern = still week of Jan 7
update profiles set created_at = '2030-01-22 10:00-05' where id = '00000000-0000-0000-0000-000000025a03';
update profiles set created_at = '2030-01-09 10:00-05' where id = t.u('chair2');
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-000000025e01', active_cycle_id(), 'Stats Mixer', 'duke', 'active', 'Quad', '2030-01-10 18:00-05', '2030-01-10 20:00-05', 'home_event'),
  ('00000000-0000-0000-0000-000000025e02', active_cycle_id(), 'Future Gala', 'all', 'high_impact', 'Durham', '2030-01-30 18:00-05', '2030-01-30 20:00-05', 'cross_campus_event');
insert into event_rsvps (event_id, user_id) values
  ('00000000-0000-0000-0000-000000025e01', t.u('alice')),
  ('00000000-0000-0000-0000-000000025e01', t.u('bob')),
  ('00000000-0000-0000-0000-000000025e01', t.u('chair1')),     -- staff: not counted
  ('00000000-0000-0000-0000-000000025e02', t.u('alice'));
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at) values
  (active_cycle_id(), t.u('alice'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-000000025e01', 'Checked in: Stats Mixer', '2030-01-10 18:30-05'),
  (active_cycle_id(), t.u('carol'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-000000025e01', 'Checked in: Stats Mixer', '2030-01-10 18:40-05'),
  (active_cycle_id(), t.u('admin'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-000000025e01', 'Checked in: Stats Mixer', '2030-01-10 18:50-05'),
  (active_cycle_id(), t.u('alice'),  5, 'submission', 'poll', '00000000-0000-0000-0000-000000025f99', 'Approved: Vote in a Community Poll', '2030-01-12 10:00-05'),
  (active_cycle_id(), t.u('alice'), 40, 'manual', 'annual_fund', null, 'Give to the Annual Fund', '2030-01-15 10:00-05'),
  (active_cycle_id(), t.u('alice'), 40, 'manual', null, null, 'Volunteer table', '2030-01-16 10:00-05'),
  (active_cycle_id(), t.u('carol'), 40, 'referral', 'bring_new_alum', 'ref-25-carol', 'Brought a friend', '2030-01-17 10:00-05'),
  (active_cycle_id(), t.u('bob'),   40, 'manual', null, null, 'Early bird', '2029-12-20 10:00-05'),
  (active_cycle_id(), t.u('bob'),  -10, 'manual', null, null, 'Fix', '2029-12-21 10:00-05');

-- ---- admin_stats: staff only ----
:as_alice
do $$ begin
  perform t.throws('select admin_stats()', 'forbidden', '0025: participants can''t read stats');
  perform t.throws('select admin_participants_export()', 'forbidden', '0025: participants can''t export participants');
  perform t.throws('select admin_event_checkins(''00000000-0000-0000-0000-000000025e01'')', 'forbidden', '0025: participants can''t read check-ins');
end $$;
:as_anon
do $$ begin
  perform t.denied('select admin_stats()', '0025: anon can''t call admin_stats');
  perform t.denied('select review_submissions_bulk(array[]::uuid[])', '0025: anon can''t call review_submissions_bulk');
  perform t.denied('select undo_points_change(1)', '0025: anon can''t call undo_points_change');
  perform t.denied('select list_player_notes(''00000000-0000-0000-0000-0000000000a1'')', '0025: anon can''t list notes');
end $$;
:as_admin
do $$
declare s jsonb := admin_stats('2030-01-25 12:00-05')::jsonb;
        c jsonb;
begin
  perform t.eq((s->>'goal')::int, 350, '0025 stats: goal');
  perform t.eq(s->'cycle'->>'name', 'Test 2030', '0025 stats: active cycle');
  perform t.eq((s->'totals'->>'participants')::int, (select count(*)::int from profiles where role = 'participant'), '0025 stats: participants only');
  perform t.eq(s->'signupsByWeek', '[{"week":"2030-01-07","count":2},{"week":"2030-01-14","count":0},{"week":"2030-01-21","count":1}]'::jsonb, '0025 stats: weekly sign-ups since cycle start (Eastern weeks, zeros filled, staff excluded)');
  perform t.eq((s->>'signupsBefore')::int, (select count(*)::int from profiles where role = 'participant' and created_at < '2030-01-07 00:00-05'), '0025 stats: sign-ups before the cycle');
  perform t.eq(jsonb_array_length(s->'events'), 1, '0025 stats: only events that have started');
  perform t.ok((s->'events'->0->>'title') = 'Stats Mixer' and (s->'events'->0->>'going')::int = 2 and (s->'events'->0->>'came')::int = 2, '0025 stats: going 2 vs came 2 (staff excluded)');
  perform t.eq(s->'sources', '{"event":40,"digital":5,"referral":40,"staff":120,"removed":10,"survey":0}'::jsonb, '0025 stats: points by source (0030: + survey)');
  perform t.eq((s->'totals'->>'points')::int, 105 + 60 + 30, '0025 stats: total participant points');
  perform t.eq((s->'totals'->>'active30')::int, 2, '0025 stats: active in the last 30 days');
  perform t.eq((s->'totals'->>'checkins')::int, 2, '0025 stats: participant check-ins');
  select x into c from jsonb_array_elements(s->'campuses') x where x->>'campus' = 'duke';
  perform t.ok((c->>'points')::int = 165 and (c->>'active')::int = 2
               and (c->>'members')::int = (select count(*)::int from profiles where role = 'participant' and campus = 'duke')
               and (c->>'perMember')::numeric = round(165::numeric / (c->>'members')::int, 1), '0025 stats: Duke members / active / points / per member');
  select x into c from jsonb_array_elements(s->'campuses') x where x->>'campus' = 'unc';
  perform t.ok((c->>'points')::int = 30 and (c->>'active')::int = 0, '0025 stats: UNC (old rows are not "active")');
  perform t.eq(s->'campuses'->0->>'campus', 'duke', '0025 stats: campuses in fixed order');
  perform t.eq(s->'milestones', '[{"points":50,"count":2},{"points":100,"count":1},{"points":175,"count":0},{"points":250,"count":0},{"points":350,"count":0}]'::jsonb, '0025 stats: milestones 50/100/175/250/350');
  perform t.eq((select (x->>'count')::int from jsonb_array_elements(s->'distribution') x where x->>'label' = '100–174'), 1, '0025 stats: distribution 100–174');
  perform t.eq((select (x->>'count')::int from jsonb_array_elements(s->'distribution') x where x->>'label' = '1–49'), 1, '0025 stats: distribution 1–49');
  perform t.eq((select sum((x->>'count')::int)::int from jsonb_array_elements(s->'distribution') x), (s->'totals'->>'participants')::int, '0025 stats: distribution covers everyone');
  perform t.eq((select (x->>'count')::int from jsonb_array_elements(s->'badges') x where x->>'id' = 'first_checkin'), 2, '0025 stats: First Steps earned by 2 participants');
  perform t.eq((select (x->>'count')::int from jsonb_array_elements(s->'badges') x where x->>'id' = 'giver'), 1, '0025 stats: Giver earned by 1');
  perform t.ok((admin_stats()::jsonb) ? 'signupsByWeek', '0025 stats: default p_now works');
  perform t.throws('select admin_participants_export()', 'forbidden', '0025: admins can''t export all participants (YACquest Chairs only)');
  perform t.eq((select count(*)::int from admin_event_checkins('00000000-0000-0000-0000-000000025e01')), 3, '0025: admin_event_checkins lists every check-in');
  perform t.ok((select email = 'alice@example.edu' and avatar is not null from admin_event_checkins('00000000-0000-0000-0000-000000025e01') where user_id = t.u('alice')), '0025: check-ins include email + avatar');
  perform t.throws(format('select admin_event_checkins(%L)', gen_random_uuid()), 'not_found', '0025: unknown event');
end $$;
:as_chair1
do $$
declare x json; a json;
begin
  x := admin_participants_export();
  perform t.eq(json_array_length(x), (select count(*)::int from profiles where role = 'participant'), '0025 export: one row per participant (no staff)');
  select e into a from json_array_elements(x) e where e->>'handle' = 'alice';
  perform t.ok((a->>'points')::int = 105 and (a->>'eventsAttended')::int = 1 and (a->>'email') = 'alice@example.edu'
               and (a->'badges')::jsonb ? 'first_checkin' and (a->>'emailOptIn') is not null and (a->>'joinedAt') is not null, '0025 export: points, events, badges, email, opt-in, joined');
  perform t.ok(not exists (select 1 from json_array_elements(x) e where e->>'handle' in ('helper', 'iesha', 'jacob')), '0025 export: staff never included');
end $$;

-- ---- bulk approve ----
:as_super
insert into submissions (id, cycle_id, user_id, activity_id, image_path, status, created_at) values
  ('00000000-0000-0000-0000-000000025b01', active_cycle_id(), t.u('alice'), 'survey', 'x/1.jpg', 'pending', '2030-01-20 10:00-05'),
  ('00000000-0000-0000-0000-000000025b02', active_cycle_id(), t.u('bob'),   'social_tag', 'x/2.jpg', 'pending', '2030-01-20 10:01-05'),
  ('00000000-0000-0000-0000-000000025b03', active_cycle_id(), t.u('carol'), 'annual_fund', 'x/3.jpg', 'pending', '2030-01-20 10:02-05'),
  ('00000000-0000-0000-0000-000000025b04', active_cycle_id(), t.u('admin'), 'repost', 'x/4.jpg', 'pending', '2030-01-20 10:03-05'),
  ('00000000-0000-0000-0000-000000025b05', active_cycle_id(), t.u('erin'),  'poll', 'x/5.jpg', 'approved', '2030-01-20 10:04-05');
:as_alice
do $$ begin
  perform t.throws('select review_submissions_bulk(array[''00000000-0000-0000-0000-000000025b02''::uuid])', 'forbidden', '0025 bulk: participants can''t approve');
end $$;
:as_admin
do $$
declare r json;
        a0 int := (select points from profiles where id = t.u('alice'));
        c0 int := (select points from profiles where id = t.u('carol'));
begin
  perform t.throws('select review_submissions_bulk(array[]::uuid[])', 'empty', '0025 bulk: nothing picked');
  perform t.throws('select review_submissions_bulk(array(select gen_random_uuid() from generate_series(1, 101)))', 'too_many', '0025 bulk: at most 100 per call');
  r := review_submissions_bulk(array['00000000-0000-0000-0000-000000025b01', '00000000-0000-0000-0000-000000025b02',
                                     '00000000-0000-0000-0000-000000025b01', '00000000-0000-0000-0000-000000025b03',
                                     '00000000-0000-0000-0000-000000025b04', '00000000-0000-0000-0000-000000025b05',
                                     '00000000-0000-0000-0000-000000025bff']::uuid[]);
  perform t.eq((r->>'approved')::int, 3, '0025 bulk: 3 approved');
  perform t.eq((r->>'skipped')::int, 3, '0025 bulk: 3 skipped (partial success)');
  perform t.eq(json_array_length(r->'results'), 6, '0025 bulk: duplicate ids counted once, one result per id');
  perform t.eq((select string_agg(coalesce(x->>'code', 'ok'), ',' order by n) from json_array_elements(r->'results') with ordinality as e (x, n)),
               'ok,ok,ok,forbidden,already_reviewed,not_found', '0025 bulk: per-id results in order, with review_submission''s own rules');
  perform t.ok((select x->>'message' from json_array_elements(r->'results') x where x->>'code' = 'forbidden') like 'You can’t review your own%', '0025 bulk: friendly message without the code prefix');
  perform t.eq((select points from profiles where id = t.u('alice')), a0 + 5, '0025 bulk: Tier 3 points awarded');
  perform t.eq((select points from profiles where id = t.u('carol')), c0 + 40, '0025 bulk: Tier 1 points awarded');
  perform t.eq((select status from submissions where id = '00000000-0000-0000-0000-000000025b04'), 'pending', '0025 bulk: a skipped one stays pending');
  perform t.eq((select count(*)::int from ledger where source = 'submission' and ref_id = '00000000-0000-0000-0000-000000025b01'), 1, '0025 bulk: one ledger row per approval');
  r := review_submissions_bulk(array['00000000-0000-0000-0000-000000025b01']::uuid[]);
  perform t.ok((r->>'approved')::int = 0 and (r->'results'->0->>'code') = 'already_reviewed', '0025 bulk: re-running is safe (already reviewed)');
end $$;

-- ---- announcement templates ----
:as_super
do $$ begin
  perform t.ok(not has_table_privilege('authenticated', 'public.announcement_templates', 'select'), '0025 templates: no direct table access');
end $$;
:as_alice
do $$ begin
  perform t.throws('select save_announcement_template(''Hi'', ''Body'')', 'forbidden', '0025 templates: participants can''t save');
  perform t.throws('select * from list_announcement_templates()', 'forbidden', '0025 templates: participants can''t list');
  perform t.denied('select * from announcement_templates', '0025 templates: participants can''t read the table');
end $$;
:as_admin
do $$
declare x json;
begin
  x := save_announcement_template('  Pizza night  ', 'Join us at {location} on {date}!');
  perform set_config('t.tpl_admin', x->>'id', false);
  perform t.ok((x->>'title') = 'Pizza night' and (x->>'canDelete')::boolean, '0025 templates: admin saves (trimmed)');
  perform t.throws('select save_announcement_template('''', ''x'')', 'title', '0025 templates: name required');
  perform t.throws(format('select save_announcement_template(%L, %L)', 'x', repeat('y', 1001)), 'body', '0025 templates: body max 1000');
end $$;
:as_chair1
do $$
declare x json;
begin
  x := save_announcement_template('Chair note', 'Thanks for coming to {event}!');
  perform set_config('t.tpl_chair', x->>'id', false);
  perform t.eq((select count(*)::int from list_announcement_templates()), 2, '0025 templates: everyone on staff sees all templates');
  perform t.ok((select bool_and(can_delete) from list_announcement_templates()), '0025 templates: YACquest Chairs can delete any');
end $$;
:as_admin
do $$ begin
  perform t.ok((select not can_delete from list_announcement_templates() where id = current_setting('t.tpl_chair')::uuid), '0025 templates: admins see others'' templates as not deletable');
  perform t.throws(format('select delete_announcement_template(%L)', current_setting('t.tpl_chair')), 'forbidden', '0025 templates: admins can''t delete others''');
  perform delete_announcement_template(current_setting('t.tpl_admin')::uuid);
  perform t.throws(format('select delete_announcement_template(%L)', current_setting('t.tpl_admin')), 'not_found', '0025 templates: admins delete their own');
end $$;
:as_super
insert into announcement_templates (title, body, created_by) values ('Admin two', 'x', t.u('admin'));
:as_chair1
do $$ begin
  perform delete_announcement_template((select id from list_announcement_templates() where title = 'Admin two'));
  perform t.ok(not exists (select 1 from list_announcement_templates() where title = 'Admin two'), '0025 templates: a YACquest Chair deletes an admin''s template');
end $$;

-- ---- staff notes ----
:as_super
do $$ begin
  perform t.ok(not has_table_privilege('authenticated', 'public.player_notes', 'select'), '0025 notes: no table grant to authenticated');
  perform t.ok((select relrowsecurity from pg_class where oid = 'public.player_notes'::regclass), '0025 notes: RLS on');
  perform t.eq((select count(*)::int from pg_policies where tablename = 'player_notes'), 0, '0025 notes: no policies (only staff RPCs read it)');
end $$;
:as_admin
do $$
declare x json;
begin
  x := add_player_note(t.u('alice'), '  Super helpful at check-in.  ');
  perform set_config('t.note_admin', x->>'id', false);
  perform t.eq(x->>'body', 'Super helpful at check-in.', '0025 notes: admin adds a note (trimmed)');
  perform t.throws(format('select add_player_note(%L, %L)', t.u('alice'), repeat('n', 501)), 'body', '0025 notes: max 500 characters');
  perform t.throws(format('select add_player_note(%L, %L)', t.u('alice'), '   '), 'body', '0025 notes: empty note');
  perform t.throws(format('select add_player_note(%L, %L)', gen_random_uuid(), 'x'), 'not_found', '0025 notes: unknown player');
end $$;
-- same transaction = same now(): make the admin's note a minute older so "newest first" doesn't depend on random ids
:as_super
update player_notes set created_at = created_at - interval '1 minute' where id = current_setting('t.note_admin')::uuid;
:as_chair1
do $$
declare x json;
begin
  x := add_player_note(t.u('alice'), 'Asked about volunteering in spring.');
  perform set_config('t.note_chair', x->>'id', false);
  perform t.eq((select string_agg(author_name, ',' order by created_at desc, id) from list_player_notes(t.u('alice'))), 'Iesha,Helper', '0025 notes: newest first with author');
end $$;
:as_alice
do $$ begin
  perform t.denied('select * from player_notes', '0025 notes: participants can''t read the table');
  perform t.throws(format('select * from list_player_notes(%L)', t.u('alice')), 'forbidden', '0025 notes: participants can''t read notes, even about themselves');
  perform t.throws(format('select add_player_note(%L, %L)', t.u('bob'), 'hi'), 'forbidden', '0025 notes: participants can''t add notes');
end $$;
:as_admin
do $$ begin
  perform t.throws(format('select delete_player_note(%L)', current_setting('t.note_chair')), 'forbidden', '0025 notes: admins can''t delete others'' notes');
  perform delete_player_note(current_setting('t.note_admin')::uuid);
  perform t.eq((select count(*)::int from list_player_notes(t.u('alice'))), 1, '0025 notes: admins delete their own');
end $$;
:as_super
insert into player_notes (user_id, author_id, body) values (t.u('alice'), t.u('admin'), 'Another');
:as_chair1
do $$ begin
  perform delete_player_note((select id from list_player_notes(t.u('alice')) where body = 'Another'));
  perform t.ok(not exists (select 1 from list_player_notes(t.u('alice')) where body = 'Another'), '0025 notes: YACquest Chairs delete any note');
end $$;

-- ---- undo a manual points change ----
:as_admin
do $$
declare v_id bigint; v_undo json; a0 int := (select points from profiles where id = t.u('alice'));
        n0 int := (select count(*) from ledger);
begin
  perform adjust_points(t.u('alice'), 30, 'Bonus for helping');
  v_id := (select max(id) from ledger where user_id = t.u('alice') and source = 'manual');
  perform t.eq((select points from profiles where id = t.u('alice')), a0 + 30, '0025 undo: setup +30');
  v_undo := undo_points_change(v_id);
  perform t.eq((v_undo->>'amount')::int, -30, '0025 undo: correcting row is −amount');
  perform t.eq((select points from profiles where id = t.u('alice')), a0, '0025 undo: points back where they were');
  perform t.eq((select count(*)::int from ledger) - n0, 2, '0025 undo: appends a row (ledger stays append-only)');
  perform t.ok((select source = 'manual' and amount = -30 and ref_id = 'undo:' || v_id and reason = 'Undo: Bonus for helping' and created_by = t.u('admin')
                  from ledger where id = (v_undo->>'ledgerId')::bigint), '0025 undo: ledger row links to the original, reason "Undo: …"');
  perform t.throws(format('select undo_points_change(%s)', v_id), 'already_undone', '0025 undo: only once per original');
  perform t.throws(format('select undo_points_change(%s)', v_undo->>'ledgerId'), 'not_manual', '0025 undo: an undo can''t be undone');
  perform t.throws(format('select undo_points_change(%s)', (select id from ledger where user_id = t.u('alice') and source = 'checkin' and cycle_id = active_cycle_id() limit 1)), 'not_manual', '0025 undo: check-ins can''t be undone');
  perform t.throws(format('select undo_points_change(%s)', (select id from ledger where user_id = t.u('alice') and source = 'submission' and cycle_id = active_cycle_id() limit 1)), 'not_manual', '0025 undo: approvals can''t be undone');
  perform t.throws('select undo_points_change(-1)', 'not_found', '0025 undo: unknown row');
  -- undoing a removal gives the points back (an exact reversal, not a new award)
  perform adjust_points(t.u('bob'), -50, 'Duplicate check-in');
  perform t.eq((undo_points_change((select max(id) from ledger where user_id = t.u('bob')))->>'amount')::int, 50, '0025 undo: a removal can be undone (+50)');
  perform set_config('t.undo_id', v_id::text, false);
end $$;
:as_super
do $$
declare v_id bigint := current_setting('t.undo_id')::bigint;
begin
  perform t.eq((select count(*)::int from admin_actions where action = 'submission_approved' and actor_id = t.u('admin') and created_at = now()), 3, '0025 bulk: each approval logged');
  perform t.eq((select count(*)::int from notifications where user_id = t.u('bob') and kind = 'submission_approved' and title like '+20 pts%'), 1, '0025 bulk: participant notified');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'points_adjusted' and title = '-30 pts from Helper' and body = 'Undo: Bonus for helping'), '0025 undo: player notified');
  perform t.ok(exists (select 1 from admin_actions where action = 'player_note_added' and actor_id = t.u('admin') and target_user_id = t.u('alice')
                        and not (details ? 'body')), '0025 notes: adding is logged (without the note text)');
  perform t.ok(exists (select 1 from admin_actions where action = 'player_note_deleted' and actor_id = t.u('chair1') and target_user_id = t.u('alice')), '0025 notes: deleting is logged');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_removed' and actor_id = t.u('admin') and target_user_id = t.u('alice')
                        and (details->>'undoOf')::bigint = v_id and (details->>'amount')::int = -30), '0025 undo: logged with undoOf');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_added' and (details->>'ledgerId')::bigint = v_id), '0025: log rows carry ledgerId (for Undo in the Log)');
end $$;
:as_super
-- a manual row from an earlier cycle
insert into ledger (cycle_id, user_id, amount, source, reason, created_by)
select id, t.u('alice'), 20, 'manual', 'Old bonus', t.u('admin') from cycles where not is_active limit 1;
:as_alice
do $$ begin
  perform t.throws(format('select undo_points_change(%s)', (select max(id) from ledger where user_id = t.u('alice'))), 'forbidden', '0025 undo: participants can''t undo');
end $$;
:as_chair1
do $$ begin
  perform t.throws(format('select undo_points_change(%s)', (select max(id) from ledger where reason = 'Old bonus')), 'old_cycle', '0025 undo: only this cycle');
end $$;
:as_super
do $$
declare v_state text;
begin
  -- race safety net: the unique index blocks a second undo row even outside the RPC
  begin
    insert into ledger (cycle_id, user_id, amount, source, ref_id, reason)
    values (active_cycle_id(), t.u('alice'), 30, 'manual', (select ref_id from ledger where reason = 'Undo: Bonus for helping'), 'x');
  exception when others then
    v_state := sqlstate;
  end;
  perform t.eq(v_state, '23505', '0025 undo: unique index ledger_one_undo blocks a second undo row');
end $$;
rollback;

-- =============================================================================
-- 30. 0026 — participant extras: event follow-ups (fixed dates), survey link, welcome tour,
--     photo wall privacy, my friends. Everything is rolled back afterwards.
-- =============================================================================
:as_super
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('carol'), t.u('erin'), t.u('bob'), t.u('dave'), t.u('ref3'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set email_opt_in = true  where id in (t.u('alice'), t.u('carol'), t.u('bob'));
update profiles set email_opt_in = false where id in (t.u('erin'), t.u('dave'), t.u('ref3'));
update profiles set photo_wall_opt_out = false;
update profiles set display_name = v.n from (values ('alice', 'Alice A.'), ('bob', 'Bob'), ('carol', 'Carol'), ('dave', 'Dave'), ('erin', 'Erin'),
  ('ref2', 'Ref2'), ('ref3', 'Ref3'), ('ref4', 'Ref4'), ('admin', 'Helper')) v(h, n) where id = t.u(v.h);
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id, survey_url) values
  ('00000000-0000-0000-0000-0000000026f1', active_cycle_id(), 'Spring Social', 'duke', 'active', 'Duke Gardens', '2030-04-04 18:00-04', '2030-04-04 20:00-04', 'home_event', 'https://forms.gle/abc123'),
  ('00000000-0000-0000-0000-0000000026f2', active_cycle_id(), 'Panel Night', 'unc', 'active', 'Gerrard Hall', '2030-04-05 18:00-04', '2030-04-05 20:00-04', 'home_event', null),
  ('00000000-0000-0000-0000-0000000026f3', active_cycle_id(), 'Next Mixer', 'duke', 'active', 'Bryan Center', '2030-04-20 18:00-04', '2030-04-20 20:00-04', 'home_event', null),
  ('00000000-0000-0000-0000-0000000026f4', active_cycle_id(), 'Big Gala', 'all', 'high_impact', 'Durham', '2030-04-25 18:00-04', '2030-04-25 21:00-04', 'cross_campus_event', null),
  ('00000000-0000-0000-0000-0000000026f5', active_cycle_id(), 'Old Picnic', 'duke', 'active', 'Quad', '2025-03-01 12:00-05', '2025-03-01 14:00-05', 'home_event', null);
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
select active_cycle_id(), t.u(n), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000026f1', 'Checked in: Spring Social'
  from unnest(array['alice', 'carol', 'erin']) n;
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
values (active_cycle_id(), t.u('carol'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000026f5', 'Checked in: Old Picnic');
insert into event_rsvps (event_id, user_id)
select '00000000-0000-0000-0000-0000000026f1', t.u(n) from unnest(array['alice', 'bob', 'dave', 'ref3']) n;

-- ---- follow-ups: who may run them ----
:as_alice
do $$ begin
  perform t.denied('select queue_event_followups(''2030-04-04 21:30-04'')', '0026: participants can''t run the follow-up job');
  perform t.throws('select send_event_followup_now(''00000000-0000-0000-0000-0000000026f5'')', 'forbidden', '0026: participants can''t send a follow-up');
  perform t.throws('select * from admin_event_followups()', 'forbidden', '0026: participants can''t see follow-up status');
end $$;
:as_admin
do $$ begin
  perform t.denied('select queue_event_followups()', '0026: admins can''t run the job directly (they use Send follow-up now)');
end $$;
:as_anon
do $$ begin
  perform t.denied('select send_event_followup_now(''00000000-0000-0000-0000-0000000026f5'')', '0026: anon can''t send a follow-up');
end $$;

-- ---- automatic run (fixed dates) ----
:as_service
do $$ begin
  perform t.eq(queue_event_followups('2030-04-04 20:30-04'), 0, '0026: check-in still open (ends 8 PM + 60 min grace) → nothing yet');
  perform t.eq(queue_event_followups('2030-04-04 21:30-04'), 1, '0026: window closed → Spring Social followed up (Old Picnic is too old for the automatic run)');
  perform t.eq(queue_event_followups('2030-04-04 21:30-04'), 0, '0026: same run again → nothing (once per event)');
  perform t.eq(queue_event_followups('2030-04-04 21:40-04'), 0, '0026: 10 minutes later → still nothing');
end $$;
:as_super
do $$ begin
  perform t.ok((select sent_by is null and attended = 3 and missed = 3 and emailed = 3 and sent_at = '2030-04-04 21:30-04'
                  from event_followups_sent where event_id = '00000000-0000-0000-0000-0000000026f1'), '0026: marker row: automatic, 3 came, 3 missed, 3 emails');
  perform t.eq((select count(*) from notifications where kind = 'event_followup' and title = 'Thanks for coming to Spring Social! 🐂'), 3::bigint,
               '0026: thanks → the three who checked in (alice, carol, erin)');
  perform t.eq((select body from notifications where kind = 'event_followup' and user_id = t.u('alice')),
               'How was it? Rate it in the app for +' || tier_points(3) || ' points (takes a minute): #/survey/00000000-0000-0000-0000-0000000026f1'
               || ' Or fill out the YAC survey here: https://forms.gle/abc123 It counts as the “Complete a Feedback Survey” digital quest: send a screenshot of the confirmation in Quests for ' || tier_points(3) || ' points.',
               '0026/0030: thanks body: in-app survey link, then the survey link + the Feedback Survey digital quest + Tier 3 points');
  perform t.eq((select count(*) from notifications where kind = 'event_followup' and user_id = t.u('alice')), 1::bigint, '0026: alice came (and RSVP''d) → only the thanks, no "missed you"');
  perform t.eq((select title || ' | ' || body from notifications where kind = 'event_followup' and user_id = t.u('bob')),
               'Sorry we missed you at Spring Social | Hope to see you next time! Next up: Panel Night — Fri, Apr 5 at 6:00 PM at Gerrard Hall. RSVP in Quests.',
               '0026: RSVP no-show (UNC) → "Sorry we missed you" + next UNC/all-campus event (Eastern time)');
  perform t.eq((select body from notifications where kind = 'event_followup' and user_id = t.u('ref3')),
               'Hope to see you next time! Next up: Big Gala — Thu, Apr 25 at 6:00 PM at Durham. RSVP in Quests.',
               '0026: NC State no-show → next event for their campus or all campuses');
  perform t.ok(exists (select 1 from notifications where kind = 'event_followup' and user_id = t.u('dave') and title = 'Sorry we missed you at Spring Social'), '0026: no-show with email off still gets the in-app note');
  perform t.eq((select count(*) from notifications where kind = 'event_followup' and user_id = t.u('chair1')), 0::bigint, '0026: people who neither RSVP''d nor came get nothing');
  perform t.eq((select array_agg(to_emails[1] order by to_emails[1]) from email_outbox where kind = 'event_followup'),
               array['alice@example.edu', 'bob@example.edu', 'carol@example.edu'], '0026: emails only for people with email updates on (not erin, dave, ref3)');
  perform t.ok((select subject = 'Thanks for coming to Spring Social!' and body_text like '%https://forms.gle/abc123%' and body_html like '%Rate this event%'
                       and body_text like '%Complete a Feedback Survey%' and status = 'pending'
                  from email_outbox where kind = 'event_followup' and dedupe_key = 'followup:00000000-0000-0000-0000-0000000026f1:' || t.u('alice')),
               '0026: thanks email: subject, survey link + button, the quest');
  perform t.ok((select subject = 'Sorry we missed you at Spring Social' and body_html like '%Panel Night%' and body_text like '%turn them off in Me%'
                  from email_outbox where kind = 'event_followup' and to_emails = array['bob@example.edu']), '0026: missed-you email names the next event');
  perform t.ok(exists (select 1 from admin_actions where action = 'event_followup_sent' and actor_id is null and actor_name = 'System'
                        and details->>'title' = 'Spring Social' and (details->>'automatic')::boolean), '0026: automatic follow-up logged as System');
end $$;
-- no survey link: the thanks still mentions the quest; nobody to thank / miss is fine too
:as_service
do $$ begin
  perform t.eq(queue_event_followups('2030-04-06 09:00-04'), 1, '0026: Panel Night (nobody came) followed up once');
end $$;
:as_super
do $$ begin
  perform t.ok((select attended = 0 and missed = 0 and emailed = 0 from event_followups_sent where event_id = '00000000-0000-0000-0000-0000000026f2'), '0026: empty event → marker with zeros');
end $$;
-- the every-10-minutes send-emails call runs the job on its own
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, check_in_grace_minutes, activity_id) values
  ('00000000-0000-0000-0000-0000000026f6', active_cycle_id(), 'Cron Brunch', 'duke', 'active', 'Quad', now() - interval '3 hours', now() - interval '2 hours', 30, 'home_event');
insert into event_rsvps (event_id, user_id) values ('00000000-0000-0000-0000-0000000026f6', t.u('carol'));
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.ok(exists (select 1 from event_followups_sent where event_id = '00000000-0000-0000-0000-0000000026f6' and sent_by is null), '0026: the send-emails run queues follow-ups (no new cron)');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('carol') and title = 'Sorry we missed you at Cron Brunch'), '0026: …and the notes go out');
  perform t.ok(position('queue_event_followups' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0
               and position('queue_event_reminders' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0,
               '0026: enqueue_weekly_report_if_due calls both reminders and follow-ups');
end $$;

-- ---- staff: Send follow-up now ----
:as_admin
do $$ declare r json; begin
  perform t.throws('select send_event_followup_now(''00000000-0000-0000-0000-0000000026f3'')', 'not_ended', '0026: can''t send before check-in closes');
  perform t.throws(format('select send_event_followup_now(%L)', gen_random_uuid()), 'not_found', '0026: unknown event');
  r := send_event_followup_now('00000000-0000-0000-0000-0000000026f5');
  perform t.ok((r->>'attended')::int = 1 and (r->>'missed')::int = 0 and not (r->>'automatic')::boolean, '0026: staff can send an older event''s follow-up');
  perform t.throws('select send_event_followup_now(''00000000-0000-0000-0000-0000000026f5'')', 'already_sent', '0026: only once (manual)');
  perform t.throws('select send_event_followup_now(''00000000-0000-0000-0000-0000000026f1'')', 'already_sent', '0026: only once (after the automatic run)');
  perform t.ok((select automatic and attended = 3 from admin_event_followups() where event_id = '00000000-0000-0000-0000-0000000026f1'), '0026: status: automatic');
  perform t.ok((select not automatic and sent_by_name = 'Helper' from admin_event_followups() where event_id = '00000000-0000-0000-0000-0000000026f5'), '0026: status: sent by Helper');
end $$;
:as_service
do $$ begin
  perform t.eq(queue_event_followups(now()), 0, '0026: the automatic run skips events staff already followed up');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from admin_actions where action = 'event_followup_sent' and actor_id = t.u('admin') and details->>'title' = 'Old Picnic'), '0026: manual follow-up logged with the staff member');
  perform t.ok((select body = 'How was it? Rate it in the app for +' || tier_points(3) || ' points (takes a minute): #/survey/00000000-0000-0000-0000-0000000026f5'
                  from notifications where kind = 'event_followup' and user_id = t.u('carol') and title = 'Thanks for coming to Old Picnic! 🐂'),
               '0026/0030: no survey link → the thanks links only the in-app survey');
end $$;

-- ---- survey link on events ----
:as_admin
do $$ declare r json; v_id uuid;
  base jsonb := '{"title":"Survey Test","campus":"duke","kind":"active","location":"Here","startsAt":"2030-05-01T18:00:00-04:00","endsAt":"2030-05-01T20:00:00-04:00","password":"SURVEY"}';
begin
  perform t.throws(format('select create_event(%L)', base || '{"surveyUrl":"javascript:alert(1)"}'), 'surveyUrl', '0026 survey: javascript: refused');
  perform t.throws(format('select create_event(%L)', base || '{"surveyUrl":"ftp://forms.example.com/x"}'), 'surveyUrl', '0026 survey: only http(s)');
  perform t.throws(format('select create_event(%L)', base || '{"surveyUrl":"https://forms.gle/a b"}'), 'surveyUrl', '0026 survey: no spaces');
  perform t.throws(format('select create_event(%L)', base || '{"surveyUrl":"https://localhost"}'), 'surveyUrl', '0026 survey: needs a real host');
  perform t.throws(format('select create_event(%L)', base || jsonb_build_object('surveyUrl', 'https://x.co/' || repeat('a', 500))), 'surveyUrl', '0026 survey: 500 characters max');
  r := create_event(base || '{"surveyUrl":"  https://forms.gle/AbC123?usp=sf  "}');
  v_id := (r->>'id')::uuid;
  perform t.eq(r->>'surveyUrl', 'https://forms.gle/AbC123?usp=sf', '0026 survey: saved trimmed, returned by event_json');
  perform t.eq((update_event(v_id, base || '{"surveyUrl":"HTTP://Example.org/s"}'))->>'surveyUrl', 'HTTP://Example.org/s', '0026 survey: update changes it');
  perform t.ok((update_event(v_id, base || '{"surveyUrl":""}'))->>'surveyUrl' is null, '0026 survey: empty clears it');
  perform t.ok((update_event(v_id, base))->>'surveyUrl' is null, '0026 survey: optional');
end $$;
:as_super
do $$ declare v_state text; begin
  begin
    update events set survey_url = 'javascript:alert(1)' where id = '00000000-0000-0000-0000-0000000026f3';
  exception when others then v_state := sqlstate;
  end;
  perform t.eq(v_state, '23514', '0026 survey: table check constraint backs it up');
end $$;

-- ---- welcome tour ----
:as_alice
do $$ declare t1 timestamptz; begin
  perform t.ok((select tour_done_at is null from profiles where id = t.u('alice')), '0026 tour: not done yet');
  t1 := mark_tour_done();
  perform t.ok(t1 is not null and (select tour_done_at from profiles where id = t.u('alice')) = t1, '0026 tour: mark_tour_done sets it (and the person can read it)');
end $$;
:as_super
update profiles set tour_done_at = '2030-01-01 09:00-05' where id = t.u('alice');
:as_alice
do $$ begin
  perform t.eq(mark_tour_done(), '2030-01-01 09:00-05'::timestamptz, '0026 tour: set once (the first time is kept)');
end $$;
:as_super
do $$ begin
  perform t.ok((select tour_done_at is null from profiles where id = t.u('carol')), '0026 tour: other people unaffected');
end $$;
:as_anon
do $$ begin
  perform t.denied('select mark_tour_done()', '0026 tour: anon can''t call it');
end $$;

-- ---- photo wall privacy ----
:as_super
insert into submissions (id, cycle_id, user_id, activity_id, event_id, image_path, note, status, share_on_wall) values
  ('00000000-0000-0000-0000-00000026a001', active_cycle_id(), t.u('alice'), 'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('alice') || '/w1.jpg', '', 'approved', true),
  ('00000000-0000-0000-0000-00000026a002', active_cycle_id(), t.u('carol'), 'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('carol') || '/w1.jpg', '', 'approved', false),
  ('00000000-0000-0000-0000-00000026a003', active_cycle_id(), t.u('erin'),  'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('erin')  || '/w1.jpg', '', 'pending',  true),
  ('00000000-0000-0000-0000-00000026a004', active_cycle_id(), t.u('bob'),   'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('bob')   || '/w1.jpg', '', 'approved', true),
  ('00000000-0000-0000-0000-00000026a005', active_cycle_id(), t.u('dave'),  'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('dave')  || '/w1.jpg', '', 'approved', true),
  ('00000000-0000-0000-0000-00000026a006', active_cycle_id(), t.u('alice'), 'survey', null, t.u('alice') || '/s1.jpg', '', 'approved', false),
  ('00000000-0000-0000-0000-00000026a007', active_cycle_id(), t.u('frank'), 'event_photos', '00000000-0000-0000-0000-0000000026f1', t.u('frank') || '/w1.jpg', '', 'rejected', true);
update profiles set photo_wall_opt_out = true where id = t.u('bob');
insert into storage.buckets (id, name) values ('proofs', 'proofs') on conflict do nothing;
insert into storage.objects (bucket_id, name, owner)
select 'proofs', image_path, user_id from submissions where id::text like '00000000-0000-0000-0000-00000026a%';
:as_carol
do $$ begin
  perform t.eq((select array_agg(display_name order by display_name) from event_photos('00000000-0000-0000-0000-0000000026f1')),
               array['Alice A.', 'Dave'], '0026 wall: only approved + shared + not opted out (not carol''s unshared, erin''s pending, bob''s opted-out, frank''s rejected)');
  perform t.ok((select bool_and(not mine) from event_photos('00000000-0000-0000-0000-0000000026f1')), '0026 wall: mine = false for other people''s photos');
  perform t.eq((select photos from event_photo_counts() where event_id = '00000000-0000-0000-0000-0000000026f1'), 2, '0026 wall: counts use the same rule');
  perform t.eq((select array_agg(name order by name) from storage.objects where name not like t.u('carol') || '/%'),
               array[t.u('alice') || '/w1.jpg', t.u('dave') || '/w1.jpg'], '0026 wall: storage lets carol read (sign) only wall photos + her own');
  perform t.ok(exists (select 1 from storage.objects where name = t.u('carol') || '/w1.jpg'), '0026 wall: own photo still readable');
  perform t.eq((select count(*) from submissions where user_id <> t.u('carol')), 0::bigint, '0026 wall: other people''s submission rows (and unapproved photos) stay hidden');
  perform t.throws('select set_submission_wall_share(''00000000-0000-0000-0000-00000026a001'', false)', 'not_found', '0026 wall: can''t change someone else''s photo');
  perform t.throws('select set_photo_wall_hidden(''00000000-0000-0000-0000-00000026a001'')', 'forbidden', '0026 wall: participants can''t hide photos');
  perform t.ok(set_submission_wall_share('00000000-0000-0000-0000-00000026a002', true), '0026 wall: owner opts a photo in');
  perform t.eq((select count(*) from event_photos('00000000-0000-0000-0000-0000000026f1')), 3::bigint, '0026 wall: …and it shows up');
  perform t.ok((select mine from event_photos('00000000-0000-0000-0000-0000000026f1') where display_name = 'Carol'), '0026 wall: mine = true for your own');
end $$;
:as_alice
do $$ begin
  perform t.throws('select set_submission_wall_share(''00000000-0000-0000-0000-00000026a006'', true)', 'not_photo', '0026 wall: only event photos can be shared');
  perform t.eq((select count(*) from storage.objects where name = t.u('erin') || '/w1.jpg'), 0::bigint, '0026 wall: a pending photo can''t be read even if shared');
end $$;
:as_admin
do $$ begin
  perform t.ok(set_photo_wall_hidden('00000000-0000-0000-0000-00000026a005'), '0026 wall: staff hide a photo');
end $$;
:as_carol
do $$ begin
  perform t.eq((select array_agg(display_name order by display_name) from event_photos('00000000-0000-0000-0000-0000000026f1')),
               array['Alice A.', 'Carol'], '0026 wall: hidden photo gone from the wall');
  perform t.eq((select count(*) from storage.objects where name = t.u('dave') || '/w1.jpg'), 0::bigint, '0026 wall: …and from storage');
end $$;
:as_alice
do $$ begin
  perform t.eq(set_photo_wall_opt_out(true), true, '0026 wall: global opt-out');
  perform t.ok((select photo_wall_opt_out from profiles where id = t.u('alice')), '0026 wall: stored on the profile');
  perform t.ok(exists (select 1 from storage.objects where name = t.u('alice') || '/w1.jpg'), '0026 wall: opted-out owner still sees their own');
end $$;
:as_carol
do $$ begin
  perform t.eq((select array_agg(display_name) from event_photos('00000000-0000-0000-0000-0000000026f1')), array['Carol'], '0026 wall: opting out hides ALL of alice''s photos');
  perform t.eq((select count(*) from storage.objects where name = t.u('alice') || '/w1.jpg'), 0::bigint, '0026 wall: …in storage too');
end $$;
:as_anon
do $$ begin
  perform t.denied('select * from event_photos(''00000000-0000-0000-0000-0000000026f1'')', '0026 wall: anon can''t list photos');
  perform t.denied('select * from event_photo_counts()', '0026 wall: anon can''t count photos');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from admin_actions where action = 'photo_hidden' and actor_id = t.u('admin') and target_user_id = t.u('dave')
                        and details->>'title' = 'Spring Social'), '0026 wall: hiding is logged');
  perform t.ok((select wall_hidden_by = t.u('admin') and wall_hidden_at is not null from submissions where id = '00000000-0000-0000-0000-00000026a005'), '0026 wall: who hid it is kept');
  perform t.ok((select not share_on_wall from submissions where id = '00000000-0000-0000-0000-00000026a006'), '0026 wall: share_on_wall defaults off');
end $$;

-- ---- my friends ----
:as_alice
do $$ begin
  perform t.eq((select array_agg(display_name order by display_name) from my_friends()), array['Bob', 'Ref2', 'Ref3', 'Ref4'], '0026 friends: exactly the people who used alice''s code');
  perform set_config('t.friends', (select json_agg(f) from my_friends() f)::text, false);
  perform t.ok((select count(*) filter (where bonus) <= 3 and bool_and(not bonus or came) from my_friends()), '0026 friends: bonus only for friends who came (max 3)');
end $$;
:as_carol
do $$ begin
  perform t.eq((select count(*) from my_friends()), 0::bigint, '0026 friends: nobody used carol''s code → empty (never other people''s referrals)');
end $$;
:as_anon
do $$ begin
  perform t.denied('select * from my_friends()', '0026 friends: anon can''t call it');
end $$;
:as_super
do $$ begin
  perform t.ok((select bool_and(f.came = exists (select 1 from ledger l join profiles p on p.id = l.user_id
                                                  where p.display_name = f.display_name and p.referred_by = t.u('alice') and l.source = 'checkin'))
                  from json_to_recordset(current_setting('t.friends')::json) f(display_name text, came boolean)), '0026 friends: came = has an event check-in');
  perform t.ok((select bool_and(json_typeof(j->'joined_at') = 'string' and j->>'campus' in ('duke','unc','ncsu') and j->>'avatar' is not null)
                  from json_array_elements(current_setting('t.friends')::json) j), '0026 friends: campus, character and joined date included');
  perform t.ok(pg_get_function_result('public.my_friends()'::regprocedure) !~* '(email|handle|user_id|friend_code|points)', '0026 friends: only safe fields (no email, handle, id, code or points)');
end $$;
rollback;

-- =============================================================================
-- 0027. PRIVACY + RELIABILITY: bug reports with context, delete my account, storage purge
-- =============================================================================
:as_super
begin;
insert into t.users values ('zed', '00000000-0000-0000-0000-00000000027a'), ('yuri', '00000000-0000-0000-0000-00000000027b');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.u('zed'),  'Zed@Example.edu',  now(), '{"handle":"zed","display_name":"Zed","campus":"unc","avatar":"yak"}'),
  (t.u('yuri'), 'yuri@example.edu', now(), '{"handle":"yuri","display_name":"Yuri","campus":"duke","avatar":"knight"}');
update profiles set role = 'admin' where role = 'chair';
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set role = 'admin' where id = t.u('yuri');
update profiles set role = 'participant' where id in (t.u('zed'), t.u('alice'));
-- zed's stuff: 2 files (one by owner, one by folder), points added by yuri, a note, a rename, notifications
insert into storage.objects (bucket_id, name, owner) values
  ('proofs', t.u('zed') || '/a27.jpg', t.u('zed')),
  ('proofs', t.u('zed') || '/b27.jpg', null),
  ('proofs', t.u('alice') || '/keep27.jpg', t.u('alice'));
insert into ledger (cycle_id, user_id, amount, source, reason, created_by) values
  (active_cycle_id(), t.u('zed'), 35, 'manual', 'Game win', t.u('yuri')),
  (active_cycle_id(), t.u('alice'), 20, 'manual', 'Helper bonus', t.u('yuri'));
insert into player_notes (user_id, author_id, body) values (t.u('zed'), t.u('yuri'), 'Zed asked about prizes');
do $$ begin
  perform log_admin_action(t.u('yuri'), 'user_renamed', t.u('zed'), '{"from":"Zedd","to":"Zed"}');
  perform notify(t.u('zed'), 'announcement', 'Hi Zed', 'Welcome');
end $$;
-- a delivered-or-not prize claim in its own (archived) cycle so spots never collide with earlier tests
insert into cycles (id, name, starts_at, ends_at, is_active, archived_at)
values ('00000000-0000-0000-0000-0000000027c0', 'Test 0027', '2029-01-01', '2029-06-01', false, '2029-06-02');
insert into prize_claims (id, cycle_id, spot, user_id, display_name, campus, status, reference, contact) values
  ('00000000-0000-0000-0000-0000000027c1', '00000000-0000-0000-0000-0000000027c0', 1, t.u('zed'), 'Zed', 'unc', 'info_submitted', 'YAC-ZED1',
   '{"fullName":"Zed Zee","email":"zed@example.edu","phone":"919-555-0100","address":"1 Main St"}');
insert into email_outbox (kind, to_emails, subject, dedupe_key) values
  ('prize_info', array['iesha.landis.yac@ncssm.edu'], 'Winner info: Zed', 'prize_info:00000000-0000-0000-0000-0000000027c1:abc'),
  ('event_followup', array['zed@example.edu'], 'Thanks for coming', 'test27:followup'),
  ('test', array['ZED@example.edu', 'iesha.landis.yac@ncssm.edu'], 'Two people', 'test27:two');

-- ---- report a problem ----
:as_zed
do $$ declare v_id uuid; begin
  perform t.throws('select submit_bug_report(''x'')', 'message', '0027 bug: message 3+ characters');
  v_id := (submit_bug_report('The Prize page froze', jsonb_build_object(
    'route', '/prize?token=abc.def&x=1', 'trying', 'Open my claim, email me at zed@example.edu', 'version', '0.1.0+abc1234 (2026-11-07)',
    'browser', 'Chrome 130 · Android', 'screen', '390×844', 'online', false, 'theme', 'dark', 'time', '2026-11-07T15:00:00Z',
    'errors', jsonb_build_array('TypeError: x is undefined', 'fetch failed eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', '', 'e3', 'e4', 'e5', 'e6'),
    'email', 'zed@example.edu', 'access_token', 'secret')) ->> 'id')::uuid;
  perform set_config('t.bug27', v_id::text, false);
  perform t.eq((select count(*) from feedback), 0::bigint, '0027 bug: participants can''t read feedback rows (context included)');
  perform t.throws('select * from feedback_details(array[''' || v_id || '''::uuid])', 'forbidden', '0027 bug: participants can''t read technical details');
end $$;
:as_yuri
do $$ declare c jsonb; v_id uuid; begin
  c := (select context from feedback_details(array[current_setting('t.bug27')::uuid]));
  perform t.eq((select category from feedback where id = current_setting('t.bug27')::uuid), 'bug', '0027 bug: saved as a Bug / problem feedback row');
  perform t.eq(c->>'route', '/prize?token=[hidden]&x=1', '0027 bug: tokens in the route are hidden');
  perform t.eq(c->>'trying', 'Open my claim, email me at [email]', '0027 bug: emails are scrubbed');
  perform t.eq(c->'errors'->>1, 'fetch failed [token]', '0027 bug: JWTs are scrubbed');
  perform t.eq(jsonb_array_length(c->'errors'), 5, '0027 bug: at most 5 errors, blanks dropped');
  perform t.ok(not (c ? 'email') and not (c ? 'access_token'), '0027 bug: unknown keys (email, tokens) dropped');
  perform t.eq(c->>'online', 'false', '0027 bug: online flag kept');
  perform t.eq(c->>'version', '0.1.0+abc1234 (2026-11-07)', '0027 bug: app version kept');
  perform t.eq((select count(*) from feedback_details(array[current_setting('t.bug27')::uuid, gen_random_uuid()])), 1::bigint, '0027 bug: details only for rows that have them');
  v_id := (submit_feedback('idea', 'More events please') ->> 'id')::uuid;
  perform t.ok((select context is null from feedback where id = v_id), '0027 bug: normal feedback has no context');
end $$;
:as_anon
do $$ begin
  perform t.denied('select submit_bug_report(''hello there'')', '0027 bug: anon can''t send bug reports');
  perform t.denied('select delete_my_account(''zed'')', '0027 delete: anon can''t call it');
end $$;
:as_alice
do $$ begin
  perform submit_bug_report('Ranks page is blank', '{"route":"/ranks","online":true}');
  perform t.denied('select * from claim_storage_purge(10)', '0027 purge: participants can''t claim the purge queue');
  perform t.denied('select finish_storage_purge(array[1::bigint])', '0027 purge: participants can''t finish it');
end $$;
:as_super
do $$ declare n int := (select count(*) from feedback where category = 'bug' and created_at >= now() - interval '7 days');
               k int := (select count(*) from feedback where category = 'bug' and context is not null and created_at >= now() - interval '7 days'); begin
  perform t.ok(k = 2 and n >= 2, '0027 weekly email: both reports carry context');
  perform t.ok(build_weekly_report()->>'text' like format('%%Bug reports this week: %s (2 with technical details in Admin → Feedback)%%', n), '0027 weekly email: bug count line');
  perform t.ok(build_weekly_report()->>'html' like format('%%🐞 <b>Bug reports this week: %s</b>%%', n), '0027 weekly email: bug count in the HTML');
end $$;

-- ---- delete my account: blocked branches ----
:as_zed
do $$ begin
  perform t.throws('select delete_my_account(''nope'')', 'confirm', '0027 delete: wrong username → confirm');
  perform t.throws('select delete_my_account(null)', 'confirm', '0027 delete: nothing typed → confirm');
  perform t.throws('select delete_my_account(''@ZED'')', 'prize_pending', '0027 delete: blocked while a prize is on its way');
end $$;
:as_chair1
do $$ begin
  perform t.throws('select delete_my_account(''iesha'')', 'last_chair', '0027 delete: the last YACquest Chair can''t delete their account');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from profiles where id = t.u('chair1')), '0027 delete: …and nothing was deleted');
  perform t.ok(exists (select 1 from profiles where id = t.u('zed')), '0027 delete: blocked → zed still here');
end $$;
update prize_claims set status = 'fulfilled', fulfilled_at = now() where id = '00000000-0000-0000-0000-0000000027c1';

-- ---- delete my account: success ----
:as_zed
do $$ declare r json; begin
  r := delete_my_account(' @Zed ');
  perform t.eq(r->>'deleted', 'true', '0027 delete: delivered prize → allowed (username, any case, with @)');
  perform t.eq((r->>'files')::int, 2, '0027 delete: both of zed''s files queued');
end $$;
:as_super
do $$ declare c prize_claims; begin
  perform t.ok(not exists (select 1 from auth.users where id = t.u('zed')), '0027 delete: login gone');
  perform t.ok(not exists (select 1 from profiles where id = t.u('zed')), '0027 delete: profile gone');
  perform t.eq((select count(*) from ledger where user_id = t.u('zed')), 0::bigint, '0027 delete: points ledger gone');
  perform t.eq((select count(*) from feedback where user_id = t.u('zed')), 0::bigint, '0027 delete: feedback + bug reports gone');
  perform t.eq((select count(*) from notifications where user_id = t.u('zed')), 0::bigint, '0027 delete: notifications gone');
  perform t.eq((select count(*) from player_notes where user_id = t.u('zed')), 0::bigint, '0027 delete: staff notes about them gone');
  select * into c from prize_claims where id = '00000000-0000-0000-0000-0000000027c1';
  perform t.ok(c.user_id is null and c.display_name = 'Deleted account' and c.contact is null and c.reference is null and c.status = 'fulfilled',
               '0027 delete: prize claim kept as an anonymous row, delivery info erased');
  perform t.eq((select array_agg(name order by name) from storage_purge_queue), array[t.u('zed') || '/a27.jpg', t.u('zed') || '/b27.jpg'],
               '0027 delete: exactly zed''s files are queued for removal');
  perform t.ok(not exists (select 1 from email_outbox where dedupe_key like 'prize_info:00000000-0000-0000-0000-0000000027c1%'), '0027 delete: prize alert email with their address removed');
  perform t.ok(not exists (select 1 from email_outbox where dedupe_key = 'test27:followup'), '0027 delete: emails only to them removed');
  perform t.eq((select to_emails from email_outbox where dedupe_key = 'test27:two'), array['iesha.landis.yac@ncssm.edu'], '0027 delete: their address removed from shared emails');
  perform t.ok(not exists (select 1 from admin_actions where target_user_id = t.u('zed') or target_name = 'Zed'), '0027 delete: no action-log row names them');
  perform t.ok(exists (select 1 from admin_actions where action = 'user_renamed' and target_name = 'Deleted account' and details = '{}'::jsonb),
               '0027 delete: rename row anonymized (old/new name removed)');
  perform t.ok(exists (select 1 from admin_actions where action = 'points_added' and target_name = 'Deleted account' and details->>'reason' = 'Game win'),
               '0027 delete: points row kept, anonymized');
  perform t.ok(exists (select 1 from admin_actions where action = 'account_deleted' and actor_id is null and actor_name = 'System'
                        and target_user_id is null and target_name is null and details = '{}'::jsonb), '0027 delete: one anonymous "account deleted" row');
  perform t.throws('update admin_actions set target_name = ''x''', 'forbidden', '0027: the action log is still append-only');
  perform t.throws('update ledger set reason = ''x''', 'forbidden', '0027: the ledger is still append-only');
end $$;

-- staff member who added points for others can delete their account too (ledger.created_by → null)
:as_yuri
do $$ begin
  perform t.eq(delete_my_account('yuri')->>'deleted', 'true', '0027 delete: an admin can delete their account');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from ledger where user_id = t.u('alice') and reason = 'Helper bonus' and amount = 20 and created_by is null),
               '0027 delete: points they gave others stay (created_by cleared)');
  perform t.ok(exists (select 1 from admin_actions where action = 'user_renamed' and actor_name = 'Deleted account' and actor_id is null),
               '0027 delete: their own staff actions anonymized');
  perform t.ok(exists (select 1 from storage.objects where name = t.u('alice') || '/keep27.jpg'), '0027 delete: other people''s files untouched');
end $$;

-- ---- the Edge Function removes queued files ----
:as_service
do $$ declare v_ids bigint[]; begin
  v_ids := (select array_agg(id) from claim_storage_purge(100));
  perform t.eq(cardinality(v_ids), 2, '0027 purge: service role gets the queued files');
  perform t.eq(finish_storage_purge(v_ids), 2, '0027 purge: …and clears them when done');
  perform t.eq((select count(*) from claim_storage_purge(100)), 0::bigint, '0027 purge: queue empty');
end $$;
rollback;

-- =============================================================================
-- 0028. PACE TRACKER, YACQUEST WRAPPED + END-OF-YEAR, SEASONAL WARDROBE
--       Fixed dates everywhere (never today's date): each block is rolled back.
-- =============================================================================
\set as_w1 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000028a01''; set role authenticated;'
\set as_w2 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000028a02''; set role authenticated;'
:as_super
insert into t.users values ('w1', '00000000-0000-0000-0000-000000028a01'), ('w2', '00000000-0000-0000-0000-000000028a02'),
                           ('w3', '00000000-0000-0000-0000-000000028a03') on conflict do nothing;

-- ---- seasonal: 2nd Monday + seeded windows (pure, no transaction needed) ----
do $$ begin
  perform t.eq(second_monday_of_october(2026), date '2026-10-12', '0028 seasonal: 2nd Monday of Oct 2026 = Oct 12');
  perform t.eq(second_monday_of_october(2027), date '2027-10-11', '0028 seasonal: 2nd Monday of Oct 2027 = Oct 11');
  perform t.eq(second_monday_of_october(2028), date '2028-10-09', '0028 seasonal: 2nd Monday of Oct 2028 = Oct 9 (Oct 1 is a Sunday)');
  perform t.eq(second_monday_of_october(2029), date '2029-10-08', '0028 seasonal: 2nd Monday of Oct 2029 = Oct 8 (Oct 1 is a Monday)');
  perform t.ok((select starts_on = '2026-10-05' and ends_on = '2026-10-19' from seasonal_windows where holiday = 'indigenous_peoples_day' and year = 2026),
               '0028 seasonal: Indigenous Peoples'' Day 2026 window Oct 5–19');
  -- 0031: Diwali, Thanksgiving and Native American Heritage Month are open all of November
  perform t.ok((select starts_on = '2026-11-01' and ends_on = '2026-11-30' from seasonal_windows where holiday = 'diwali' and year = 2026),
               '0031 seasonal: Diwali 2026 window Nov 1–30');
  perform t.ok((select starts_on = '2027-10-22' and ends_on = '2027-11-30' from seasonal_windows where holiday = 'diwali' and year = 2027),
               '0031 seasonal: Diwali 2027 window Oct 22 – Nov 30 (Diwali Oct 29 + all of November)');
  perform t.ok((select starts_on = '2026-11-01' and ends_on = '2026-11-30' from seasonal_windows where holiday = 'thanksgiving' and year = 2026),
               '0031 seasonal: Thanksgiving 2026 window Nov 1–30');
  perform t.ok((select starts_on = '2027-11-01' and ends_on = '2027-11-30' from seasonal_windows where holiday = 'thanksgiving' and year = 2027),
               '0031 seasonal: Thanksgiving 2027 window Nov 1–30');
  perform t.ok((select count(*) = 2 and bool_and(starts_on = make_date(year, 11, 1) and ends_on = make_date(year, 11, 30))
                  from seasonal_windows where holiday = 'heritage_month'),
               '0031 seasonal: Native American Heritage Month 2026 + 2027 windows Nov 1–30');
  perform t.ok((select starts_on = '2026-10-25' and ends_on = '2026-11-09' from seasonal_windows where holiday = 'dia_de_muertos' and year = 2026),
               '0031 seasonal: Día de los Muertos unchanged');
  perform t.eq((select count(*) from cosmetics where rule_type = 'seasonal' and rule_value not in (select id from seasonal_holidays where sort_order >= 6)), 8::bigint, '0031 seasonal: 8 autumn seasonal items (+ 17 winter from 0035/0036)');
  perform t.ok((select slot = 'background' and name = 'Three Sisters Garden' and rule_value = 'heritage_month' from cosmetics where id = 'three_sisters'),
               '0031 seasonal: Three Sisters Garden is a Heritage Month background');
  perform t.eq((select name || '|' || emoji || '|' || item_noun from seasonal_holidays where id = 'heritage_month'), 'Native American Heritage Month|🌽|background',
               '0031 seasonal: Heritage Month holiday row');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-11-05 12:00-05')),
               array['dia_de_muertos', 'diwali', 'heritage_month', 'thanksgiving'], '0031 seasonal: Nov 5, 2026 → all four November holidays open');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-11-20 12:00-05')), array['diwali', 'heritage_month', 'thanksgiving'],
               '0031 seasonal: Nov 20 → Diwali + Heritage Month + Thanksgiving');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-12-01 03:00Z')), array['diwali', 'hanukkah', 'heritage_month', 'thanksgiving'],
               '0031 seasonal: 10 PM Nov 30 in New York (03:00Z Dec 1) still counts as Nov 30');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-12-01 12:00-05')), array['christmas', 'hanukkah', 'kwanzaa', 'lunar_new_year', 'new_year', 'three_kings_day', 'winter_solstice'], '0031/0036 seasonal: Dec 1 → November is over (every winter holiday opens)');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2027-10-22 12:00-04')), array['diwali'], '0031 seasonal: Oct 22, 2027 → Diwali opens');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-12-15 12:00-05')), array['christmas', 'hanukkah', 'kwanzaa', 'lunar_new_year', 'new_year', 'three_kings_day', 'winter_solstice'], '0036 seasonal: mid-December → every winter holiday');
  perform t.ok(position('queue_wrapped_notifications' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0,
               '0028: the every-10-minutes job also queues Wrapped');
  perform t.ok(position('queue_event_followups' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0,
               '0028: …and still queues event follow-ups (0026 kept)');
  perform t.eq(wrapped_opens_at('2027-05-01 23:59:59-04'), '2027-04-24 00:00:00-04'::timestamptz, '0028 wrapped: opens Apr 24, 2027 at midnight New York');
end $$;

-- ---- seasonal: claiming, persistence, equip rules ----
begin;
-- make sure no real "today" window can interfere: only the 2026 Día de los Muertos + Diwali rows are kept
delete from seasonal_windows where not (year = 2026 and holiday in ('dia_de_muertos', 'diwali'));
update profiles set role = 'participant' where id = t.u('alice');
update profiles set role = 'admin' where id = t.u('admin');
delete from seasonal_unlocks;
do $$ declare v text[]; begin
  v := claim_seasonal_for(t.u('alice'), '2026-11-05 12:00-05');
  perform t.eq(v, array['cempasuchil_crown', 'diya', 'papel_picado', 'rangoli_diyas'], '0028 seasonal: claiming on Nov 5 gives the 4 open items');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2026-11-06 12:00-05'), '{}'::text[], '0028 seasonal: claiming again → nothing new');
  perform t.eq((select count(*) from notifications where user_id = t.u('alice') and kind = 'seasonal'), 2::bigint, '0028 seasonal: one notification per holiday, once');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🪔 New limited-time item for Diwali — see what it honors'), '0028 seasonal: Diwali notification text');
  perform t.eq(claim_seasonal_for(t.u('admin'), '2026-11-10 12:00-05'), array['diya', 'rangoli_diyas'], '0028 seasonal: staff get them too (Nov 10: Diwali only)');
  perform t.eq(claim_seasonal_for(t.u('bob'), '2026-12-15 12:00-05'), '{}'::text[], '0028 seasonal: outside every window → nothing');
  -- windows are over (deleted): owned items stay owned
  delete from seasonal_windows;
end $$;
:as_alice
do $$ begin
  perform t.ok('cempasuchil_crown' = any (my_unlocks()) and 'land_of_longleaf' <> all (my_unlocks()), '0028 seasonal: my_unlocks has owned seasonal items only');
  perform t.throws('select equip_look(''cempasuchil_crown'', ''diya'', ''papel_picado'')', 'out_of_season', '0041 seasonal: owned items can''t be worn after their window');
  perform t.throws('select equip_look(null, ''harvest_scarf'', null)', 'locked', '0028 seasonal: not owned + outside the window → locked');
  perform t.throws('select equip_look(null, null, ''land_of_longleaf'')', 'locked', '0028 seasonal: Land of the Longleaf not owned → locked');
  perform t.throws('select equip_look(''papel_picado'', null, null)', 'look', '0028 seasonal: wrong slot → look');
  perform t.denied('select unlocks_for(''' || t.u('bob') || ''')', '0028: unlocks_for stays internal');
  perform t.denied('select claim_seasonal_for(''' || t.u('alice') || ''', now())', '0028: claim_seasonal_for is internal (no picking your own date)');
  perform t.ok((claim_seasonal_items()::jsonb) ?& array['claimed', 'active'], '0028 seasonal: claim_seasonal_items() → {claimed, active}');
end $$;
:as_admin
do $$ begin
  perform t.throws('select equip_look(null, ''diya'', ''council_chamber'')', 'out_of_season', '0041 seasonal: staff too: no seasonal items out of season');
  perform t.eq(equip_look(null, null, 'council_chamber')->>'background', 'council_chamber', '0041 seasonal: Council items any time');
end $$;
:as_anon
do $$ begin
  perform t.denied('select claim_seasonal_items()', '0028 seasonal: anon can''t claim');
end $$;
:as_super
rollback;

-- ---- 0031: Three Sisters Garden — claimed in November, kept forever ----
begin;
delete from seasonal_unlocks;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'));
do $$ declare v text[]; begin
  v := claim_seasonal_for(t.u('alice'), '2026-11-20 12:00-05');
  perform t.eq(v, array['autumn_harvest', 'diya', 'harvest_scarf', 'rangoli_diyas', 'three_sisters'], '0031 seasonal: Nov 20 → Diwali + Thanksgiving + Three Sisters Garden');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🌽 New limited-time background for Native American Heritage Month — see what it honors'),
               '0031 seasonal: Heritage Month notification text');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🍂 New limited-time item for Thanksgiving — see what it honors'), '0031 seasonal: other holidays still say "item"');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2026-11-29 12:00-05'), '{}'::text[], '0031 seasonal: claiming again → nothing new');
  perform t.ok('three_sisters' <> all (claim_seasonal_for(t.u('bob'), '2026-12-01 12:00-05')), '0031 seasonal: Dec 1 → too late for Three Sisters Garden');
  delete from seasonal_windows; -- November is over
end $$;
:as_alice
do $$ begin
  perform t.ok('three_sisters' = any (my_unlocks()), '0031 seasonal: Three Sisters Garden stays owned after November');
  perform t.throws('select equip_look(null, null, ''three_sisters'')', 'out_of_season', '0041 seasonal: owned, but out of season → can''t wear it');
end $$;
:as_bob
do $$ begin
  perform t.throws('select equip_look(null, null, ''three_sisters'')', 'locked', '0031 seasonal: missed November → locked');
end $$;
:as_super
rollback;

-- ---- 0035 + 0036: winter seasonal wardrobe (fixed dates; 0036 widened the windows + Kwanzaa accessories) ----
do $$ begin
  perform t.eq((select count(*) from cosmetics where rule_type = 'seasonal'), 25::bigint, '0036 seasonal: 25 seasonal items (8 autumn + 14 winter + 3 Kwanzaa)');
  perform t.eq((select string_agg(id || '=' || slot || '=' || name, ',' order by sort_order) from cosmetics where rule_value = 'kwanzaa'),
               'kinara_glow=background=Kinara Glow,kikombe_cha_umoja=accessory=Kikombe cha Umoja (Unity Cup),zawadi=accessory=Zawadi (Gift),kwanzaa_scarf=accessory=Red, Black & Green Scarf',
               '0036 seasonal: Kwanzaa items');
  perform t.eq((select string_agg(id || ':' || item_noun, ',' order by sort_order) from seasonal_holidays where sort_order >= 6),
               'hanukkah:items,christmas:items,kwanzaa:items,winter_solstice:items,new_year:items,three_kings_day:background,lunar_new_year:items',
               '0035/0036 seasonal: 7 winter holidays + notification nouns (Kwanzaa: items)');
  perform t.eq((select string_agg(holiday || year || '=' || starts_on || '..' || ends_on, ',' order by holiday, year) from seasonal_windows
                 where holiday in ('hanukkah', 'christmas', 'kwanzaa', 'winter_solstice', 'new_year', 'three_kings_day', 'lunar_new_year')),
               'christmas2026=2026-12-01..2026-12-31,christmas2027=2027-12-01..2027-12-31,hanukkah2026=2026-11-30..2026-12-31,hanukkah2027=2027-11-30..2027-12-31,'
               || 'kwanzaa2026=2026-12-01..2027-01-08,kwanzaa2027=2027-12-01..2028-01-08,lunar_new_year2027=2026-12-01..2027-02-20,lunar_new_year2028=2027-12-01..2028-02-20,'
               || 'new_year2026=2026-12-01..2027-01-07,new_year2027=2027-12-01..2028-01-07,three_kings_day2027=2026-12-01..2027-01-13,three_kings_day2028=2027-12-01..2028-01-13,'
               || 'winter_solstice2026=2026-12-01..2026-12-31,winter_solstice2027=2027-12-01..2027-12-31',
               '0036 seasonal: winter windows match SEASONAL in src/config.ts (14 rows, 0035 dates replaced)');
  perform t.eq((select string_agg(id || '=' || slot, ',' order by sort_order) from cosmetics where rule_value = 'new_year'),
               'new_year_hat=hat,party_popper=accessory,midnight_fireworks=background', '0035 seasonal: New Year''s items');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-12-27 12:00-05')), array['christmas', 'hanukkah', 'kwanzaa', 'lunar_new_year', 'new_year', 'three_kings_day', 'winter_solstice'],
               '0036 seasonal: Dec 27 → every winter window open');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2026-12-01 04:30Z')), array['diwali', 'hanukkah', 'heritage_month', 'thanksgiving'],
               '0036 seasonal: 11:30 PM Nov 30 in New York → only Hanukkah of the winter holidays');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2027-01-06 23:30-05')), array['kwanzaa', 'lunar_new_year', 'new_year', 'three_kings_day'], '0036 seasonal: Jan 6 (New York)');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2027-01-09 12:00-05')), array['lunar_new_year', 'three_kings_day'], '0036 seasonal: Jan 9 → Kwanzaa ended Jan 8');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2027-02-20 23:30-05')), array['lunar_new_year'], '0036 seasonal: Lunar New Year through Feb 20');
  perform t.ok(not exists (select 1 from seasonal_active('2027-02-21 12:00-05')), '0036 seasonal: Feb 21 → nothing open');
  perform t.eq((select array_agg(holiday order by holiday) from seasonal_active('2027-12-27 12:00-05')), array['christmas', 'hanukkah', 'kwanzaa', 'lunar_new_year', 'new_year', 'three_kings_day', 'winter_solstice'], '0036 seasonal: same pattern in 2027–28');
  perform t.ok(not exists (select 1 from seasonal_active('2028-02-21 12:00-05')), '0036 seasonal: Feb 21, 2028 → nothing open');
end $$;
begin;
delete from seasonal_unlocks;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'));
update profiles set role = 'admin' where id = t.u('admin');
do $$ declare v text[]; begin
  v := claim_seasonal_for(t.u('alice'), '2026-12-27 12:00-05');
  perform t.eq(v, array['candy_cane', 'dreidel', 'festival_of_lights', 'holiday_hat', 'kikombe_cha_umoja', 'kinara_glow', 'kwanzaa_scarf', 'lanterns_fireworks', 'longest_night',
                  'midnight_fireworks', 'new_year_hat', 'party_popper', 'red_envelope', 'rosca_de_reyes', 'snowy_pine', 'starlight_lantern', 'zawadi'],
               '0036 seasonal: Dec 27 → every winter item, Kwanzaa accessories included');
  perform t.eq((select count(*) from notifications where user_id = t.u('alice') and kind = 'seasonal'), 7::bigint, '0036 seasonal: one notification per holiday');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🎄 New limited-time items for Christmas — see what they honor'), '0035 seasonal: plural notification text');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🕯️ New limited-time items for Kwanzaa — see what they honor'), '0036 seasonal: Kwanzaa notification text (several items now)');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and body like 'Free in Prize → Wardrobe → Collection%'), '0035 seasonal: body points to the Collection');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2026-12-28 12:00-05'), '{}'::text[], '0035 seasonal: claiming again → nothing new');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2027-02-06 12:00-05'), '{}'::text[], '0036 seasonal: Lunar New Year items were already claimed in December');
  perform t.eq(claim_seasonal_for(t.u('bob'), '2027-01-09 12:00-05'), array['lanterns_fireworks', 'red_envelope', 'rosca_de_reyes'], '0036 seasonal: Jan 9 → too late for Kwanzaa');
  perform t.ok(exists (select 1 from notifications where user_id = t.u('alice') and kind = 'seasonal'
                        and title = '🧧 New limited-time items for Lunar New Year — see what they honor'), '0035 seasonal: Lunar New Year notification');
  perform t.eq(claim_seasonal_for(t.u('admin'), '2026-12-05 12:00-05'), array['candy_cane', 'dreidel', 'festival_of_lights', 'holiday_hat', 'kikombe_cha_umoja', 'kinara_glow', 'kwanzaa_scarf', 'lanterns_fireworks', 'longest_night',
                  'midnight_fireworks', 'new_year_hat', 'party_popper', 'red_envelope', 'rosca_de_reyes', 'snowy_pine', 'starlight_lantern', 'zawadi'],
               '0036 seasonal: staff get them too (Dec 5: every winter holiday)');
  delete from seasonal_windows; -- winter is over
end $$;
:as_alice
do $$ begin
  perform t.throws('select equip_look(''new_year_hat'', ''party_popper'', ''midnight_fireworks'')', 'out_of_season', '0041 seasonal: owned, but winter is over → out_of_season');
  perform t.throws('select equip_look(''holiday_hat'', ''kwanzaa_scarf'', ''kinara_glow'')', 'out_of_season', '0041 seasonal: Kwanzaa scarf owned, out of season');
  perform t.throws('select equip_look(null, ''zawadi'', ''rosca_de_reyes'')', 'out_of_season', '0041 seasonal: Zawadi + Rosca de Reyes owned, out of season');
  perform t.ok('kikombe_cha_umoja' = any (my_unlocks()), '0041 seasonal: still in the Collection (my_unlocks)');
  perform t.throws('select equip_look(''zawadi'', null, null)', 'look', '0036 seasonal: wrong slot → look');
  perform t.throws('select equip_look(''candy_cane'', null, null)', 'look', '0035 seasonal: wrong slot → look');
end $$;
:as_bob
do $$ begin
  perform t.throws('select equip_look(''holiday_hat'', null, null)', 'locked', '0035 seasonal: never opened the app in December → locked');
  perform t.throws('select equip_look(null, ''dreidel'', null)', 'locked', '0035 seasonal: missed Hanukkah → locked');
  perform t.throws('select equip_look(null, ''kwanzaa_scarf'', null)', 'locked', '0036 seasonal: missed Kwanzaa → locked');
  perform t.throws('select equip_look(null, ''red_envelope'', ''rosca_de_reyes'')', 'out_of_season', '0041 seasonal: claimed Jan 9, but out of season now');
  perform t.ok('red_envelope' = any (my_unlocks()), '0041 seasonal: claimed Jan 9 → owned');
end $$;
:as_super
rollback;

-- ---- pace tracker (fixed dates) ----
begin;
-- (an earlier test reset the cycle at "now": give the active cycle fixed dates for this block)
update cycles set starts_at = '2026-10-15 00:00-04', ends_at = '2027-05-01 23:59:59-04' where is_active;
update profiles set role = 'admin' where role = 'participant';
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.u('w1'), 'w1@example.edu', now(), '{"handle":"wrap1","display_name":"Wren One","campus":"duke","avatar":"yak"}'),
  (t.u('w2'), 'w2@example.edu', now(), '{"handle":"wrap2","display_name":"Wes Two","campus":"unc","avatar":"knight"}'),
  (t.u('w3'), 'w3@example.edu', now(), '{"handle":"wrap3","display_name":"Wu Three","campus":"duke","avatar":"mage"}');
insert into ledger (cycle_id, user_id, amount, source, reason, created_at) values
  (active_cycle_id(), t.u('w1'), 35, 'manual', 'p1', '2026-11-10 12:00-05'),
  (active_cycle_id(), t.u('w1'), 20, 'manual', 'p2', '2026-11-18 12:00-05'),
  (active_cycle_id(), t.u('w2'), 20, 'manual', 'p3', '2026-11-18 13:00-05'),
  (active_cycle_id(), t.u('w1'), 5,  'manual', 'p4', '2026-12-20 12:00-05'),   -- after p_now: ignored
  (active_cycle_id(), t.u('admin'), 300, 'manual', 'staff', '2026-11-11 12:00-05');  -- staff: never counted
:as_w1
do $$ begin
  perform t.throws('select admin_pace()', 'forbidden', '0028 pace: participants can''t see it');
end $$;
:as_admin
do $$ declare p jsonb := admin_pace('2026-12-01 12:00-05')::jsonb; begin
  perform t.eq((p->>'goal')::int, (select prize_goal from app_config), '0028 pace: goal from app_config');
  perform t.eq(jsonb_array_length(p->'weeks'), 8, '0028 pace: 8 Monday weeks from Oct 12 to Nov 30');
  perform t.eq(p->'weeks'->>0, '2026-10-12', '0028 pace: first week = week of the cycle start');
  perform t.eq((select sum(v::int) from jsonb_array_elements_text(p->'weeklyTotals') v), 75::bigint, '0028 pace: weekly totals add up (participants only, up to p_now)');
  perform t.eq(p->'weeklyTotals'->>4, '35', '0028 pace: week of Nov 9 = 35');
  perform t.eq(p->'weeklyTotals'->>5, '40', '0028 pace: week of Nov 16 = 40');
  perform t.eq(jsonb_array_length(p->'players'), 2, '0028 pace: 2 participants with points (staff + zero-point players left out)');
  perform t.ok((p->'players'->0->>'name') = 'Wren One' and (p->'players'->0->>'points') = '55'
               and (p->'players'->0->>'firstAt')::timestamptz = '2026-11-10 12:00-05', '0028 pace: player row = points so far + first activity');
  perform t.eq(p->'top'->0->'cumulative', '[0, 0, 0, 0, 35, 55, 55, 55]'::jsonb, '0028 pace: top 10 cumulative points per week');
end $$;
:as_super
rollback;

-- ---- Wrapped: stats, staff excluded from percentiles, availability ----
begin;
update profiles set role = 'admin' where role = 'participant';
update profiles set role = 'chair' where id = t.u('chair1');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.u('w1'), 'w1@example.edu', now(), '{"handle":"wrap1","display_name":"Wren One","campus":"duke","avatar":"yak"}'),
  (t.u('w2'), 'w2@example.edu', now(), '{"handle":"wrap2","display_name":"Wes Two","campus":"unc","avatar":"knight"}'),
  (t.u('w3'), 'w3@example.edu', now(), '{"handle":"wrap3","display_name":"Wu Three","campus":"duke","avatar":"mage"}');
-- Dates are relative to today (this month m1 and next month m2, New York time) so no month of this
-- fixture is ever "final" in monthly_standings(): with fixed Nov/Dec 2026 dates, w1 became last
-- month's Adventurer of the Month (an extra, correct monthly_star badge) once December 2026 began.
select to_char(date_trunc('month', now() at time zone 'America/New_York'), 'YYYY-MM-DD') as wm1,
       to_char(date_trunc('month', now() at time zone 'America/New_York') + interval '1 month', 'YYYY-MM-DD') as wm2 \gset
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000028e1', active_cycle_id(), 'Duke Mixer', 'duke', 'active', 'Gardens', (:'wm1'::date + time '18:00' + interval '13 days') at time zone 'America/New_York', (:'wm1'::date + time '20:00' + interval '13 days') at time zone 'America/New_York', 'home_event'),
  ('00000000-0000-0000-0000-0000000028e2', active_cycle_id(), 'Big Gala', 'unc', 'high_impact', 'Pit', (:'wm2'::date + time '18:00' + interval '4 days') at time zone 'America/New_York', (:'wm2'::date + time '21:00' + interval '4 days') at time zone 'America/New_York', 'cross_campus_event'),
  ('00000000-0000-0000-0000-0000000028e3', active_cycle_id(), 'Duke Trivia', 'duke', 'active', 'Bryan', (:'wm2'::date + time '18:00' + interval '11 days') at time zone 'America/New_York', (:'wm2'::date + time '20:00' + interval '11 days') at time zone 'America/New_York', 'home_event');
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at) values
  (active_cycle_id(), t.u('w1'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000028e1', 'Checked in', (:'wm1'::date + time '18:30' + interval '13 days') at time zone 'America/New_York'),
  (active_cycle_id(), t.u('w1'), 35, 'checkin', 'cross_campus_event', '00000000-0000-0000-0000-0000000028e2', 'Checked in', (:'wm2'::date + time '18:30' + interval '4 days') at time zone 'America/New_York'),
  (active_cycle_id(), t.u('w1'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000028e3', 'Checked in', (:'wm2'::date + time '18:30' + interval '11 days') at time zone 'America/New_York'),
  (active_cycle_id(), t.u('w1'), 35, 'referral', 'bring_new_alum', t.u('w3')::text, 'Brought a new alum', (:'wm2'::date + time '18:31' + interval '11 days') at time zone 'America/New_York'),
  (active_cycle_id(), t.u('w2'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000028e1', 'Checked in', (:'wm1'::date + time '18:40' + interval '13 days') at time zone 'America/New_York'),
  (active_cycle_id(), t.u('admin'), 500, 'manual', null, null, 'Staff points (never ranked)', (:'wm1'::date + time '12:00' + interval '19 days') at time zone 'America/New_York');
-- Wrapped is not open yet (cycle ends in 30 days → opens in ~23)
update cycles set ends_at = now() + interval '30 days' where is_active;
:as_w1
do $$ begin
  perform t.throws('select my_wrapped()', 'not_open', '0028 wrapped: participants wait until it opens');
end $$;
:as_chair1
do $$ declare w jsonb := my_wrapped()::jsonb; begin
  perform t.eq(w->>'preview', 'true', '0028 wrapped: YACquest Chairs can preview any time');
  perform t.ok(w ? 'staff' and not (w ? 'rankOverall') and not (w ? 'topPctOverall'), '0028 wrapped: staff get staff stats, never a rank');
end $$;
:as_admin
do $$ begin
  perform t.throws('select my_wrapped()', 'not_open', '0028 wrapped: plain admins can''t preview early');
end $$;
:as_super
update cycles set ends_at = now() + interval '3 days' where is_active;
:as_w1
do $$ declare w jsonb := my_wrapped()::jsonb; begin
  perform t.eq(w->>'preview', 'false', '0028 wrapped: open (1 week before the end)');
  perform t.eq((w->>'points')::int, 110, '0028 wrapped: total points');
  perform t.eq((w->>'eventsAttended')::int, 3, '0028 wrapped: 3 events');
  perform t.eq(w->>'favoriteCampus', 'duke', '0028 wrapped: favorite campus (2 of 3 at Duke)');
  perform t.eq(w->>'favoriteKind', 'active', '0028 wrapped: favorite event type');
  perform t.eq(w->'bestMonth', jsonb_build_object('month', to_char(date_trunc('month', now() at time zone 'America/New_York') + interval '1 month', 'YYYY-MM'), 'points', 90),
               '0028 wrapped: best month = next month (35 + 20 + 35)');
  perform t.eq((w->>'bestStreak')::int, 2, '0028 wrapped: longest streak this month → next month = 2 months');
  perform t.ok(not (w->'earnedBadgeIds' ? 'monthly_star'), '0028 wrapped: no month of the fixture is final yet (date-independent)');
  perform t.eq((w->>'friendsBrought')::int, 1, '0028 wrapped: friends brought');
  perform t.ok(w->'earnedBadgeIds' ? 'big_moment' and w->'earnedBadgeIds' ? 'recruiter' and (w->>'badgesEarned')::int = 3, '0028 wrapped: badges earned');
  perform t.eq(w->'rarestBadge', '{"id": "recruiter", "pct": 34, "holders": 1}'::jsonb, '0028 wrapped: rarest badge (1 of 3 players → 34%)');
  perform t.eq((w->>'participants')::int, 3, '0028 wrapped: staff never counted as players');
  perform t.eq((w->>'rankOverall')::int, 1, '0028 wrapped: rank 1 even though a staff member has 500 points');
  perform t.eq((w->>'topPctOverall')::int, 34, '0028 wrapped: top 34% overall');
  perform t.ok((w->>'rankCampus')::int = 1 and (w->>'campusParticipants')::int = 2 and (w->>'topPctCampus')::int = 50, '0028 wrapped: campus rank among Duke players');
  perform t.ok((w->'mix'->>'event')::int = 75 and (w->'mix'->>'referral')::int = 35, '0028 wrapped: points mix for the YAC personality');
  perform t.ok(not (w ? 'staff'), '0028 wrapped: participants get no staff block');
end $$;
:as_w2
do $$ declare w jsonb := my_wrapped()::jsonb; begin
  perform t.ok((w->>'rankOverall')::int = 2 and (w->>'topPctOverall')::int = 67, '0028 wrapped: second player → top 67%');
  perform t.eq(w->'rarestBadge'->>'pct', '67', '0028 wrapped: First Steps held by 2 of 3 players');
end $$;
:as_admin
do $$ declare w jsonb := my_wrapped()::jsonb; begin
  perform t.ok(w ? 'staff' and not (w ? 'rarestBadge') and not (w ? 'participants'), '0028 wrapped: staff version (no rank, no rarity)');
end $$;
:as_anon
do $$ begin
  perform t.denied('select my_wrapped()', '0028 wrapped: anon can''t call it');
end $$;
:as_super
rollback;

-- ---- Wrapped notifications: once per cycle, only inside the wrap-up window ----
begin;
update cycles set name = '2026–27 Pilot', starts_at = '2026-10-15 00:00-04', ends_at = '2027-05-01 23:59:59-04' where is_active;
delete from wrapped_sends;
update profiles set email_opt_in = false;
update profiles set email_opt_in = true where id in (t.u('alice'), t.u('bob'));
:as_alice
do $$ begin
  perform t.denied('select queue_wrapped_notifications(''2027-04-25'')', '0028 wrapped: participants can''t run the job');
end $$;
:as_admin
do $$ begin
  perform t.denied('select queue_wrapped_notifications()', '0028 wrapped: admins can''t run it either');
end $$;
:as_service
do $$ declare n int; begin
  perform t.eq(queue_wrapped_notifications('2027-04-23 23:59-04'), 0, '0028 wrapped: a minute before it opens → nothing');
  perform t.eq(queue_wrapped_notifications('2027-05-16 00:00-04'), 0, '0028 wrapped: after the wrap-up window → nothing');
  n := queue_wrapped_notifications('2027-04-24 00:10-04');
  perform t.eq(n::bigint, (select count(*) from profiles), '0028 wrapped: when it opens → everyone gets the notification');
  perform t.eq(queue_wrapped_notifications('2027-04-24 00:20-04'), 0, '0028 wrapped: next run → nothing (once per cycle)');
  perform t.eq(queue_wrapped_notifications('2027-05-03 12:00-04'), 0, '0028 wrapped: later in the window → still nothing');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from notifications where kind = 'wrapped' and user_id = t.u('alice')), 1::bigint, '0028 wrapped: alice: one notification');
  perform t.ok((select title = 'Your YACquest Wrapped is here! 🎁' and body like 'Your 2026–27 Pilot in YACquest: % points · % event% · % badge%'
                  from notifications where kind = 'wrapped' and user_id = t.u('alice')), '0028 wrapped: notification teaser (points · events · badges)');
  perform t.eq((select count(*) from email_outbox where kind = 'wrapped'), 2::bigint, '0028 wrapped: emails only for opted-in people (alice, bob)');
  perform t.ok((select body_text like '%https://ncssmyac.github.io/YACquest/#/wrapped%' and body_html like '%Open my Wrapped%'
                  from email_outbox where kind = 'wrapped' and to_emails = array['alice@example.edu']), '0028 wrapped: email links to #/wrapped');
  perform t.ok((select notified > 0 and emailed = 2 from wrapped_sends), '0028 wrapped: marker row with counts');
  perform t.ok(exists (select 1 from admin_actions where action = 'wrapped_sent' and actor_id is null), '0028 wrapped: logged (System)');
end $$;
rollback;

-- ---- End-of-year checklist permissions ----
begin;
update profiles set role = 'participant' where id = t.u('alice');
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');
update cycles set ends_at = now() + interval '10 days' where is_active;
:as_alice
do $$ begin
  perform t.throws('select eoy_checklist()', 'forbidden', '0028 eoy: participants can''t see the checklist');
  perform t.throws('select set_eoy_item(''ledger_backup'', true)', 'forbidden', '0028 eoy: participants can''t tick');
end $$;
:as_admin
do $$ declare c jsonb; begin
  perform t.eq(set_eoy_item('ledger_backup', true)->>'done', 'true', '0028 eoy: staff can tick an item');
  perform t.throws('select set_eoy_item(''reset'', true)', 'forbidden', '0028 eoy: only YACquest Chairs tick the reset');
  perform t.throws('select set_eoy_item(''wrapped_sent'', true)', 'auto', '0028 eoy: "Wrapped sent" ticks itself');
  perform t.throws('select set_eoy_item(''party'', true)', 'unknown', '0028 eoy: unknown item');
  c := eoy_checklist()::jsonb;
  perform t.ok((c->'items'->0->>'id') = 'ledger_backup' and (c->'items'->0->>'done') = 'true' and (c->'items'->0->>'doneBy') = 'Helper',
               '0028 eoy: checklist shows who ticked it');
  perform t.eq(jsonb_array_length(c->'items'), 5, '0028 eoy: 5 manual items');
  perform t.ok(c->'wrapped' = 'null'::jsonb and (c->>'cycleEnded') = 'false', '0028 eoy: Wrapped not sent yet, cycle still running');
  perform t.eq(set_eoy_item('ledger_backup', false)->>'done', 'false', '0028 eoy: staff can untick');
end $$;
:as_chair1
do $$ begin
  perform t.throws('select set_eoy_item(''reset'', true)', 'too_early', '0028 eoy: reset only after the cycle ends');
end $$;
:as_super
update cycles set ends_at = now() - interval '1 day' where is_active;
:as_chair1
do $$ begin
  perform t.eq(set_eoy_item('reset', true)->>'done', 'true', '0028 eoy: a YACquest Chair ticks the reset after the end');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from admin_actions where action in ('eoy_item_checked', 'eoy_item_unchecked')), 3::bigint, '0028 eoy: every tick is logged');
end $$;
:as_anon
do $$ begin
  perform t.denied('select eoy_checklist()', '0028 eoy: anon can''t call it');
end $$;
:as_super
rollback;

-- ---- 0029: upcoming / live events survive a reset; one-time repair of orphaned events ----
begin;
update profiles set role = 'participant' where id = t.u('alice');
update profiles set role = 'chair' where id = t.u('chair1');
:as_chair1
do $$ declare ev json; begin
  ev := create_event(jsonb_build_object('title','Pickleball 0029','campus','duke','kind','active','location','Courts',
          'startsAt', now() + interval '1 day', 'endsAt', now() + interval '1 day 2 hours', 'password', 'dink29'));
  perform set_config('t.e_up', ev->>'id', false);
  ev := create_event(jsonb_build_object('title','Live 0029','campus','all','kind','active','location','Quad',
          'startsAt', now() - interval '10 minutes', 'endsAt', now() + interval '1 hour', 'password', 'live29'));
  perform set_config('t.e_live', ev->>'id', false);
  ev := create_event(jsonb_build_object('title','Done 0029','campus','duke','kind','active','location','Quad',
          'startsAt', now() - interval '5 hours', 'endsAt', now() - interval '3 hours', 'checkInGraceMinutes', 60, 'password', 'done29'));
  perform set_config('t.e_done', ev->>'id', false);
  perform set_config('t.c_before', active_cycle_id()::text, false);
end $$;
:as_alice
do $$ begin
  perform set_rsvp(current_setting('t.e_up')::uuid, true);
end $$;
:as_chair1
do $$ begin
  perform reset_cycle('RESET', '0029 test cycle', now() + interval '200 days');
  perform t.ok(active_cycle_id() <> current_setting('t.c_before')::uuid, '0029 reset: new cycle');
end $$;
:as_alice
do $$ begin
  perform t.ok(exists (select 1 from events where id = current_setting('t.e_up')::uuid and cycle_id = active_cycle_id()),
               '0029 reset: upcoming event still listed for participants (active cycle)');
  perform t.ok(exists (select 1 from events where id = current_setting('t.e_live')::uuid and cycle_id = active_cycle_id()),
               '0029 reset: live event moved to the new cycle');
  perform t.ok(exists (select 1 from events where id = current_setting('t.e_done')::uuid and cycle_id = current_setting('t.c_before')::uuid),
               '0029 reset: finished event stays with the archived cycle');
  perform t.ok((select (x->>'myRsvp')::boolean from json_array_elements(event_rsvp_summary()) x where x->>'eventId' = current_setting('t.e_up')),
               '0029 reset: RSVP still there after the move');
  perform t.eq((set_rsvp(current_setting('t.e_up')::uuid, false)->>'going')::boolean, false, '0029 reset: RSVP still works on the moved event');
  perform check_in(current_setting('t.e_live')::uuid, 'live29');
  perform t.ok(exists (select 1 from ledger where user_id = t.u('alice') and source = 'checkin' and ref_id = current_setting('t.e_live')
                       and cycle_id = active_cycle_id()), '0029 reset: check-in works on a moved event (new cycle)');
  perform t.eq((select points from profiles where id = t.u('alice')), 20, '0029 reset: check-in points count in the new cycle');
  perform t.denied('select move_open_events_to_active_cycle()', '0029: repair helper is not callable by users');
end $$;
:as_super
do $$ declare v_old uuid := current_setting('t.c_before')::uuid; n int; begin
  -- Simulate an event orphaned by an earlier (pre-0029) reset, then run the repair twice.
  update events set cycle_id = v_old where id = current_setting('t.e_up')::uuid;
  n := move_open_events_to_active_cycle();
  perform t.eq(n, 1, '0029 repair: re-attaches the orphaned upcoming event');
  perform t.eq(move_open_events_to_active_cycle(), 0, '0029 repair: idempotent (second run moves nothing)');
  perform t.ok((select cycle_id = active_cycle_id() from events where id = current_setting('t.e_up')::uuid), '0029 repair: event back in the active cycle');
  perform t.ok((select cycle_id = v_old from events where id = current_setting('t.e_done')::uuid), '0029 repair: finished events untouched');
end $$;
rollback;

-- =============================================================================
-- 0030 — in-app event feedback survey (+5 for attendees). Fixed dates; rolled back afterwards.
-- =============================================================================
:as_super
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'), t.u('carol'), t.u('erin'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set display_name = v.n from (values ('alice', 'Alice A.'), ('bob', 'Bob'), ('carol', 'Carol'), ('erin', 'Erin')) v(h, n) where id = t.u(v.h);
update profiles set email_opt_in = true where id = t.u('alice');
-- s1: a far-future event (not ended yet → open from check-in); s2: long over (window closed); s3: follow-up link test
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id, survey_url, attendee_count) values
  ('00000000-0000-0000-0000-0000000030e1', active_cycle_id(), 'Stargazing Social', 'duke', 'active', 'Duke Gardens', '2030-06-01 19:00-04', '2030-06-01 21:00-04', 'home_event', null, 3),
  ('00000000-0000-0000-0000-0000000030e2', active_cycle_id(), 'Old Brunch', 'duke', 'active', 'Quad', '2025-03-01 11:00-05', '2025-03-01 13:00-05', 'home_event', null, 1),
  ('00000000-0000-0000-0000-0000000030e3', active_cycle_id(), 'Board Game Night', 'unc', 'active', 'Library', '2030-07-01 18:00-04', '2030-07-01 20:00-04', 'home_event', 'https://forms.gle/yac30', 1);
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
select active_cycle_id(), t.u(n), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000030e1', 'Checked in: Stargazing Social'
  from unnest(array['alice', 'carol', 'erin']) n;
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason) values
  (active_cycle_id(), t.u('alice'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000030e2', 'Checked in: Old Brunch'),
  (active_cycle_id(), t.u('alice'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000030e3', 'Checked in: Board Game Night');

do $$ begin
  perform t.ok(exists (select 1 from activities where id = 'event_survey' and tier = 3 and method = 'event_survey' and title = 'Event feedback survey'), '0030: event_survey activity (Tier 3)');
  perform t.ok(survey_window_open('2030-06-01 21:00-04', '2030-06-01 19:30-04'), '0030 window: open during the event (from check-in)');
  perform t.ok(survey_window_open('2030-06-01 21:00-04', '2030-06-15 21:00-04'), '0030 window: open until exactly 14 days after it ends');
  perform t.ok(not survey_window_open('2030-06-01 21:00-04', '2030-06-15 21:00:01-04'), '0030 window: closed one second later');
end $$;

-- ---- who may answer ----
:as_bob
do $$ begin
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 5, 'Stars!')$q$, 'not_attended', '0030: only people who checked in');
  perform t.ok(not (my_survey_status('00000000-0000-0000-0000-0000000030e1')->>'open')::boolean
               and not (my_survey_status('00000000-0000-0000-0000-0000000030e1')->>'checkedIn')::boolean, '0030 status: not attended → not open');
  perform t.throws('select admin_event_survey(''00000000-0000-0000-0000-0000000030e1'')', 'forbidden', '0030: participants can''t see results');
  perform t.throws('select * from admin_event_survey_counts()', 'forbidden', '0030: participants can''t see counts');
end $$;
:as_anon
do $$ begin
  perform t.denied($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 5, 'x')$q$, '0030: anon can''t submit');
  perform t.denied('select admin_event_survey(''00000000-0000-0000-0000-0000000030e1'')', '0030: anon can''t read results');
  perform t.denied('select count(*) from event_surveys', '0030: anon can''t read the table');
end $$;

-- ---- validation, then a good answer (alice) ----
:as_alice
do $$ declare r json; v_before int := (select points from profiles where id = t.u('alice')); begin
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e2', 4, 'Brunch')$q$, 'closed', '0030 window: closed 14 days after the event ended');
  perform t.throws(format('select submit_event_survey(%L, 4, %L)', gen_random_uuid(), 'x'), 'not_found', '0030: unknown event');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', null, 'Stars!')$q$, 'rating', '0030 required: rating');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 0, 'Stars!')$q$, 'rating', '0030: rating below 1');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 6, 'Stars!')$q$, 'rating', '0030: rating above 5');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 5, '   ')$q$, 'favorite', '0030 required: favorite part (blank after trim)');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 5, null)$q$, 'favorite', '0030 required: favorite part (null)');
  perform t.throws(format('select submit_event_survey(%L, 5, %L)', '00000000-0000-0000-0000-0000000030e1', repeat('a', 301)), 'favorite', '0030 limit: favorite ≤ 300');
  perform t.throws(format('select submit_event_survey(%L, 5, %L, %L)', '00000000-0000-0000-0000-0000000030e1', 'ok', repeat('b', 301)), 'least_favorite', '0030 limit: least favorite ≤ 300');
  perform t.throws(format('select submit_event_survey(%L, 5, %L, %L, %L)', '00000000-0000-0000-0000-0000000030e1', 'ok', '', repeat('c', 1001)), 'comments', '0030 limit: comments ≤ 1000');
  perform t.eq((select count(*) from event_surveys), 0::bigint, '0030: nothing saved by refused answers');
  perform t.ok((my_survey_status('00000000-0000-0000-0000-0000000030e1')->>'open')::boolean, '0030 status: attended + in the window → open');

  -- the digital quest of the week first: the survey must not touch it
  perform t.ok(can_submit('poll') is null or can_submit('poll') like 'Digital quests are limited%', '0030: (setup) digital cap state read');
  perform set_config('t.cap_before', coalesce(can_submit('poll'), 'none'), false);

  r := submit_event_survey('00000000-0000-0000-0000-0000000030e1', 5, '  The telescope!  ', 'Bit cold', E'More hot cocoa\nplease', false);
  perform t.eq((r->>'points')::int, tier_points(3), '0030: +5 (Tier 3) for a complete answer');
  perform t.eq((select points from profiles where id = t.u('alice')), v_before + tier_points(3), '0030: points land on the profile');
  perform t.ok((select favorite = 'The telescope!' and least_favorite = 'Bit cold' and comments = E'More hot cocoa\nplease' and rating = 5 and not anonymous
                  from event_surveys where user_id = t.u('alice')), '0030: saved trimmed (line breaks kept in comments)');
  perform t.ok((select count(*) = 1 and bool_and(source = 'survey' and activity_id = 'event_survey' and ref_id = '00000000-0000-0000-0000-0000000030e1'
                                                and amount = tier_points(3) and reason = 'Event feedback survey: Stargazing Social')
                  from ledger where user_id = t.u('alice') and source = 'survey'), '0030: one ledger row, ref = event id');
  perform t.throws($q$select submit_event_survey('00000000-0000-0000-0000-0000000030e1', 3, 'Again')$q$, 'duplicate', '0030: once per person per event');
  perform t.eq((select count(*) from ledger where user_id = t.u('alice') and source = 'survey'), 1::bigint, '0030: points awarded once');
  perform t.eq(coalesce(can_submit('poll'), 'none'), current_setting('t.cap_before'), '0030: survey doesn''t count toward the weekly digital cap');
  perform t.ok((my_survey_status('00000000-0000-0000-0000-0000000030e1')->>'done')::boolean
               and not (my_survey_status('00000000-0000-0000-0000-0000000030e1')->>'open')::boolean, '0030 status: done → not open');
  perform t.eq((select count(*) from event_surveys), 1::bigint, '0030 RLS: alice reads her own response');
end $$;
:as_super
do $$ declare v_state text; begin
  begin
    insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
    values (active_cycle_id(), t.u('alice'), 5, 'survey', 'event_survey', '00000000-0000-0000-0000-0000000030e1', 'dup');
  exception when others then
    v_state := sqlstate;
  end;
  perform t.eq(v_state, '23505', '0030: unique index stops a second survey ledger row for the same event');
end $$;
:as_carol
do $$ begin
  perform t.ok((submit_event_survey('00000000-0000-0000-0000-0000000030e1', 3, 'Meeting people', '', '', true)->>'points')::int = tier_points(3), '0030: anonymous answer still earns points');
  perform t.eq((select count(*) from event_surveys), 1::bigint, '0030 RLS: carol sees only her own row');
end $$;
:as_erin
do $$ begin
  perform submit_event_survey('00000000-0000-0000-0000-0000000030e1', 4, 'The view');
  perform t.eq((select count(*) from event_surveys where user_id <> t.u('erin')), 0::bigint, '0030 RLS: no one else''s rows');
  perform t.denied($q$insert into event_surveys (event_id, user_id, rating, favorite) values ('00000000-0000-0000-0000-0000000030e2', t.u('erin'), 5, 'x')$q$, '0030: no direct inserts');
  perform t.denied($q$update event_surveys set rating = 1$q$, '0030: no direct updates');
end $$;

-- ---- staff results ----
:as_admin
do $$ declare r json; begin
  r := admin_event_survey('00000000-0000-0000-0000-0000000030e1');
  perform t.ok((r->>'responses')::int = 3 and (r->>'attendees')::int = 3 and (r->>'average')::numeric = 4.0, '0030 results: 3 of 3, average 4.0');
  perform t.eq((r->'distribution')::jsonb, '[0,0,1,1,1]'::jsonb, '0030 results: distribution 1★..5★');
  perform t.ok((select count(*) = 1 from json_array_elements(r->'rows') x
                 where (x->>'anonymous')::boolean and x->>'name' is null and x->>'campus' is null and x->>'favorite' = 'Meeting people'),
               '0030 results: anonymous row has no name or campus');
  perform t.ok(position('carol' in lower(r::text)) = 0 and position(t.u('carol')::text in r::text) = 0, '0030 results: nothing identifies the anonymous person');
  perform t.ok((select count(*) = 2 from json_array_elements(r->'rows') x where x->>'name' in ('Alice A.', 'Erin')), '0030 results: named rows show the name');
  perform t.ok(exists (select 1 from admin_event_survey_counts() where event_id = '00000000-0000-0000-0000-0000000030e1' and responses = 3 and average = 4.0), '0030: counts for the Events cards');
  perform t.eq((admin_event_survey('00000000-0000-0000-0000-0000000030e2')->>'responses')::int, 0, '0030 results: empty event → 0');
  perform t.throws(format('select admin_event_survey(%L)', gen_random_uuid()), 'not_found', '0030 results: unknown event');
  perform t.eq((select count(*) from event_surveys), 0::bigint, '0030 RLS: staff can''t read the table directly (RPC only)');
end $$;
:as_chair1
do $$ declare s json := admin_stats(); r json := weekly_report_preview(); begin
  perform t.eq((s->'sources'->>'survey')::int, 3 * tier_points(3), '0030 stats: survey points as their own source');
  perform t.ok(json_typeof(s->'ratings') = 'array' and json_array_length(s->'ratings') = 0, '0030 stats: ratings list (future event not listed yet)');
  perform t.ok(r->>'text' like '%📝 EVENT SURVEYS THIS WEEK: 3 new responses · average 4.0★%', '0030 weekly email: survey line (text)');
  perform t.ok(r->>'html' like '%Event surveys this week:</b> 3 new responses · average <b>4.0★</b>%', '0030 weekly email: survey line (HTML)');
  perform t.ok(substring(r->>'text' from E'📝 EVENT SURVEYS THIS WEEK:[^\n]*') not similar to '%(Carol|Alice|Erin)%', '0030 weekly email: survey line has no names');
end $$;
-- started events only show in the ratings list
:as_super
update events set starts_at = now() - interval '2 days', ends_at = now() - interval '2 days' + interval '2 hours' where id = '00000000-0000-0000-0000-0000000030e1';
:as_chair1
do $$ declare s json := admin_stats(); begin
  perform t.ok(exists (select 1 from json_array_elements(s->'ratings') x
                        where x->>'id' = '00000000-0000-0000-0000-0000000030e1' and (x->>'responses')::int = 3 and (x->>'average')::numeric = 4.0
                          and (x->>'came')::int = 3 and x->>'title' = 'Stargazing Social'), '0030 stats: per-event average rating + responses');
end $$;

-- ---- follow-up links to the in-app survey ----
:as_service
do $$ begin
  perform t.eq(queue_event_followups('2030-07-01 21:30-04'), 1, '0030 follow-up: Board Game Night followed up');
end $$;
:as_super
do $$ begin
  perform t.eq((select body from notifications where kind = 'event_followup' and user_id = t.u('alice') and title = 'Thanks for coming to Board Game Night! 🐂'),
               'How was it? Rate it in the app for +' || tier_points(3) || ' points (takes a minute): #/survey/00000000-0000-0000-0000-0000000030e3'
               || ' Or fill out the YAC survey here: https://forms.gle/yac30 It counts as the “Complete a Feedback Survey” digital quest: send a screenshot of the confirmation in Quests for ' || tier_points(3) || ' points.',
               '0030 follow-up: note links #/survey/<id> and keeps the external survey line');
  perform t.ok((select body_text like '%https://ncssmyac.github.io/YACquest/#/survey/00000000-0000-0000-0000-0000000030e3%'
                       and body_text like '%Or fill out the YAC survey here: https://forms.gle/yac30%'
                       and body_html like '%href="https://ncssmyac.github.io/YACquest/#/survey/00000000-0000-0000-0000-0000000030e3"%'
                  from email_outbox where kind = 'event_followup' and dedupe_key = 'followup:00000000-0000-0000-0000-0000000030e3:' || t.u('alice')),
               '0030 follow-up: email links <app_url>#/survey/<id> (text + button) and the external survey');
end $$;
rollback;

-- =============================================================================
-- 0032. PERSONALIZED ONE-PER-PERSON EMAILS, UNSUBSCRIBE, TRACKING, BOUNCES, SAFE SENDING
--       (fixed dates where it matters; everything rolled back afterwards)
-- =============================================================================
begin;
:as_super
update email_messages set status = 'sent', sent_at = now() - interval '3 days', claimed_at = null where status in ('queued', 'sending', 'failed');
update app_config set email_daily_budget = 450, email_reserve = 50, email_announcement_days = 3;
update profiles set email_opt_in = true, email_bounced = false, display_name = 'Ali&<b>' where id = t.u('alice');
update profiles set email_opt_in = true, email_bounced = false where id in (t.u('carol'), t.u('dave'), t.u('frank'), t.u('ref2'), t.u('ref3'));
update profiles set email_opt_in = false where id = t.u('erin');
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000032e1', active_cycle_id(), 'Pickleball Social', 'all', 'active', 'Courts', '2035-01-04 18:00-05', '2035-01-04 20:00-05', 'home_event'),
  ('00000000-0000-0000-0000-0000000032e2', active_cycle_id(), 'Trivia Night', 'duke', 'active', 'Pub', now() + interval '1 day', now() + interval '1 day 2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000032e3', active_cycle_id(), 'Old Thing', 'duke', 'active', 'Quad', '2030-02-01 18:00-05', '2030-02-01 20:00-05', 'home_event');

-- ---- fill-ins, first name, campus pun (same values as src/__tests__/emailPersonalization.test.ts) ----
do $$ declare v jsonb; begin
  perform t.eq(email_first_name('  Alice   A. '), 'Alice', '0032 fill: first name = first word of the display name');
  perform t.eq(email_first_name('   '), null::text, '0032 fill: no name → null (greeting falls back to "Hi there,")');
  perform t.ok(cardinality(campus_puns('duke')) = 4 and cardinality(campus_puns('unc')) = 4 and cardinality(campus_puns('ncsu')) = 4, '0032 pun: 4 lines per campus');
  perform t.eq(email_seed('abc'), 294, '0032 pun: seed = sum of character codes');
  perform t.eq(campus_pun('unc', email_seed('abc')), 'Heel yeah, see you there!', '0032 pun: deterministic per send (same as campusPun(''unc'', ''abc'') in TS)');
  perform t.eq(campus_pun('duke', 0), 'Go Blue Devils — see you soon!', '0032/0039 pun: seed 0 → first Duke line');
  perform t.eq(campus_pun('ncsu', 5), 'Howl about joining us?', '0032 pun: seed 5 → second NC State line');
  perform t.eq(campus_pun('mars', 1), 'See you at the next YAC event!', '0032 pun: unknown campus → neutral line');
  perform t.eq(email_next_stop(0, 350), 'Trailhead (50 pts)', '0032 next stop: Trailhead');
  perform t.eq(email_next_stop(120, 350), 'Halfway (175 pts)', '0032 next stop: Halfway at 175');
  perform t.eq(email_next_stop(250, 350), 'the treasure (350 pts)', '0032 next stop: Summit passed → the treasure');
  perform t.eq(email_next_stop(400, 350), 'the treasure (you made it!)', '0032 next stop: past the goal');
  v := email_fill_values(t.u('alice'), 'announcement:x', '2035-01-01 12:00-05');
  perform t.eq(v->>'first_name', 'Ali&<b>', '0032 fill: first_name');
  perform t.eq(v->>'campus', 'Duke', '0032 fill: campus label');
  perform t.eq(v->>'next_event', 'Pickleball Social (Thu, Jan 4)', '0032 fill: next event title + date (New York)');
  perform t.eq((v->>'points_to_goal')::int, greatest(0, (select prize_goal from app_config) - (select points from profiles where id = t.u('alice'))), '0032 fill: points to the prize goal');
  perform t.eq(v->>'friend_code', (select friend_code from profiles where id = t.u('alice')), '0032 fill: friend code');
  perform t.eq(email_fill_values(t.u('alice'), 'x', '2040-01-01')->>'next_event', 'the next YAC event', '0032 fill: no upcoming event → generic');
  perform t.eq(email_fill('Hi {first_name}! {nope} {campus}', v, true), 'Hi Ali&amp;&lt;b&gt;! {nope} Duke', '0032 fill: HTML values escaped, unknown tokens left as typed');
  perform t.eq(email_fill('Hi {first_name}!', v, false), 'Hi Ali&<b>!', '0032 fill: plain text not escaped');
  perform t.eq(email_unknown_tokens('{first_name} {event} {frist_name} {event} {points}'), array['event', 'frist_name'], '0032: unknown tokens detected (typos + template leftovers)');
  perform t.eq(email_unknown_tokens('No tokens {} { x } here'), '{}'::text[], '0032: braces without a token are fine');
end $$;

-- ---- announcement with fill-ins → one personalized email per person ----
:as_chair1
do $$ declare r json; begin
  perform t.throws($q$select send_announcement('Hello {event}', 'Hi {first_name}', 'all', null, null, true)$q$, 'fill_in', '0032: unknown fill-in refused by the server');
  r := send_announcement('Points check, {first_name}',
         'You have {points} points, {points_to_goal} to go. Next stop: {next_stop}. {campus_pun} See you at Trivia Night! RSVP: https://example.com/rsvp?x=1&y=2.',
         'user', null, t.u('alice'), true);
  perform set_config('t.ann', r->>'id', false);
  perform t.eq((r->>'emailed')::int, 1, '0032: direct message emailed (alice has emails on)');
end $$;
:as_super
do $$
declare
  m  email_messages;
  v  jsonb := email_fill_values(t.u('alice'), 'announcement:' || current_setting('t.ann'));
  n  notifications;
begin
  select * into n from notifications where user_id = t.u('alice') and kind = 'announcement' and title like 'Points check%';
  perform t.eq(n.title, 'Points check, Ali&<b>', '0032 in-app: title filled per person');
  perform t.ok(n.body like 'You have ' || (v->>'points') || ' points, ' || (v->>'points_to_goal') || ' to go.%' and position('{' in n.body) = 0, '0032 in-app: body filled per person');
  select * into m from email_messages where campaign_id = 'announcement:' || current_setting('t.ann');
  perform t.ok(m.email = 'alice@example.edu' and m.user_id = t.u('alice') and m.priority = 4 and m.status = 'queued', '0032: one message, to alice only, priority 4');
  perform t.eq(m.subject, 'YACquest: Points check, Ali&<b>', '0032: subject filled, no emoji');
  perform t.ok(m.body_text like E'Hi Ali&<b>,\n\nYou have %', '0032: text opens with "Hi {first_name},"');
  perform t.ok(m.body_html like '%<p style="margin:0 0 12px;font-size:16px;">Hi Ali&amp;&lt;b&gt;,</p>%' and position('Ali&<b>' in m.body_html) = 0, '0032: HTML greeting escaped; the raw name never reaches the HTML');
  perform t.ok(position('{' in m.body_text) = 0 and m.body_html !~ '\{[a-z_]+\}', '0032: no fill-in tokens left');
  perform t.ok(m.body_text like '%' || campus_pun('duke', email_seed('announcement:' || current_setting('t.ann'))) || '%', '0032: {campus_pun} → this send''s Duke line');
  perform t.ok(m.body_html like '%href="https://ncssmyac.github.io/YACquest/#/unsubscribe?t=' || (select token from email_unsub_tokens where user_id = t.u('alice')) || '&amp;k=announcement" style="color:#0b2a5b;">Unsubscribe from these in one click</a> · Manage all email choices in the app (Me → Settings)<br>YACquest · NCSSM Young Alumni Council%',
               '0032/0039: footer with the person''s one-click unsubscribe link (this type) + Me → Settings + identity line');
  perform t.ok(m.body_text like E'%\nUnsubscribe from these in one click: https://ncssmyac.github.io/YACquest/#/unsubscribe?t=%&k=announcement\n%', '0032/0039: text footer has the unsubscribe link for this type');
  perform t.ok((select token ~ '^[0-9a-f]{32}$' and token <> replace(t.u('alice')::text, '-', '') from email_unsub_tokens where user_id = t.u('alice')), '0032: token is random hex, not the user id');
  perform t.ok(position(t.u('alice')::text in m.body_html) = 0, '0032: the user id is never in the email');
  perform t.ok(m.body_html like '%<a href="https://example.com/rsvp?x=1&amp;y=2" style="color:#0b2a5b;">https://example.com/rsvp?x=1&amp;y=2</a>.%', '0032: links in the message become real links (trailing period left out)');
  perform t.ok(m.body_html like '%>Open YACquest</a>%', '0032: announcement has an Open YACquest button');
  perform t.eq(m.send_before, (select starts_at from events where id = '00000000-0000-0000-0000-0000000032e2'), '0032 expiry: mentions an event starting sooner than 3 days → expires when it starts');
  perform t.eq((select count(*) from email_outbox where dedupe_key = 'announcement:' || current_setting('t.ann')), 1::bigint, '0032: dedupe key kept (announcement:<id>)');
end $$;

-- ---- other kinds: expiry, footers, opt-out at queue time, sign-off pun ----
do $$ declare m email_messages; begin
  perform enqueue_email('event_reminder', array['Erin@Example.edu', 'carol@example.edu'], 'Reminder: Trivia Night starts at 7:00 PM', 'Trivia Night starts soon.' || chr(10) || chr(10) || 'You get this because you RSVP''d in YACquest and have email updates on (turn them off in Me).',
                        email_layout('Reminder: Trivia Night', '<p>Trivia Night starts soon.</p><p style="font-size:12px;color:#4a5672;margin:0">You get this because you RSVP’d in YACquest and have email updates on (turn them off in Me).</p>'),
                        'reminder:00000000-0000-0000-0000-0000000032e2:t32');
  perform t.eq((select status from email_messages where email = 'erin@example.edu' and campaign_id = 'event_reminder:00000000-0000-0000-0000-0000000032e2'), 'skipped_opted_out', '0032: opted-out person gets no reminder email (in-app only)');
  select * into m from email_messages where email = 'carol@example.edu' and campaign_id = 'event_reminder:00000000-0000-0000-0000-0000000032e2';
  perform t.ok(m.status = 'queued' and m.priority = 2 and m.campaign_label = 'Reminder · Trivia Night', '0032: reminder queued, priority 2, labelled');
  perform t.eq(m.send_before, (select starts_at from events where id = '00000000-0000-0000-0000-0000000032e2'), '0032 expiry: reminder must go before the event starts');
  perform t.ok(m.body_text like 'Hi ' || email_first_name((select display_name from profiles where id = t.u('carol'))) || ',%' and m.body_text not like '%You get this because%' and m.body_html not like '%You get this because%', '0032: reminder greets by name; the old footer is replaced');
  perform t.ok(m.subject ~ '^[ -~]+$', '0032: no emoji in the reminder subject');

  perform enqueue_email('event_followup', array['carol@example.edu'], 'Thanks for coming to Old Thing!', 'Thanks!',
                        email_layout('Thanks for coming to Old Thing!', '<p>Thanks!</p>'), 'followup:00000000-0000-0000-0000-0000000032e3:' || t.u('carol'));
  select * into m from email_messages where campaign_id = 'event_followup:00000000-0000-0000-0000-0000000032e3';
  perform t.eq(m.send_before, '2030-02-04 20:00-05'::timestamptz, '0032 expiry: follow-up = event end + 3 days');
  perform t.ok(m.body_html like '%<p style="margin:14px 0 0;color:#4a5672;font-style:italic;">'
               || html_escape(campus_pun('duke', email_seed('event_followup:00000000-0000-0000-0000-0000000032e3'))) || '</p>%', '0032: thank-you signs off with a campus pun');

  perform enqueue_email('weekly_report', array['staff1@example.edu', 'board@example.edu'], 'YACquest weekly report', 'Report', email_layout('Weekly', '<p>r</p>'), 'weekly:t32');
  select * into m from email_messages where campaign_id like 'weekly_report:%' and email = 'board@example.edu' and status = 'queued';
  perform t.eq(m.send_before, (date_trunc('day', now() at time zone 'America/New_York') + interval '1 day') at time zone 'America/New_York', '0032 expiry: weekly report = end of that day (New York)');
  perform t.ok(m.priority = 1 and m.user_id is null and m.body_html like '%Manage these in Admin → System.%' and m.body_html not like '%Unsubscribe%' and m.body_text like '%Manage these in Admin → System.%' and m.body_text not like 'Hi %',
               '0032: staff email: per recipient, no greeting, "Manage these in Admin → System", no unsubscribe');
  perform t.eq((select count(*) from email_messages where campaign_id = m.campaign_id and status = 'queued'), 2::bigint, '0032: staff email split per recipient too');
  perform enqueue_email('prize_qualified', array['staff1@example.edu'], 'won', 'w', 'w', 'prize_qualified:00000000-0000-0000-0000-0000000032c1');
  perform t.ok((select send_before is null and priority = 1 and campaign_id = 'prize:00000000-0000-0000-0000-0000000032c1' from email_messages where campaign_id like 'prize:%32c1'), '0032 expiry: prize alerts never expire');
  perform enqueue_email('wrapped', array['alice@example.edu'], 'Your YACquest Wrapped is here! 🎁', 'w', email_layout('Wrapped', '<p>w</p>'), 'wrapped:' || active_cycle_id() || ':' || t.u('alice'));
  perform t.eq((select send_before from email_messages where kind = 'wrapped' and email = 'alice@example.edu'),
               (select case when ends_at > now() then ends_at else now() + interval '3 days' end from cycles where id = active_cycle_id()), '0032 expiry: Wrapped = cycle end');
end $$;

-- ---- priority + budget reserve ----
update app_config set email_daily_budget = 60, email_reserve = 50;
update email_messages set sent_at = now() - interval '3 days' where sent_at > now() - interval '1 day';
insert into email_messages (kind, campaign_id, email, status, sent_at)
select 'test', 'test', 'filler' || i || '@example.edu', 'sent', now() - interval '1 hour' from generate_series(1, 5) i;
update email_messages set status = 'sent', sent_at = now() - interval '3 days' where kind in ('weekly_report', 'prize_qualified', 'event_followup') and status = 'queued';
select enqueue_email('test', array['staff1@example.edu'], 'YACquest test email', 't', 'h', 'test:t32') \g /dev/null
select enqueue_email('announcement', array['dave@example.edu', 'frank@example.edu', 'ref2@example.edu'], 'YACquest: Bulk', 'b', email_layout('Bulk', '<p>b</p>'),
                     'announcement:00000000-0000-0000-0000-0000000032a0') \g /dev/null
:as_service
do $$ declare ids uuid[]; pr int[]; begin
  -- queued now: test (1) · carol reminder (2) · alice announcement (4) · 3 bulk announcements (4) · alice Wrapped (5)
  select array_agg(id order by priority, id), array_agg(priority order by priority, id) into ids, pr from claim_email_messages(50);
  -- left = 60 − 5 sent = 55; priority 1–2 take 2; low may use 55 − 50 reserve − 2 = 3
  perform t.eq(cardinality(ids), 5, '0032 budget: 2 urgent + 3 low (the rest waits above the reserve)');
  perform t.eq(pr[1:2], array[1, 2], '0032 priority: test/staff first, then the reminder');
  perform t.ok(pr[3] = 4 and pr[4] = 4 and pr[5] = 4, '0032 priority: announcements before Wrapped');
  perform t.eq((select count(*) from email_messages where kind = 'wrapped' and status = 'queued'), 1::bigint, '0032 priority: Wrapped (5) waits');
  perform t.eq((select count(*) from claim_email_messages(50)), 0::bigint, '0032 budget: low priority waits when only the reserve is left');
end $$;
:as_super
select enqueue_email('event_reminder', array['dave@example.edu'], 'Reminder: Trivia Night', 'r', email_layout('R', '<p>r</p>'), 'reminder:00000000-0000-0000-0000-0000000032e2:dave') \g /dev/null
:as_service
do $$ begin
  perform t.eq((select count(*) from claim_email_messages(50) where priority = 2), 1::bigint, '0032 budget: a reminder still goes out from the reserve');
end $$;

-- ---- expiry at claim time: never sent late ----
:as_super
select enqueue_email('event_reminder', array['frank@example.edu'], 'Reminder: Trivia Night', 'r', email_layout('R', '<p>r</p>'), 'reminder:00000000-0000-0000-0000-0000000032e2:frank') \g /dev/null
update app_config set email_daily_budget = 450;
:as_service
do $$ declare v_start timestamptz := (select starts_at from events where id = '00000000-0000-0000-0000-0000000032e2'); begin
  perform t.eq((select count(*) from claim_email_messages(50, v_start + interval '1 minute') where email = 'frank@example.edu' and kind = 'event_reminder'), 0::bigint, '0032 expiry: reminder not sent after the event started');
  perform t.ok((select status = 'skipped_expired' and error like 'Too late%' and body_html = '' from email_messages where email = 'frank@example.edu' and kind = 'event_reminder'),
               '0032 expiry: marked skipped_expired ("Skipped — too late (budget)")');
end $$;
:as_chair1
do $$ begin
  perform t.ok(exists (select 1 from email_log(500) where status = 'skipped_expired' and to_emails = array['frank@example.edu']), '0032: delivery log shows the skipped email');
end $$;

-- ---- HMAC link signing + tracking ----
:as_super
update email_secrets set track_secret = 'test-secret';
update email_messages set status = 'sent', sent_at = now() where campaign_id = 'announcement:' || current_setting('t.ann');
do $$ begin
  perform t.eq(email_link_sig('00000000-0000-0000-0000-000000000001', 'https://example.com/a?b=1&c=2'), '9f326b2007899e8b0516ecb8f4e54f58',
               '0032 HMAC: same as HMAC-SHA256 in Node/Deno (left 32 hex)');
end $$;
:as_service
do $$
declare
  v_id  uuid := (select id from email_messages where campaign_id = 'announcement:' || current_setting('t.ann'));
  v_url text := 'https://example.com/rsvp?x=1&y=2';
begin
  perform t.eq(track_email_click(v_id, v_url, repeat('0', 32)), false, '0032 click: bad signature rejected (no redirect)');
  perform t.eq(track_email_click(v_id, 'https://evil.example/', email_link_sig(v_id, v_url)), false, '0032 click: a signature for another URL is rejected');
  perform t.eq(track_email_click(v_id, 'javascript:alert(1)', email_link_sig(v_id, 'javascript:alert(1)')), false, '0032 click: only http(s) URLs');
  perform t.eq(track_email_click(gen_random_uuid(), v_url, email_link_sig(v_id, v_url)), false, '0032 click: signature is tied to the message');
  perform t.eq((select count(*) from email_events where message_id = v_id and type = 'click'), 0::bigint, '0032 click: nothing logged for bad signatures');
  perform t.eq(track_email_click(v_id, v_url, (select sig from email_sign_links(v_id, array[v_url]))), true, '0032 click: good signature accepted + logged');
  perform t.eq((select url from email_events where message_id = v_id and type = 'click'), v_url, '0032 click: URL recorded');
  perform t.eq(track_email_open(v_id, 'Mozilla/5.0 ' || repeat('x', 300)), true, '0032 open: logged');
  perform t.ok((select length(user_agent) <= 120 from email_events where message_id = v_id and type = 'open'), '0032 open: user agent kept short');
  perform t.eq(track_email_open(gen_random_uuid(), 'x'), false, '0032 open: unknown message ignored');
  perform t.eq((select count(*) from email_sign_links(gen_random_uuid(), array[v_url])), 0::bigint, '0032 sign: nothing for unknown messages');
  perform t.eq((select count(*) from email_sign_links(v_id, array['ftp://x', v_url, 'mailto:a@b.co'])), 1::bigint, '0032 sign: only http(s) links');
end $$;

-- ---- unsubscribe (anon, token only) ----
:as_super
update email_messages set status = 'queued', claimed_at = null where kind = 'wrapped' and email = 'alice@example.edu';
select set_config('t.tok', (select token from email_unsub_tokens where user_id = t.u('alice')), false) \g /dev/null
select set_config('t.alice', (select points || '|' || display_name || '|' || campus || '|' || role from profiles where id = t.u('alice')), false) \g /dev/null
:as_anon
do $$ declare r json; begin
  perform t.throws($q$select unsubscribe_by_token('nope')$q$, 'invalid_token', '0032 unsubscribe: garbage token → harmless error');
  perform t.throws(format('select unsubscribe_by_token(%L)', repeat('a', 32)), 'invalid_token', '0032 unsubscribe: unknown token → harmless error');
  perform t.throws(format('select unsubscribe_by_token(%L)', t.u('alice')), 'invalid_token', '0032 unsubscribe: the user id is not a token');
  perform t.denied('select count(*) from email_unsub_tokens', '0032: anon cannot read tokens');
  perform t.denied('select count(*) from email_messages', '0032: anon cannot read messages');
  perform t.denied('select claim_email_messages()', '0032: anon cannot claim emails');
  perform t.denied(format('select track_email_open(%L)', gen_random_uuid()), '0032: anon cannot call tracking RPCs directly');
  perform t.denied('select email_stats()', '0032: anon cannot read stats');
  r := unsubscribe_by_token(current_setting('t.tok'));
  perform t.ok((r->>'unsubscribed')::boolean and not (r->>'alreadyOff')::boolean, '0032 unsubscribe: one click turns emails off');
  perform t.ok(position('ali' in lower(r::text)) = 0 and position('@' in r::text) = 0, '0032 unsubscribe: the response reveals nothing about the person');
  r := unsubscribe_by_token(current_setting('t.tok'));
  perform t.ok((r->>'alreadyOff')::boolean, '0032 unsubscribe: second click → already off');
end $$;
:as_super
do $$ begin
  perform t.ok((select not email_opt_in and points || '|' || display_name || '|' || campus || '|' || role = current_setting('t.alice') from profiles where id = t.u('alice')),
               '0032 unsubscribe: only email_opt_in changed');
  perform t.eq((select count(*) from email_events where type = 'unsubscribe' and user_id = t.u('alice')), 1::bigint, '0032 unsubscribe: one event recorded');
end $$;
:as_service
select count(*) from claim_email_messages(50) \g /dev/null
:as_super
do $$ begin
  perform t.eq((select status from email_messages where kind = 'wrapped' and email = 'alice@example.edu'), 'skipped_opted_out', '0032: queued emails to someone who unsubscribed are skipped');
end $$;

-- ---- bounces ----
update email_messages set status = 'sent', sent_at = now() - interval '1 hour'
 where email = 'carol@example.edu' and status in ('queued', 'sending');
select enqueue_email('test', array['carol@example.edu'], 'First', 's', 's', 'test:t32a') \g /dev/null
select enqueue_email('test', array['carol@example.edu'], 'Second', 's', 's', 'test:t32b') \g /dev/null
update email_messages set status = 'sent', sent_at = now() - interval '45 minutes' where email = 'carol@example.edu' and subject = 'First';
update email_messages set status = 'sent', sent_at = now() - interval '30 minutes' where email = 'carol@example.edu' and subject = 'Second';
:as_service
do $$ declare r json; begin
  r := record_email_bounce('Carol@Example.edu', '550 5.1.1 The email account that you tried to reach does not exist.', true);
  perform t.ok((r->>'matched')::boolean and not (r->>'flagged')::boolean, '0032 bounce: matched to the latest email, 1 hard bounce → not flagged yet');
  perform t.eq((select status from email_messages where id = (r->>'messageId')::uuid), 'bounced', '0032 bounce: message marked bounced');
  r := record_email_bounce('carol@example.edu', '550 5.1.1 does not exist', true);
  perform t.ok((r->>'flagged')::boolean and (r->>'hardBounces')::int = 2, '0032 bounce: 2nd hard bounce flags the address');
  r := record_email_bounce('nobody@nowhere.example', 'x', true);
  perform t.ok(not (r->>'matched')::boolean, '0032 bounce: unknown address ignored');
end $$;
:as_super
select enqueue_email('event_reminder', array['carol@example.edu'], 'Reminder', 'r', 'r', 'reminder:00000000-0000-0000-0000-0000000032e2:carol2') \g /dev/null
do $$ begin
  perform t.ok((select email_bounced and email_bounced_at is not null from profiles where id = t.u('carol')), '0032 bounce: profiles.email_bounced set');
  perform t.eq((select status from email_messages where campaign_id = 'event_reminder:00000000-0000-0000-0000-0000000032e2' and email = 'carol@example.edu' and subject = 'Reminder'),
               'skipped_bouncing', '0032 bounce: emails to a bouncing address pause');
end $$;
:as_admin
do $$ begin
  perform t.ok(exists (select 1 from email_bouncing_users() where user_id = t.u('carol')), '0032: staff see who is bouncing');
end $$;
:as_carol
do $$ begin
  perform t.ok((my_email_status()->>'bounced')::boolean, '0032: carol sees her bouncing banner');
  perform clear_my_email_bounce();
  perform t.ok(not (my_email_status()->>'bounced')::boolean, '0032: "my email works now" clears it');
  perform t.throws('select email_bouncing_users()', 'forbidden', '0032: participants can''t list bouncing users');
end $$;

-- ---- stats + drill-down (staff only) ----
:as_super
select enqueue_email('announcement', array['dave@example.edu', 'frank@example.edu', 'ref2@example.edu', 'ref3@example.edu'], 'YACquest: Stats test', 's',
                     email_layout('Stats test', '<p>s</p>'), 'announcement:00000000-0000-0000-0000-0000000032a1') \g /dev/null
do $$
declare c text := 'announcement:00000000-0000-0000-0000-0000000032a1';
begin
  update email_messages set status = 'sent', sent_at = now() - interval '1 hour' where campaign_id = c;
  update email_messages set status = 'bounced' where campaign_id = c and email = 'ref2@example.edu';
  insert into email_events (message_id, user_id, type, url)
  select m.id, m.user_id, x.type, x.url from email_messages m,
         (values ('dave@example.edu', 'open', null), ('dave@example.edu', 'open', null), ('dave@example.edu', 'click', 'https://ncssmyac.github.io/YACquest/'),
                 ('frank@example.edu', 'open', null), ('ref2@example.edu', 'bounce', null), ('ref3@example.edu', 'unsubscribe', null)) x(email, type, url)
   where m.campaign_id = c and m.email = x.email;
end $$;
:as_admin
do $$
declare
  s json := email_stats(1);
  c json;
  r record;
begin
  select x into c from json_array_elements(s->'campaigns') x where x->>'id' = 'announcement:00000000-0000-0000-0000-0000000032a1';
  perform t.ok((c->>'recipients')::int = 4 and (c->>'sent')::int = 4 and (c->>'opened')::int = 2 and (c->>'clicked')::int = 1
               and (c->>'bounced')::int = 1 and (c->>'unsubscribed')::int = 1, '0032 stats: per-email sent 4 · opened 2 (unique) · clicked 1 · bounced 1 · unsubscribed 1');
  perform t.eq(c->>'label', 'YACquest: Stats test', '0032 stats: label falls back to the subject');
  perform t.ok((s->'totals'->>'delivered')::int = (s->'totals'->>'sent')::int - (s->'totals'->>'bounced')::int, '0032 stats: delivered = sent − bounced');
  perform t.ok((s->'totals'->>'ctr')::int = round(100.0 * (s->'totals'->>'clicked')::int / greatest(1, (s->'totals'->>'delivered')::int)), '0032 stats: click-through rate');
  perform t.ok((s->'totals'->>'unsubscribed')::int >= 1, '0032 stats: unsubscribes counted');
  perform t.ok((s->'totals'->>'skipped')::int >= 3, '0032 stats: skipped counted');
  perform t.eq(json_array_length(s->'daily'), 1, '0032 stats: one point per day');
  perform t.eq((select count(*) from email_campaign_recipients('announcement:00000000-0000-0000-0000-0000000032a1')), 4::bigint, '0032 drill-down: one row per recipient');
  select * into r from email_campaign_recipients('announcement:00000000-0000-0000-0000-0000000032a1') where email = 'dave@example.edu';
  perform t.ok(r.opened and r.clicked_urls = array['https://ncssmyac.github.io/YACquest/'] and not r.bounced and r.name = (select display_name from profiles where id = t.u('dave')) and r.campus = (select campus from profiles where id = t.u('dave')), '0032 drill-down: opened + which link');
  perform t.ok((select bounced from email_campaign_recipients('announcement:00000000-0000-0000-0000-0000000032a1') where email = 'ref2@example.edu'), '0032 drill-down: bounced');
  perform t.ok((select unsubscribed from email_campaign_recipients('announcement:00000000-0000-0000-0000-0000000032a1') where email = 'ref3@example.edu'), '0032 drill-down: unsubscribed');
  perform t.ok(exists (select 1 from email_history_for(t.u('dave')) h where h.label = 'YACquest: Stats test' and h.opened and h.clicked), '0032: per-person email history');
  perform t.eq((email_queue_status()->>'budget')::int, 450, '0032 queue: budget from app_config');
end $$;
:as_service
select email_run_finished('{"sent": 3, "failed": 0, "imap": "error", "imapError": "IMAP is turned off in Gmail"}') \g /dev/null
:as_admin
do $$ declare q json := email_queue_status(); begin
  perform t.ok(q->>'bounceCheck' = 'error' and q->>'bounceError' = 'IMAP is turned off in Gmail' and q->>'nextRunAt' is not null, '0032 queue: last run + bounce check state');
end $$;
:as_alice
do $$ begin
  perform t.throws('select email_stats()', 'forbidden', '0032: participants can''t read email stats');
  perform t.throws($q$select email_campaign_recipients('test')$q$, 'forbidden', '0032: participants can''t drill down');
  perform t.throws(format('select email_history_for(%L)', t.u('dave')), 'forbidden', '0032: participants can''t read someone''s email history');
  perform t.throws('select email_queue_status()', 'forbidden', '0032: participants can''t read the queue');
  perform t.denied('select record_email_bounce(''a@b.co'')', '0032: participants can''t report bounces');
end $$;
rollback;

-- =============================================================================
-- 0033. BREW & QUEST: limited reward events, passes, Latte Night Scholar, Early Bird
-- Check-ins use now() (check_in's window); pass validity + ordering use fixed dates.
-- =============================================================================
:as_super
begin;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'), t.u('carol'), t.u('dave'), t.u('erin'), t.u('ref2'), t.u('ref3'), t.u('ref4'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set referred_by = null where id in (t.u('alice'), t.u('bob'), t.u('carol'), t.u('dave'), t.u('erin'), t.u('ref2'));
update profiles set display_name = v.n from (values ('alice', 'Alice A.'), ('bob', 'Bob'), ('carol', 'Carol'), ('dave', 'Dave'), ('erin', 'Erin')) v(h, n) where id = t.u(v.h);
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000033e1', active_cycle_id(), 'Brew & Quest @ Cup of Joe', 'ncsu', 'active', 'Cup of Joe', now() - interval '10 minutes', now() + interval '2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000033e2', active_cycle_id(), 'Brew & Quest @ Epilogue', 'unc', 'active', 'Epilogue', now() - interval '10 minutes', now() + interval '2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000033e3', active_cycle_id(), 'Plain Social', 'duke', 'active', 'Quad', now() - interval '10 minutes', now() + interval '2 hours', 'home_event'),
  ('00000000-0000-0000-0000-0000000033e4', active_cycle_id(), 'Brew & Quest @ TBD', 'duke', 'active', 'TBD', '2026-12-05 14:00-05', '2026-12-05 16:00-05', 'home_event');
insert into event_secrets (event_id, password) values
  ('00000000-0000-0000-0000-0000000033e1', 'brew1'), ('00000000-0000-0000-0000-0000000033e2', 'brew2'),
  ('00000000-0000-0000-0000-0000000033e3', 'plain3'), ('00000000-0000-0000-0000-0000000033e4', 'brew4')
on conflict (event_id) do update set password = excluded.password;

do $$ begin
  perform t.eq(event_outfit_items('latte_night_scholar'), array['cozy_beanie', 'latte_aplus', 'moonlit_nook'], '0033: Latte Night Scholar = beanie, A+ latte, moonlit study nook');
  perform t.ok((select bool_and(rule_type = 'event') from cosmetics where id in ('cozy_beanie', 'latte_aplus', 'moonlit_nook')), '0033: event-only rule type');
  perform t.ok(gen_secret_word() ~ '^[A-Z]+-[0-9]{2}$', '0033: generated secret word looks like MOCHA-42');
end $$;

-- ---- setup (staff) ----
:as_admin
do $$ declare r json; begin
  r := set_event_reward('00000000-0000-0000-0000-0000000033e1', jsonb_build_object('itemLabel', 'free coffee', 'limit', 3, 'venue', 'Cup of Joe', 'secretWord', ' mocha-42 ',
         'message', 'First quest: meet us at {venue}! The first {limit} people to meet us get {item} on us ☕'));
  perform t.eq(r->>'secretWord', 'MOCHA-42', '0033 setup: secret word trimmed + upper-cased');
  r := set_event_reward('00000000-0000-0000-0000-0000000033e2', jsonb_build_object('limit', 2, 'venue', 'Epilogue', 'message', 'Meet us at Epilogue!'));
  perform t.ok(r->>'secretWord' ~ '^[A-Z]+-[0-9]{2}$' and r->>'itemLabel' = 'free coffee' and r->>'outfitSet' = 'latte_night_scholar', '0033 setup: blank secret word generated; defaults filled');
  perform set_event_reward('00000000-0000-0000-0000-0000000033e4', jsonb_build_object('limit', 2, 'message', 'Duke soon'));
  perform t.eq((select venue from admin_event_rewards() where event_id = '00000000-0000-0000-0000-0000000033e4'), 'TBD', '0033 setup: venue defaults to TBD');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": 0, "message": "x"}')$q$, 'limit', '0033 setup: limit ≥ 1');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": "lots", "message": "x"}')$q$, 'limit', '0033 setup: limit must be a number');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": 3, "message": "x", "outfitSet": "nope"}')$q$, 'outfitSet', '0033 setup: unknown outfit set');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": 3, "message": ""}')$q$, 'message', '0033 setup: message required');
end $$;

-- ---- secret word is staff only ----
:as_alice
do $$ begin
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": 99, "message": "x"}')$q$, 'forbidden', '0033: participants can''t set up rewards');
  perform t.throws('select * from admin_event_rewards()', 'forbidden', '0033: participants can''t read the secret words');
  perform t.throws($q$select admin_event_passes('00000000-0000-0000-0000-0000000033e1')$q$, 'forbidden', '0033: participants can''t read the pass list');
  perform t.throws(format('select admin_mark_pass_used(%L, %L)', '00000000-0000-0000-0000-0000000033e1', t.u('alice')), 'forbidden', '0033: participants can''t mark passes as staff');
  perform t.denied('select count(*) from event_rewards', '0033: event_rewards table not readable');
  perform t.denied('select count(*) from reward_passes', '0033: reward_passes table not readable');
  perform t.denied('select count(*) from event_unlocks', '0033: event_unlocks table not readable');
  perform t.denied(format('select grant_event_reward(%L, %L)', '00000000-0000-0000-0000-0000000033e1', t.u('alice')), '0033: grant_event_reward is internal');
  perform t.ok((select count(*) = 3 and bool_and(to_jsonb(r) - 'event_id' - 'item_label' - 'limit_count' - 'venue' - 'outfit_set' - 'message' = '{}'::jsonb)
                  from event_rewards_public() r where r.event_id::text like '00000000-0000-0000-0000-0000000033e%'),
               '0033: public view has no secret word and no pass counts');
end $$;
:as_anon
do $$ begin
  perform t.denied('select * from event_rewards_public()', '0033: anon can''t read rewards');
  perform t.denied('select my_event_rewards()', '0033: anon can''t read passes');
  perform t.denied($q$select mark_my_pass_used('00000000-0000-0000-0000-0000000033e1')$q$, '0033: anon can''t mark passes');
end $$;

-- ---- check-ins: staff first (outfit + points, never a pass) ----
:as_admin
do $$ declare r json; begin
  r := check_in('00000000-0000-0000-0000-0000000033e1', 'BREW1');
  perform t.eq((r->>'points')::int, tier_points(2), '0033: staff earn the event points (normal rules)');
  perform t.ok(r->'reward'->'items' is not null and json_array_length(r->'reward'->'items') = 3 and (r->'reward'->>'pass') is null, '0033: staff get the outfit but no pass');
  perform t.ok(array['cozy_beanie', 'latte_aplus', 'moonlit_nook'] <@ my_unlocks(), '0033: staff own the outfit');
end $$;
:as_alice
do $$ declare r json; p json; begin
  r := check_in('00000000-0000-0000-0000-0000000033e1', 'brew1');
  p := r->'reward'->'pass';
  perform t.eq((r->>'points')::int, tier_points(2), '0033: participant earns the event points');
  perform t.eq((p->>'passNo')::int, 1, '0033 first-N: first participant gets pass #1 (staff didn''t use one)');
  perform t.ok((p->>'limit')::int = 3 and p->>'venue' = 'Cup of Joe' and p->>'item' = 'free coffee' and p->>'secretWord' = 'MOCHA-42' and p->>'eventTitle' = 'Brew & Quest @ Cup of Joe',
               '0033: pass carries limit, venue, item, secret word');
  perform t.eq(((p->>'validUntil')::timestamptz - (p->>'checkedInAt')::timestamptz), interval '30 minutes', '0033: pass valid 30 minutes after check-in');
  perform t.eq(r->'reward'->>'badge', 'early_bird', '0033: pass holder earns Early Bird');
  perform t.ok((select earned from my_badges() where id = 'early_bird'), '0033: Early Bird shows as earned');
end $$;
:as_bob
do $$ begin
  perform t.eq((check_in('00000000-0000-0000-0000-0000000033e1', 'brew1')->'reward'->'pass'->>'passNo')::int, 2, '0033 first-N: second participant gets #2');
end $$;
:as_carol
do $$ begin
  perform t.eq((check_in('00000000-0000-0000-0000-0000000033e1', 'brew1')->'reward'->'pass'->>'passNo')::int, 3, '0033 first-N: third participant gets #3 (the last one)');
end $$;
:as_dave
do $$ declare r json; begin
  r := check_in('00000000-0000-0000-0000-0000000033e1', 'brew1');
  perform t.eq((r->>'points')::int, tier_points(2), '0033: after the limit, still the event points');
  perform t.ok((r->'reward'->>'pass') is null and (r->'reward'->>'badge') is null, '0033: no pass once the limit is reached');
  perform t.ok(position('MOCHA' in r::text) = 0 and position('limit' in r::text) = 0 and position('issued' in r::text) = 0,
               '0033: people without a pass are never told the secret word or counts');
  perform t.ok(array['cozy_beanie', 'latte_aplus', 'moonlit_nook'] <@ my_unlocks(), '0033: outfit unlocked for everyone who checks in');
  perform t.ok(not (select earned from my_badges() where id = 'early_bird'), '0033: no Early Bird without a pass');
  perform t.eq((select count(*) from my_badges() where id <> 'early_bird'), 16::bigint, '0033: still 16 core badges');
  perform equip_look('cozy_beanie', 'latte_aplus', 'moonlit_nook');
  perform t.ok((select hat = 'cozy_beanie' and accessory = 'latte_aplus' and background = 'moonlit_nook' from profiles where id = t.u('dave')), '0033: "Wear it now" equips all 3 pieces');
  perform t.throws($q$select mark_my_pass_used('00000000-0000-0000-0000-0000000033e1')$q$, 'not_found', '0033: no pass to mark');
  perform t.eq(json_array_length(my_event_rewards()->'passes'), 0, '0033: my_event_rewards: no passes for dave');
end $$;
:as_chair1
do $$ begin
  perform t.ok((check_in('00000000-0000-0000-0000-0000000033e1', 'brew1')->'reward'->>'pass') is null, '0033: chairs never consume a pass');
end $$;
:as_ref2
do $$ begin
  perform t.ok((check_in('00000000-0000-0000-0000-0000000033e3', 'plain3')->>'reward') is null, '0033: normal events unchanged (no reward)');
  perform t.ok(not ('cozy_beanie' = any (my_unlocks())), '0033: outfit not obtainable without a Brew & Quest check-in');
  perform t.throws($q$select equip_look('cozy_beanie', null, null)$q$, 'locked', '0033: can''t wear it without earning it');
end $$;

-- ---- one free item per person across ALL Brew & Quest events ----
:as_alice
do $$ declare r json; begin
  r := check_in('00000000-0000-0000-0000-0000000033e2', 'brew2');
  perform t.ok((r->>'points')::int = tier_points(2) and (r->'reward'->>'pass') is null and json_array_length(r->'reward'->'items') = 3,
               '0033: second Brew & Quest: points + outfit, but no second pass');
end $$;
:as_erin
do $$ begin
  perform t.eq((check_in('00000000-0000-0000-0000-0000000033e2', 'brew2')->'reward'->'pass'->>'passNo')::int, 1, '0033: Epilogue''s first pass goes to the next new person');
end $$;

-- ---- my passes, new-outfit alert, self mark used ----
:as_alice
do $$ declare m json; begin
  m := my_event_rewards();
  perform t.eq(json_array_length(m->'unseen'), 3, '0033 alert: 3 new outfit items unseen');
  perform t.ok(json_array_length(m->'passes') = 1 and m->'passes'->0->>'secretWord' = 'MOCHA-42', '0033: my valid pass (with the secret word) is reachable again');
  perform t.eq(mark_event_unlocks_seen(), 3, '0033 alert: opening the wardrobe marks them seen');
  perform t.eq(json_array_length(my_event_rewards()->'unseen'), 0, '0033 alert: nothing new after that');
  perform t.eq(mark_my_pass_used('00000000-0000-0000-0000-0000000033e1')->>'usedBy', 'self', '0033: slide to mark as used (self)');
  perform t.ok((my_event_rewards()->'passes'->0->>'usedAt') is not null and (my_event_rewards()->'passes'->0->>'secretWord') is null, '0033: used pass no longer shows the secret word');
  perform t.eq(mark_my_pass_used('00000000-0000-0000-0000-0000000033e1')->>'usedBy', 'self', '0033: marking twice is harmless');
end $$;

-- ---- validity (fixed dates) ----
:as_super
update reward_passes set created_at = '2025-12-02 14:15:00-05' where user_id = t.u('bob') and event_id = '00000000-0000-0000-0000-0000000033e1';
do $$ declare p reward_passes; begin
  select * into p from reward_passes where user_id = t.u('bob') and event_id = '00000000-0000-0000-0000-0000000033e1';
  perform t.eq((reward_pass_json(p, false)->>'validUntil')::timestamptz, '2025-12-02 14:45:00-05'::timestamptz, '0033 validity: 2:15 PM check-in → valid until 2:45 PM');
  perform t.ok(not (reward_pass_json(p, false) ? 'secretWord'), '0033: reward_pass_json hides the secret unless asked');
end $$;
:as_bob
do $$ begin
  perform t.throws($q$select mark_my_pass_used('00000000-0000-0000-0000-0000000033e1')$q$, 'expired', '0033 validity: can''t mark an expired pass');
  perform t.ok((my_event_rewards()->'passes'->0->>'secretWord') is null, '0033 validity: expired pass no longer returns the secret word');
end $$;

-- ---- staff: pass list, mark used / undo, can't remove or shrink below issued ----
:as_admin
do $$ declare a json; begin
  perform t.eq(admin_mark_pass_used('00000000-0000-0000-0000-0000000033e1', t.u('carol'))->>'usedBy', 'staff', '0033: staff mark a pass used');
  a := admin_event_passes('00000000-0000-0000-0000-0000000033e1');
  perform t.ok((a->>'limit')::int = 3 and (a->>'issued')::int = 3 and (a->>'used')::int = 2 and a->>'secretWord' = 'MOCHA-42', '0033 door: 3/3 handed out, 2 used, secret word for staff');
  perform t.eq((select string_agg(x->>'displayName', ',' order by (x->>'passNo')::int) from json_array_elements(a->'passes') x), 'Alice A.,Bob,Carol', '0033 door: passes in check-in order');
  perform t.ok(not exists (select 1 from json_array_elements(a->'passes') x where x->>'userId' in (t.u('admin')::text, t.u('chair1')::text, t.u('dave')::text)), '0033 door: staff + late arrivals not on the pass list');
  perform t.ok((admin_mark_pass_used('00000000-0000-0000-0000-0000000033e1', t.u('carol'), false)->>'usedAt') is null, '0033: staff can undo a mistaken tap');
  perform t.eq((select issued from admin_event_rewards() where event_id = '00000000-0000-0000-0000-0000000033e1'), 3, '0033 admin chip: issued count');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', null)$q$, 'has_passes', '0033: can''t remove a reward after passes went out');
  perform t.throws($q$select set_event_reward('00000000-0000-0000-0000-0000000033e1', '{"limit": 2, "message": "x"}')$q$, 'limit', '0033: limit can''t go below passes handed out');
  perform t.ok(set_event_reward('00000000-0000-0000-0000-0000000033e4', null) is null, '0033: unused reward can be removed');
  perform t.ok(not exists (select 1 from admin_event_rewards() where event_id = '00000000-0000-0000-0000-0000000033e4'), '0033: …and it is gone');
end $$;

-- ---- first-N ordering + atomicity at the table level (fixed dates) ----
:as_super
do $$ declare v_state text; r jsonb; begin
  insert into event_rewards (event_id, limit_count, venue, secret_word, outfit_set, message)
  values ('00000000-0000-0000-0000-0000000033e4', 2, 'Duke café', 'CHAI-11', 'latte_night_scholar', 'x');
  r := grant_event_reward('00000000-0000-0000-0000-0000000033e4', t.u('ref2'), '2026-12-05 14:01-05');
  perform t.eq((r->'pass'->>'passNo')::int, 1, '0033 order: 2:01 PM → #1');
  r := grant_event_reward('00000000-0000-0000-0000-0000000033e4', t.u('ref3'), '2026-12-05 14:02-05');
  perform t.eq((r->'pass'->>'passNo')::int, 2, '0033 order: 2:02 PM → #2');
  r := grant_event_reward('00000000-0000-0000-0000-0000000033e4', t.u('ref4'), '2026-12-05 14:03-05');
  perform t.ok(r ? 'items' and not (r ? 'pass'), '0033 order: #3 of a limit of 2 → no pass, never over the limit');
  perform t.eq((select count(*) from reward_passes where event_id = '00000000-0000-0000-0000-0000000033e4'), 2::bigint, '0033: exactly limit_count passes');
  perform t.eq(((r->'pass') is null), true, '0033: no pass info for #3');
  perform t.eq((r->>'alreadyOwned')::boolean, false, '0033: first time → alreadyOwned false (NEW OUTFIT)');
  r := grant_event_reward('00000000-0000-0000-0000-0000000033e4', t.u('ref2'), '2026-12-05 14:04-05');
  perform t.eq((r->>'alreadyOwned')::boolean, true, '0033: owned every piece already → alreadyOwned true');
  perform t.ok(not (r ? 'pass'), '0033: …and no second pass');
  begin
    insert into reward_passes (event_id, user_id, series, pass_no) values ('00000000-0000-0000-0000-0000000033e4', t.u('ref4'), 'x', 2);
  exception when others then v_state := sqlstate; end;
  perform t.eq(v_state, '23505', '0033: unique (event, pass #) — two people can never share a number');
  v_state := null;
  begin
    insert into reward_passes (event_id, user_id, series, pass_no) values ('00000000-0000-0000-0000-0000000033e2', t.u('alice'), 'latte_night_scholar', 9);
  exception when others then v_state := sqlstate; end;
  perform t.eq(v_state, '23505', '0033: unique (series, person) — one free item per person across events');
  perform t.ok(exists (select 1 from admin_actions where action = 'event_reward_set' and details->>'title' = 'Brew & Quest @ Cup of Joe'), '0033 setup: logged in the admin action log');
  perform t.ok(exists (select 1 from admin_actions where action = 'reward_pass_used' and target_user_id = t.u('carol')), '0033: mark used is logged');
  perform t.ok(position('for update' in pg_get_functiondef('public.grant_event_reward(uuid, uuid, timestamptz)'::regprocedure)) > 0, '0033: pass assignment takes a row lock per event');
  perform t.ok((select earned from badges_for(t.u('ref2')) where id = 'early_bird') and not (select earned from badges_for(t.u('ref4')) where id = 'early_bird'), '0033: Early Bird only for pass holders');
end $$;
rollback;

-- =============================================================================
-- 0034. QUICK START sign-ups (own email verification), prize race / roles / emails for unverified
--       people, campaigns, mystery teaser, campus scoreboard, recap card, Finals Study Break quest.
-- Windows and series use fixed dates (p_now); token expiry is moved by hand.
-- =============================================================================
\set as_qs1  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000034a1''; set role authenticated;'
\set as_qs2  'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000034a2''; set role authenticated;'
:as_super
begin;
-- brand-new accounts from here on: no stand-in
alter table auth.users disable trigger on_auth_user_mark_test_verified;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'), t.u('carol'), t.u('dave'), t.u('erin'), t.u('ref2'), t.u('ref3'), t.u('ref4'));
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'chair' where id = t.u('chair1');

-- ---- backfill ----
do $$
declare v_old uuid := '00000000-0000-0000-0000-0000000034f1'; v_new uuid := '00000000-0000-0000-0000-0000000034f2';
begin
  perform t.ok((select quickstart_since is not null from app_config), '0034: quickstart_since cut-off recorded on first run');
  insert into auth.users (id, email, email_confirmed_at, created_at, raw_user_meta_data) values
    (v_old, 'old.timer@example.edu', '2026-10-20 12:00-04', '2026-10-20 11:00-04', '{"handle":"oldtimer","display_name":"Old Timer","campus":"unc"}'),
    (v_new, 'new.comer@example.edu', '2026-11-20 12:00-05', '2026-11-20 12:00-05', '{"handle":"newcomer","display_name":"New Comer","campus":"unc"}');
  perform t.ok((select email_verified_at is null from profiles where id = v_old), '0034: a new row starts unverified');
  perform t.eq(backfill_email_verified('2026-11-01 00:00-04'), 1, '0034 backfill: only accounts created before the cut-off');
  perform t.eq((select email_verified_at from profiles where id = v_old), '2026-10-20 12:00-04'::timestamptz, '0034 backfill: verified at their Supabase confirmation time');
  perform t.ok((select email_verified_at is null from profiles where id = v_new), '0034 backfill: auto-confirmed (quick start) accounts are NOT verified by the backfill');
  perform t.eq(backfill_email_verified('2026-11-01 00:00-04'), 0, '0034 backfill: re-running changes nothing');
end $$;

-- ---- a quick-start sign-up (Supabase "Confirm email" OFF: confirmed inside the sign-up itself) ----
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000034a1', 'Quinn.Q@Example.edu', '{"handle":"quinnq","display_name":"Quinn Q","campus":"unc","avatar":"yak"}'),
  ('00000000-0000-0000-0000-0000000034a2', 'robin@example.edu', '{"handle":"robinr","display_name":"Robin","campus":"duke","avatar":"knight","email_opt_in":"false"}');
update auth.users set email_confirmed_at = created_at + interval '1 second' where id in ('00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2');

do $$
declare m email_messages; v_tok text;
begin
  perform t.ok((select email_verified_at is null from profiles where id = '00000000-0000-0000-0000-0000000034a1'), '0034: Supabase auto-confirm inside the sign-up does NOT verify');
  select * into m from email_messages where kind = 'verify_email' and email = 'quinn.q@example.edu';
  perform t.ok(m.id is not null and m.status = 'queued' and m.priority = 1, '0034: confirmation email queued at sign-up, priority 1');
  perform t.eq(m.subject, 'Confirm your YACquest email', '0034: plain subject, no emoji');
  perform t.ok(m.body_text like 'Hi Quinn,%' and m.body_html like '%Hi Quinn,%', '0034: personalized "Hi {first_name}"');
  perform t.ok(m.body_text ~ '#/verify\?t=[0-9a-f]{48}' and m.body_html like '%Confirm my email%', '0034: link to #/verify?t=<token>');
  perform t.ok(m.body_text not like '%Admin → System%' and m.body_text not like '%Unsubscribe%', '0034: transactional (no staff footer, no unsubscribe)');
  perform t.eq(m.send_before, m.created_at + interval '7 days', '0034: expires with the link (7 days)');
  perform t.ok((select body_text = '' and body_html = '' from email_outbox where id = m.outbox_id), '0034: the link isn''t kept in the outbox copy');
  v_tok := substring(m.body_text from '#/verify\?t=([0-9a-f]+)');
  perform t.ok(not exists (select 1 from email_verify_tokens where token_hash = v_tok), '0034: tokens are stored hashed');
  perform t.ok(exists (select 1 from email_verify_tokens where token_hash = email_token_hash(v_tok) and expires_at = created_at + interval '7 days'), '0034: token valid 7 days');
  perform set_config('t.tok1', v_tok, false);
  perform t.eq((select status from email_messages where kind = 'verify_email' and email = 'robin@example.edu'), 'queued', '0034: confirmation email goes out even with "email me announcements" off');
end $$;

:as_anon
do $$ begin
  perform t.denied('select count(*) from email_verify_tokens', '0034: tokens table not readable');
  perform t.denied('select resend_verification_email()', '0034: anon can''t resend');
  perform t.throws($q$select verify_email_token('not-a-token')$q$, 'invalid', '0034 verify: malformed token');
  perform t.throws($q$select verify_email_token(repeat('ab', 24))$q$, 'invalid', '0034 verify: unknown token');
end $$;
:as_qs1
do $$ begin
  perform t.throws(format('select set_role(%L, ''admin'')', t.u('alice')), 'forbidden', '0034: (sanity) participants can''t set roles');
  perform t.ok(not (select earned from my_badges() where id = 'first_checkin'), '0034: unverified people play normally (badges etc.)');
  perform t.ok((select email_verified_at is null from profiles where id = auth.uid()), '0034: I can see my own email_verified_at');
end $$;

-- ---- unverified: staff roles refused ----
:as_chair1
do $$ begin
  perform t.throws($q$select set_role('00000000-0000-0000-0000-0000000034a1', 'admin')$q$, 'not_verified', '0034 roles: unverified can''t be made admin');
  perform t.throws($q$select set_role('00000000-0000-0000-0000-0000000034a1', 'chair')$q$, 'not_verified', '0034 roles: unverified can''t be made YACquest Chair');
  perform t.throws($q$select transfer_chair('00000000-0000-0000-0000-0000000034a1')$q$, 'not_verified', '0034 roles: no chair hand-over to unverified');
  perform t.ok(position('email_confirmed_at' in pg_get_functiondef('public.set_role(uuid, text)'::regprocedure)) = 0
               and position('email_verified_at' in pg_get_functiondef('public.transfer_chair(uuid)'::regprocedure)) > 0, '0034 roles: checks use email_verified_at, not Supabase''s flag');
end $$;

-- ---- unverified: participant emails skipped (in-app still), verification never skipped ----
:as_admin
do $$ begin
  perform send_announcement('Quick hello', 'Hi there!', 'user', null, '00000000-0000-0000-0000-0000000034a1', true);
end $$;
:as_super
do $$ begin
  perform t.eq((select status from email_messages where kind = 'announcement' and email = 'quinn.q@example.edu'), 'skipped_unverified', '0034 emails: announcement skipped until verified');
  perform t.ok(exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000034a1' and title = 'Quick hello'), '0034 emails: … but the in-app message arrives');
  perform t.ok((select body_text = '' and error like 'Email not confirmed%' from email_messages where kind = 'announcement' and email = 'quinn.q@example.edu'), '0034 emails: skipped rows keep no body');
end $$;

-- ---- prize race skips unverified; verifying refills by crossing time ----
update app_config set prize_goal = 2000, prize_count = 2;
update prize_claims set status = 'revoked', revoked_at = now(), revoke_reason = 'test' where cycle_id = active_cycle_id() and status <> 'revoked';
insert into ledger (cycle_id, user_id, amount, source, reason, created_at) values
  (active_cycle_id(), '00000000-0000-0000-0000-0000000034a1', 2000, 'manual', 'test: Quinn crosses first', '2026-12-01 10:00-05');
insert into ledger (cycle_id, user_id, amount, source, reason, created_at) values
  (active_cycle_id(), t.u('carol'), 2000, 'manual', 'test: Carol crosses second', '2026-12-01 11:00-05');
do $$ begin
  perform t.ok(not exists (select 1 from prize_claims where user_id = '00000000-0000-0000-0000-0000000034a1' and status <> 'revoked'), '0034 prize: unverified person past the goal gets no spot');
  perform t.eq((select spot from prize_claims where user_id = t.u('carol') and status <> 'revoked'), 1, '0034 prize: verified person who crossed later takes spot #1');
  perform t.eq((select count(*) from notifications where user_id = '00000000-0000-0000-0000-0000000034a1' and title = 'Confirm your email to claim a prize spot'), 1::bigint, '0034 prize: one friendly nudge to confirm');
end $$;
-- a second ledger row doesn't nudge again
insert into ledger (cycle_id, user_id, amount, source, reason) values (active_cycle_id(), '00000000-0000-0000-0000-0000000034a1', 5, 'manual', 'test');
do $$ begin
  perform t.eq((select count(*) from notifications where user_id = '00000000-0000-0000-0000-0000000034a1' and title = 'Confirm your email to claim a prize spot'), 1::bigint, '0034 prize: nudge only once');
end $$;

-- ---- verify (anon, token only) ----
:as_anon
do $$ declare r json; begin
  r := verify_email_token(current_setting('t.tok1'));
  perform t.eq(r->>'status', 'verified', '0034 verify: token verifies the email (no login needed)');
  perform t.throws(format('select verify_email_token(%L)', current_setting('t.tok1')), 'used', '0034 verify: single use');
end $$;
:as_super
do $$ begin
  perform t.ok((select email_verified_at is not null from profiles where id = '00000000-0000-0000-0000-0000000034a1'), '0034 verify: email_verified_at set');
  perform t.ok((select used_at is not null from email_verify_tokens where token_hash = email_token_hash(current_setting('t.tok1'))), '0034 verify: token marked used');
  perform t.eq((select spot from prize_claims where user_id = '00000000-0000-0000-0000-0000000034a1' and status <> 'revoked'), 2, '0034 prize: on verify the open spot is filled');
  perform t.eq((select qualified_at from prize_claims where user_id = '00000000-0000-0000-0000-0000000034a1' and status <> 'revoked'), '2026-12-01 10:00-05'::timestamptz, '0034 prize: … with their real (earlier) crossing time, not the verify time');
  perform t.ok(exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000034a1' and title = 'Email confirmed ✓'), '0034 verify: in-app confirmation');
end $$;
:as_chair1
do $$ begin
  perform set_role('00000000-0000-0000-0000-0000000034a1', 'admin');
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000034a1'), 'admin', '0034 roles: verified → can be made admin');
  perform t.ok((select email_verified from list_team() where id = '00000000-0000-0000-0000-0000000034a1'), '0034: list_team shows verified');
  perform set_role('00000000-0000-0000-0000-0000000034a1', 'participant');
end $$;

-- ---- expiry + resend limit ----
:as_super
do $$ declare v_tok text; begin
  v_tok := (select substring(body_text from '#/verify\?t=([0-9a-f]+)') from email_messages where kind = 'verify_email' and email = 'robin@example.edu');
  update email_verify_tokens set expires_at = now() - interval '1 minute' where token_hash = email_token_hash(v_tok);
  perform set_config('t.tok2', v_tok, false);
end $$;
:as_anon
do $$ begin
  perform t.throws(format('select verify_email_token(%L)', current_setting('t.tok2')), 'expired', '0034 verify: expired after 7 days');
end $$;
:as_qs2
do $$ declare r json; begin
  r := resend_verification_email();
  perform t.ok(r->>'sentTo' = 'robin@example.edu' and (r->>'resendsLeft')::int = 2, '0034 resend: new link, 2 left this hour');
  perform resend_verification_email();
  perform resend_verification_email();
  perform t.throws('select resend_verification_email()', 'rate_limit', '0034 resend: 3 per hour');
end $$;
:as_qs1
do $$ begin
  perform t.throws('select resend_verification_email()', 'already_verified', '0034 resend: nothing to do once verified');
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from email_verify_tokens where user_id = '00000000-0000-0000-0000-0000000034a2'), 4::bigint, '0034 resend: sign-up + 3 resends');
  perform t.eq((select count(*) from email_messages where kind = 'verify_email' and email = 'robin@example.edu'), 4::bigint, '0034 resend: each one is an email');
  update email_verify_tokens set created_at = now() - interval '61 minutes' where user_id = '00000000-0000-0000-0000-0000000034a2';
end $$;
:as_qs2
do $$ begin
  perform t.ok(resend_verification_email() is not null, '0034 resend: allowed again after an hour');
end $$;

-- ---- global cap, Supabase confirmation later, bootstrap chair held back ----
:as_super
do $$ begin
  update app_config set verify_emails_per_hour = (select count(*) from email_verify_tokens where created_at > now() - interval '1 hour');
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000034a3', 'flood@example.edu', '{"handle":"floodx","display_name":"Flood","campus":"unc"}');
  perform t.ok(not exists (select 1 from email_verify_tokens where user_id = '00000000-0000-0000-0000-0000000034a3'), '0034: global hourly cap stops sign-up emails (sign-up still works)');
  perform t.ok(exists (select 1 from profiles where id = '00000000-0000-0000-0000-0000000034a3'), '0034: … the account exists');
  update app_config set verify_emails_per_hour = 150;
  -- confirmed through Supabase an hour after signing up (the "Confirm email ON" window)
  update auth.users set created_at = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000034a3';
  update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000034a3';
  perform t.ok((select email_verified_at is not null from profiles where id = '00000000-0000-0000-0000-0000000034a3'), '0034: a later Supabase confirmation verifies too');
  -- a bootstrap YACquest Chair email signing up unverified
  update app_config set max_chairs = 9;
  insert into chair_bootstrap (email) values ('new.chair@example.edu') on conflict do nothing;
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000034c1', 'new.chair@example.edu', '{"handle":"newchair","display_name":"New Chair","campus":"duke"}');
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000034c1'), 'participant', '0034: bootstrap chair email starts as a participant until verified');
  perform t.eq((select role from quickstart_pending_roles where user_id = '00000000-0000-0000-0000-0000000034c1'), 'chair', '0034: … the seat is held');
  perform t.ok(mark_email_verified('00000000-0000-0000-0000-0000000034c1', now()), '0034: verifying');
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000034c1'), 'chair', '0034: … gives the YACquest Chair seat');
end $$;

-- ---- campaigns ----
:as_alice
do $$ declare l json; begin
  l := reward_campaigns_list();
  perform t.ok(exists (select 1 from json_array_elements(l) x where x->>'id' = 'brew_quest_2026' and x->>'passName' = 'Coffee Pass' and x->>'emoji' = '☕'
                         and x->>'itemLabel' = 'free coffee' and x->>'outfitSet' = 'latte_night_scholar'), '0034 campaigns: Brew & Quest 2026 is the default');
  perform t.throws($q$select save_reward_campaign('{"name":"Snack Attack","outfitSet":"latte_night_scholar"}')$q$, 'forbidden', '0034 campaigns: participants can''t save');
end $$;
:as_super
insert into cosmetics (id, slot, name, rule_type, rule_value, sort_order) values ('test_snack_hat', 'hat', 'Snack Hat', 'event', 'snack_set', 299);
:as_admin
do $$ declare c json; begin
  perform t.throws($q$select save_reward_campaign('{"name":"Brew Again","outfitSet":"latte_night_scholar"}')$q$, 'outfitSet', '0034 campaigns: one campaign per outfit set');
  perform t.throws($q$select save_reward_campaign('{"name":"Snack","outfitSet":"nope"}')$q$, 'outfitSet', '0034 campaigns: unknown outfit set');
  c := save_reward_campaign('{"name":"Snack Attack 2027","itemLabel":"free snack","passName":"Snack Pass","emoji":"🍪","outfitSet":"snack_set"}');
  perform t.ok(c->>'id' = 'snack_attack_2027' and c->>'passName' = 'Snack Pass' and c->>'message' like '%🍪', '0034 campaigns: saved with a slug id and a default message');
  perform delete_reward_campaign('snack_attack_2027');
  perform t.ok(not exists (select 1 from json_array_elements(reward_campaigns_list()) x where x->>'id' = 'snack_attack_2027'), '0034 campaigns: unused campaign deleted');
end $$;

-- ---- a Brew & Quest series (3 events) for teaser / scoreboard / recap / pass labels ----
:as_super
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-0000000034e1', active_cycle_id(), 'Brew & Quest @ Cup of Joe', 'ncsu', 'active', 'Cup of Joe', '2026-12-02 14:00-05', '2026-12-02 16:00-05', 'home_event'),
  ('00000000-0000-0000-0000-0000000034e2', active_cycle_id(), 'Brew & Quest @ Epilogue', 'unc', 'active', 'Epilogue', '2026-12-03 14:00-05', '2026-12-03 16:00-05', 'home_event'),
  ('00000000-0000-0000-0000-0000000034e3', active_cycle_id(), 'Brew & Quest @ Duke', 'duke', 'active', 'TBD', '2026-12-05 14:00-05', '2026-12-05 16:00-05', 'home_event');
insert into event_rewards (event_id, limit_count, venue, secret_word, outfit_set, message) values
  ('00000000-0000-0000-0000-0000000034e1', 10, 'Cup of Joe', 'MOCHA-11', 'latte_night_scholar', 'x'),
  ('00000000-0000-0000-0000-0000000034e2', 30, 'Epilogue', 'LATTE-22', 'latte_night_scholar', 'x'),
  ('00000000-0000-0000-0000-0000000034e3', 6, 'TBD', 'CHAI-33', 'latte_night_scholar', 'x');
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason, created_at) values
  (active_cycle_id(), t.u('bob'),   20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e2', 'Checked in', '2026-12-03 14:05-05'),
  (active_cycle_id(), t.u('dave'),  20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e2', 'Checked in', '2026-12-03 14:06-05'),
  (active_cycle_id(), t.u('ref2'),  20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e2', 'Checked in', '2026-12-03 14:07-05'),
  (active_cycle_id(), t.u('erin'),  20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e1', 'Checked in', '2026-12-02 14:05-05'),
  (active_cycle_id(), t.u('alice'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e3', 'Checked in', '2026-12-05 14:05-05'),
  (active_cycle_id(), t.u('admin'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-0000000034e3', 'Checked in', '2026-12-05 14:06-05');
insert into reward_passes (event_id, user_id, series, pass_no, created_at) values
  ('00000000-0000-0000-0000-0000000034e2', t.u('bob'), 'latte_night_scholar', 1, '2026-12-03 14:05-05'),
  ('00000000-0000-0000-0000-0000000034e2', t.u('dave'), 'latte_night_scholar', 2, '2026-12-03 14:06-05');
update profiles set hat = 'cozy_beanie', accessory = 'latte_aplus' where id = t.u('bob');

:as_anon
do $$ declare r json; begin
  r := reward_teaser('2026-11-20 12:00-05');
  perform t.eq(json_array_length(r), 1, '0034 teaser: series starting within 14 days is shown (anon OK)');
  perform t.ok(r->0->>'outfitSet' = 'latte_night_scholar' and r->0->>'name' = 'Brew & Quest' and r->0->>'emoji' = '☕'
               and json_array_length(r->0->'events') = 3, '0034 teaser: name, emoji, outfit set, 3 campuses');
  perform t.ok(position('Cup of Joe' in r::text) = 0 and position('MOCHA' in r::text) = 0 and position('limit' in r::text) = 0, '0034 teaser: no venue, secret or counts');
  perform t.eq(json_array_length(reward_teaser('2026-11-10 12:00-05')), 0, '0034 teaser: hidden more than 14 days before');
  perform t.eq(json_array_length(reward_teaser('2026-12-06 12:00-05')), 0, '0034 teaser: hidden after the last event');
  perform t.denied('select reward_scoreboard()', '0034 scoreboard: anon can''t read it');
end $$;
:as_alice
do $$ declare s json; begin
  perform t.ok(reward_scoreboard('2026-11-28 12:00-05') is null, '0034 scoreboard: hidden more than 3 days before the first event');
  s := reward_scoreboard('2026-11-29 15:00-05');
  perform t.ok(s is not null and s->>'name' = 'Brew & Quest' and s->>'campaign' = 'Brew & Quest 2026' and (s->>'events')::int = 3, '0034 scoreboard: on from 3 days before the first event');
  s := reward_scoreboard('2026-12-05 18:00-05');
  perform t.eq((select string_agg((x->>'campus') || '=' || (x->>'count'), ',') from json_array_elements(s->'campuses') x), 'duke=1,unc=3,ncsu=1',
               '0034 scoreboard: participant check-ins by campus (staff not counted)');
  perform t.ok(reward_scoreboard('2026-12-06 15:00-05') is not null, '0034 scoreboard: still on 1 day after the last event');
  perform t.ok(reward_scoreboard('2026-12-06 17:00-05') is null, '0034 scoreboard: off after that');
  perform t.throws($q$select admin_event_recap('00000000-0000-0000-0000-0000000034e2')$q$, 'forbidden', '0034 recap: staff only');
end $$;
:as_admin
do $$ declare r json; begin
  r := admin_event_recap('00000000-0000-0000-0000-0000000034e2');
  perform t.ok(r->>'title' = 'Brew & Quest @ Epilogue' and r->>'venue' = 'Epilogue' and r->>'campus' = 'unc' and (r->>'attendees')::int = 3, '0034 recap: title, venue, campus, attendees');
  perform t.ok((r->'reward'->>'given')::int = 2 and r->'reward'->>'itemLabel' = 'free coffee' and r->'reward'->>'emoji' = '☕', '0034 recap: free items given');
  perform t.eq(json_array_length(r->'characters'), 3, '0034 recap: one character per check-in (up to 12)');
  perform t.ok(r->'characters'->0->>'avatar' is not null and r->'characters'->0->>'hat' = 'cozy_beanie', '0034 recap: characters wear their look (first check-in first)');
  perform t.ok(position('Bob' in r::text) = 0 and position('handle' in r::text) = 0 and position('example.edu' in r::text) = 0, '0034 recap: no names (privacy)');
  perform t.eq(admin_event_recap('00000000-0000-0000-0000-0000000034e3')->>'venue', 'Duke', '0034 recap: venue TBD → event location');
  perform t.throws($q$select delete_reward_campaign('brew_quest_2026')$q$, 'in_use', '0034 campaigns: can''t delete a campaign events use');
end $$;
:as_super
do $$ declare p reward_passes; j jsonb; begin
  select * into p from reward_passes where user_id = t.u('bob') and event_id = '00000000-0000-0000-0000-0000000034e2';
  j := reward_pass_json(p, false);
  perform t.ok(exists (select 1 from admin_actions where action = 'reward_campaign_saved' and details->>'name' = 'Snack Attack 2027'), '0034 campaigns: logged');
  perform t.ok(j->>'passName' = 'Coffee Pass' and j->>'emoji' = '☕' and j->>'outfitSet' = 'latte_night_scholar', '0034: passes carry the campaign''s labels');
end $$;

-- ---- Finals Study Break quest ----
do $$ begin
  perform t.ok(exists (select 1 from activities where id = 'finals_study_break' and tier = 3 and method = 'screenshot'), '0034 finals: Tier 3 screenshot quest');
  perform t.ok(quest_open('finals_study_break', '2026-12-01 00:05-05') and quest_open('finals_study_break', '2026-12-18 23:55-05'), '0034 finals: open Dec 1–18, 2026 (New York days)');
  perform t.ok(not quest_open('finals_study_break', '2026-11-30 23:55-05') and not quest_open('finals_study_break', '2026-12-19 00:05-05'), '0034 finals: closed outside');
  perform t.ok(quest_open('finals_study_break', '2027-04-20 09:00-04') and quest_open('finals_study_break', '2027-05-01 21:00-04') and not quest_open('finals_study_break', '2027-05-02 09:00-04'), '0034 finals: open Apr 20 – May 1, 2027');
  perform t.ok(quest_open('repost', '2026-07-04 12:00-04'), '0034 finals: other quests have no window');
  delete from submissions where user_id = t.u('ref3');
  delete from quest_windows where activity_id = 'finals_study_break' and starts_on <= (now() at time zone 'America/New_York')::date and ends_on >= (now() at time zone 'America/New_York')::date;
end $$;
:as_ref3
do $$ begin
  perform t.eq(can_submit('finals_study_break'), 'This quest is only open during finals season. It’ll be back!', '0034 finals: can''t submit outside finals season');
end $$;
:as_super
insert into quest_windows (activity_id, starts_on, ends_on) values ('finals_study_break', ((now() at time zone 'America/New_York')::date - 1), ((now() at time zone 'America/New_York')::date + 1));
:as_ref3
do $$ begin
  perform t.ok(can_submit('finals_study_break') is null, '0034 finals: open during the window');
end $$;
:as_super
insert into submissions (cycle_id, user_id, activity_id, image_path, note) values (active_cycle_id(), t.u('ref3'), 'repost', t.u('ref3') || '/x.jpg', '');
:as_ref3
do $$ begin
  perform t.eq(can_submit('finals_study_break'), 'Digital quests are limited to 1 per week. Come back Monday!', '0034 finals: counts toward the weekly digital limit');
end $$;
:as_super
rollback;

-- =============================================================================
-- 0037. EMAIL RETENTION PURGE, EMAILED (mailto) UNSUBSCRIBES, TEST EMAIL GREETING
--       (everything rolled back afterwards)
-- =============================================================================
begin;
:as_super
delete from email_purge_runs;
delete from prize_claims where cycle_id = active_cycle_id();
update report_settings set prize_alerts_enabled = false;   -- this section writes its own alerts below
update profiles set email_opt_in = true where id in (t.u('carol'), t.u('dave'));
insert into prize_claims (id, cycle_id, spot, user_id, display_name, campus, status, contact) values
  ('00000000-0000-0000-0000-0000000037c1', active_cycle_id(), 1, t.u('alice'), 'Alice A.', 'duke', 'info_submitted', '{"fullName":"Alice Adams","address":"1 Main St"}'),
  ('00000000-0000-0000-0000-0000000037c2', active_cycle_id(), 2, t.u('bob'), 'Bob', 'unc', 'info_submitted', '{"fullName":"Bob B","address":"2 Main St"}');
-- (created_at set explicitly; the outbox trigger copies it to each per-recipient message)
insert into email_outbox (kind, to_emails, subject, body_text, body_html, dedupe_key, created_at) values
  ('test',          '{staff37@example.edu}', 'old',      'old body',     '<p>old</p>',     't37:old',     now() - interval '13 months'),
  ('test',          '{staff37@example.edu}', 'recent',   'recent body',  '<p>recent</p>',  't37:recent',  now() - interval '11 months'),
  ('prize_info',    '{staff37@example.edu}', 'pi old',   'Address: 2 Main St', '<p>2 Main St</p>', 'prize_info:00000000-0000-0000-0000-0000000037c2:a', now() - interval '31 days'),
  ('prize_info',    '{staff37@example.edu}', 'pi new',   'Address: 2 Main St', '<p>2 Main St</p>', 'prize_info:00000000-0000-0000-0000-0000000037c2:b', now() - interval '29 days'),
  ('prize_qualified','{staff37@example.edu}', 'pq new',  'Bob won',      '<p>Bob won</p>', 'prize_qualified:00000000-0000-0000-0000-0000000037c2', now() - interval '29 days'),
  ('prize_info',    '{staff37@example.edu}', 'pi ful',   'Address: 1 Main St', '<p>1 Main St</p>', 'prize_info:00000000-0000-0000-0000-0000000037c1:a', now() - interval '2 days'),
  ('prize_info',    '{staff37@example.edu}', 'pi queued','Address: 1 Main St', '<p>1 Main St</p>', 'prize_info:00000000-0000-0000-0000-0000000037c1:b', now() - interval '40 days'),
  ('weekly_report', '{staff37@example.edu}', 'wr old',   'Feedback: Alice said hi', '<p>Alice</p>', 't37:wr-old', now() - interval '31 days'),
  ('weekly_report', '{staff37@example.edu}', 'wr new',   'Feedback: Bob said hi',   '<p>Bob</p>',   't37:wr-new', now() - interval '1 day'),
  ('announcement',  '{carol@example.edu}',   'ann old',  'Hello',        '<p>Hello</p>',   't37:ann-old', now() - interval '31 days');
-- everything went out except 'pi queued' (still waiting) and 'wr old', which failed for good (5 tries)
update email_messages m set status = 'sent', sent_at = m.created_at
  from email_outbox o where o.id = m.outbox_id and o.dedupe_key like any (array['t37:%', 'prize_%']) and o.subject not in ('pi queued', 'wr old');
update email_messages m set status = 'failed', attempts = 5, error = 'x'
  from email_outbox o where o.id = m.outbox_id and o.subject = 'wr old';
update email_messages m set status = 'queued'
  from email_outbox o where o.id = m.outbox_id and o.subject = 'pi queued';
update email_outbox set status = case when subject = 'pi queued' then 'pending' when subject = 'wr old' then 'failed' else 'sent' end
 where dedupe_key like any (array['t37:%', 'prize_%:00000000-0000-0000-0000-000000003%']);
insert into email_events (message_id, user_id, type, created_at)
select m.id, null, 'open', x.at
  from email_messages m join email_outbox o on o.id = m.outbox_id,
       (values (now() - interval '13 months' + interval '1 hour'), (now() - interval '1 day')) x(at)
 where o.dedupe_key = 't37:recent';
insert into email_verify_tokens (token_hash, user_id, email, reason, created_at, expires_at, used_at) values
  ('t37-used-old',    t.u('dave'), 'dave@example.edu', 'signup', now() - interval '31 days', now() - interval '24 days', now() - interval '30 days'),
  ('t37-expired-old', t.u('dave'), 'dave@example.edu', 'signup', now() - interval '40 days', now() - interval '33 days', null),
  ('t37-unused-old',  t.u('dave'), 'dave@example.edu', 'signup', now() - interval '31 days', now() + interval '1 day',   null),
  ('t37-used-new',    t.u('dave'), 'dave@example.edu', 'resend', now() - interval '5 days',  now() + interval '2 days',  now() - interval '4 days');

do $$ begin
  perform t.eq(email_keep_log(), interval '12 months', '0037: email log kept 12 months (named constant)');
  perform t.eq(email_keep_sensitive_body(), interval '30 days', '0037: sensitive contents kept 30 days (named constant)');
  perform t.eq(email_keep_verify_tokens(), interval '30 days', '0037: used/expired confirmation tokens kept 30 days (named constant)');
  perform t.eq(email_purge_every(), interval '1 day', '0037: purge at most once a day (named constant)');
  perform t.eq((select count(*) from email_messages m join email_outbox o on o.id = m.outbox_id where o.dedupe_key like 't37:%' or o.dedupe_key like 'prize_%:00000000-0000-0000-0000-000000003%'), 10::bigint, '0037 setup: one message per test email');
end $$;

-- ---- access: service role only ----
:as_anon
do $$ begin
  perform t.denied('select purge_email_data()', '0037: anon cannot run the purge');
  perform t.denied($q$select unsubscribe_by_email('carol@example.edu')$q$, '0037: anon cannot call unsubscribe_by_email');
  perform t.denied('select count(*) from email_purge_runs', '0037: anon cannot read purge runs');
end $$;
:as_alice
do $$ begin
  perform t.denied('select purge_email_data()', '0037: participants cannot run the purge');
  perform t.denied($q$select unsubscribe_by_email('carol@example.edu')$q$, '0037: participants cannot call unsubscribe_by_email');
end $$;
:as_chair1
do $$ begin
  perform t.denied('select purge_email_data()', '0037: chairs cannot run the purge');
  perform t.denied($q$select unsubscribe_by_email('carol@example.edu')$q$, '0037: chairs cannot call unsubscribe_by_email');
  perform t.denied('select count(*) from email_purge_runs', '0037: chairs cannot read purge runs directly');
end $$;

-- ---- fulfilment empties that winner's prize alerts right away (not ones still waiting to go out) ----
:as_chair1
select mark_fulfilled(1) \g /dev/null
:as_super
do $$ begin
  perform t.ok((select body_text = '' and body_html = '' and body_purged_at is not null from email_outbox where subject = 'pi ful'), '0037 fulfilment: prize alert contents emptied in the outbox');
  perform t.ok((select bool_and(m.body_text = '' and m.body_html = '' and m.body_purged_at is not null) from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'pi ful'),
               '0037 fulfilment: and in the per-recipient copy');
  perform t.ok((select body_text like '%1 Main St%' from email_outbox where subject = 'pi queued'), '0037 fulfilment: an alert still waiting to go out keeps its contents');
  perform t.ok((select bool_and(m.body_text like '%1 Main St%') from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'pi queued'), '0037 fulfilment: (its message too)');
  perform t.ok((select body_text like '%2 Main St%' from email_outbox where subject = 'pi new'), '0037 fulfilment: another winner''s alert is untouched');
  perform t.eq((select count(*) from email_purge_runs), 0::bigint, '0037 fulfilment: not a purge run');
end $$;

-- ---- the daily purge ----
:as_service
do $$ declare r jsonb; begin
  r := purge_email_data();
  perform set_config('t.purge', r::text, false);
  perform t.ok(r->>'skipped' is null, '0037 purge: runs');
end $$;
:as_super
do $$ declare r jsonb := current_setting('t.purge')::jsonb; begin
  perform t.ok(not exists (select 1 from email_outbox where dedupe_key = 't37:old'), '0037 purge: outbox row older than 12 months deleted');
  perform t.ok(not exists (select 1 from email_messages where subject = 'old' and email = 'staff37@example.edu'), '0037 purge: its message deleted');
  perform t.ok(exists (select 1 from email_outbox where dedupe_key = 't37:recent' and body_text = 'recent body'), '0037 purge: 11-month-old test email kept as is');
  perform t.ok(exists (select 1 from email_messages where subject = 'recent' and email = 'staff37@example.edu'), '0037 purge: its message kept');
  perform t.eq((select count(*) from email_events e join email_messages m on m.id = e.message_id where m.subject = 'recent' and m.email = 'staff37@example.edu'), 1::bigint,
               '0037 purge: event older than 12 months deleted, recent one kept');
  perform t.ok((r->>'events')::int >= 1 and (r->>'outbox')::int >= 1, '0037 purge: counts reported');
  perform t.ok((select body_text = '' and body_html = '' and body_purged_at is not null from email_outbox where subject = 'pi old'), '0037 purge: prize_info contents emptied after 30 days');
  perform t.ok((select bool_and(m.body_text = '' and m.body_html = '') from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'pi old'), '0037 purge: (its message too)');
  perform t.ok((select body_text like '%2 Main St%' and body_purged_at is null from email_outbox where subject = 'pi new'), '0037 purge: 29-day-old prize_info of an undelivered prize kept');
  perform t.ok((select body_text = 'Bob won' from email_outbox where subject = 'pq new'), '0037 purge: 29-day-old prize_qualified kept');
  perform t.ok((select body_text like '%1 Main St%' from email_outbox where subject = 'pi queued'), '0037 purge: a prize alert still waiting to go out is never emptied');
  perform t.ok((select body_text = '' and body_purged_at is not null from email_outbox where subject = 'wr old'), '0037 purge: weekly report contents emptied after 30 days');
  perform t.ok((select bool_and(m.body_text = '' and m.body_purged_at is not null) from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'wr old'),
               '0037 purge: (its failed-for-good message too)');
  perform t.ok((select body_text like '%Bob said hi%' from email_outbox where subject = 'wr new'), '0037 purge: this week''s report kept');
  perform t.ok((select bool_and(m.body_text <> '' and m.body_purged_at is null) from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'ann old'),
               '0037 purge: member emails keep their contents (deleted after 12 months instead)');
  perform t.ok(not exists (select 1 from email_verify_tokens where token_hash in ('t37-used-old', 't37-expired-old')), '0037 purge: used / expired confirmation tokens older than 30 days deleted');
  perform t.ok((select count(*) = 2 from email_verify_tokens where token_hash in ('t37-unused-old', 't37-used-new')), '0037 purge: unexpired or recent tokens kept');
  perform t.eq((r->>'verifyTokens')::int, 2, '0037 purge: token count reported');
  perform t.eq((select count(*) from email_purge_runs), 1::bigint, '0037 purge: run logged');
end $$;
:as_service
do $$ declare r jsonb; begin
  r := purge_email_data();
  perform t.eq(r->>'skipped', 'ran_today', '0037 purge: at most once a day');
  perform t.ok(enqueue_weekly_report_if_due() is not null, '0037: the per-run call still works while the purge is skipped');
  r := purge_email_data(now() + interval '25 hours');
  perform t.ok(r->>'skipped' is null, '0037 purge: runs again the next day');
  r := purge_email_data(now(), true);
  perform t.ok(r->>'skipped' is null, '0037 purge: p_force skips the once-a-day check');
end $$;
:as_super
delete from email_purge_runs;
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.eq((select count(*) from email_purge_runs), 1::bigint, '0037: enqueue_weekly_report_if_due (the send-emails per-run call) runs the purge');
end $$;
-- a purge failure never blocks sending
create function t.purge_boom() returns void language plpgsql as $$ begin raise exception 'boom'; end $$;
alter function public.purge_email_data(timestamptz, boolean) rename to purge_email_data_real;
create function public.purge_email_data(p_now timestamptz default now(), p_force boolean default false) returns jsonb
  language plpgsql as $$ begin perform t.purge_boom(); return null; end $$;
grant usage on schema t to service_role;
grant execute on function t.purge_boom() to service_role;
:as_service
do $$ begin
  perform t.ok(enqueue_weekly_report_if_due() is not null, '0037: a failing purge never blocks enqueue_weekly_report_if_due');
end $$;
:as_super
drop function public.purge_email_data(timestamptz, boolean);
alter function public.purge_email_data_real(timestamptz, boolean) rename to purge_email_data;

-- ---- Retry refuses emptied emails ----
select set_config('t.wrold', (select m.id::text from email_messages m join email_outbox o on o.id = m.outbox_id where o.subject = 'wr old'), false) \g /dev/null
:as_chair1
do $$ begin
  perform t.throws(format('select retry_email(%L)', current_setting('t.wrold')),
                   'purged', '0037: Retry refuses an email whose contents were emptied');
end $$;

-- ---- unsubscribe_by_email (List-Unsubscribe mailto) ----
:as_service
do $$ begin
  perform t.eq(unsubscribe_by_email('  Carol@Example.EDU '), true, '0037 mailto: known address (any case, spaces) → true');
  perform t.eq(unsubscribe_by_email('carol@example.edu'), true, '0037 mailto: again → still true (idempotent)');
  perform t.eq(unsubscribe_by_email('nobody37@example.edu'), false, '0037 mailto: unknown address → false');
  perform t.eq(unsubscribe_by_email('not an email'), false, '0037 mailto: garbage → false');
  perform t.eq(unsubscribe_by_email(null), false, '0037 mailto: null → false');
end $$;
:as_super
do $$ begin
  perform t.ok((select not email_opt_in from profiles where id = t.u('carol')), '0037 mailto: emails turned off');
  perform t.eq((select count(*) from email_events where user_id = t.u('carol') and type = 'unsubscribe' and detail = 'mailto'), 1::bigint, '0037 mailto: exactly one unsubscribe event (detail mailto)');
  perform t.ok((select email_opt_in from profiles where id = t.u('dave')), '0037 mailto: nobody else touched');
end $$;
:as_service
select email_run_finished('{"sent": 1, "failed": 0, "bounces": 0, "unsubscribes": 2, "imap": "ok"}') \g /dev/null
:as_super
do $$ begin
  perform t.eq((select unsubscribes from email_runs order by ran_at desc, id desc limit 1), 2, '0037: run stats record mailto unsubscribes');
end $$;

-- ---- test email greets with the first name ----
update profiles set display_name = 'Iesha Landis' where id = t.u('chair1');
:as_chair1
select send_test_email() \g /dev/null
:as_super
do $$ begin
  perform t.ok((select body_text like 'Hi Iesha,%' and position('Landis' in body_text) = 0 and position('Hi Iesha,' in body_html) > 0
                  from email_outbox where kind = 'test' order by created_at desc, id limit 1), '0037: test email says "Hi Iesha," (first name)');
end $$;
rollback;

-- =============================================================================
-- 0038. ANNOUNCEMENT SAFEGUARDS: weekly all-member email cap, recipient count,
--       10-minute cancel window
-- =============================================================================

-- ---- concurrency: two staff race for the last slot (two real sessions via dblink; cleaned up after) ----
:as_super
create extension if not exists dblink schema t;
update profiles set role = 'admin' where id = t.u('bob');
update app_config set announce_all_email_weekly_cap = announce_all_emails_used(now()) + 1, announce_email_hold_minutes = 10;
do $$
declare
  v_conn text := format('host=%s port=%s dbname=%s user=postgres', split_part(current_setting('unix_socket_directories'), ',', 1),
                        current_setting('port'), current_database());
  v_as   text := 'set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000b0''; set role authenticated';
  v_err  text;
  v_n    int;
begin
  perform t.dblink_connect('race_a', v_conn);
  perform t.dblink_connect('race_b', v_conn);
  perform t.dblink_exec('race_a', v_as);
  perform t.dblink_exec('race_b', v_as);
  perform t.dblink_exec('race_a', 'begin');
  perform * from t.dblink('race_a', $q$select send_announcement('Race A', 'First!', 'all', null, null, true)::text$q$) as x(r text);
  -- B asks for the same last slot while A hasn't committed yet: it must wait for A's lock
  perform t.dblink_send_query('race_b', $q$select send_announcement('Race B', 'Second!', 'all', null, null, true)::text$q$);
  perform pg_sleep(0.3);
  perform t.ok(t.dblink_is_busy('race_b') = 1, '0038 cap race: the second sender waits on the advisory lock');
  perform t.dblink_exec('race_a', 'commit');
  perform * from t.dblink_get_result('race_b', false) as x(r text);
  v_err := t.dblink_error_message('race_b');
  perform t.ok(v_err like '%email_cap: 1 all-member announcement email has already gone out this week (resets Monday).%' or v_err like '%email_cap: % all-member announcement emails have already gone out this week (resets Monday).%',
               '0038 cap race: … and once the first commits, the second is refused (email_cap)');
  perform t.dblink_disconnect('race_a');
  perform t.dblink_disconnect('race_b');
  select count(*) into v_n from announcements where title in ('Race A', 'Race B');
  perform t.eq(v_n, 1, '0038 cap race: exactly one of the two was posted');
end $$;
-- clean up the committed race send
delete from notifications where announcement_id in (select id from announcements where title = 'Race A');
delete from email_outbox where dedupe_key in (select 'announcement:' || id from announcements where title = 'Race A');
-- (its admin_actions row stays: the log is append-only)
delete from announcements where title = 'Race A';
update app_config set announce_all_email_weekly_cap = 3;
drop extension dblink;

begin;
:as_super
-- a clean week: older sends move back a month, the queue is empty, ref2 is a second (plain) admin
update announcements set created_at = created_at - interval '30 days';
update email_messages set status = 'sent', sent_at = now() - interval '3 days', claimed_at = null where status in ('queued', 'sending', 'failed');
update app_config set email_daily_budget = 450, email_reserve = 50, announce_all_email_weekly_cap = 3, announce_email_hold_minutes = 10;
update profiles set role = 'admin' where id in (t.u('bob'), t.u('ref2'));
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set email_opt_in = true, email_bounced = false where id in (t.u('alice'), t.u('carol'), t.u('dave'), t.u('frank'));
update profiles set email_opt_in = false where id = t.u('erin');
update profiles set email_bounced = true where id = t.u('frank');
update profiles set email_opt_in = true where id = t.u('unver');
select set_config('t.everyone', (select count(*) from profiles)::text, false) \g /dev/null

-- ---- the cap message, word for word ----
do $$ begin
  perform t.eq(announce_cap_message(3), '3 all-member announcement emails have already gone out this week (resets Monday). You can still post it in the app, or send the email to one campus.', '0038: the friendly cap message');
  perform t.eq(announce_cap_message(1), '1 all-member announcement email has already gone out this week (resets Monday). You can still post it in the app, or send the email to one campus.', '0038: cap message, singular');
end $$;

-- ---- week boundary in New York time ----
insert into announcements (title, body, audience, send_email, recipient_count, email_count, created_by, created_at) values
  ('Sun late', 'x', 'all', true, 5, 5, t.u('bob'), '2030-03-10 23:59:59 America/New_York'),
  ('Mon zero', 'x', 'all', true, 5, 5, t.u('bob'), '2030-03-11 00:00:00 America/New_York'),
  ('Mon campus', 'x', 'campus', true, 5, 5, t.u('bob'), '2030-03-11 09:00:00 America/New_York'),
  ('Mon in-app', 'x', 'all', false, 5, 0, t.u('bob'), '2030-03-11 09:00:00 America/New_York'),
  ('Mon nobody', 'x', 'all', true, 5, 0, t.u('bob'), '2030-03-11 09:00:00 America/New_York');
update announcements set campus = 'duke' where title = 'Mon campus';
do $$ begin
  perform t.eq(announce_week_start('2030-03-11 03:30+00'), '2030-03-04 00:00 America/New_York'::timestamptz, '0038 week: Sunday 11:30 PM in New York (already Monday in UTC) is still last week');
  perform t.eq(announce_week_start('2030-03-11 04:00+00'), '2030-03-11 00:00 America/New_York'::timestamptz, '0038 week: Monday 00:00 New York starts the new week (EDT, right after the DST change)');
  perform t.eq(announce_all_emails_used('2030-03-10 12:00 America/New_York'), 1, '0038 week: Sunday 23:59:59 counts in its own week');
  perform t.eq(announce_all_emails_used('2030-03-11 00:30 America/New_York'), 1, '0038 week: … not in the next one; Monday 00:00 counts there (campus, in-app-only and "emailed nobody" don''t count)');
  perform t.eq(announce_all_emails_used('2030-03-17 23:59 America/New_York'), 1, '0038 week: still counted on the following Sunday night');
  perform t.eq(announce_all_emails_used('2030-03-18 00:00 America/New_York'), 0, '0038 week: resets Monday 00:00');
  perform t.eq(announce_week_end('2030-03-06 12:00 America/New_York'), '2030-03-11 00:00 America/New_York'::timestamptz, '0038 week: the week ends at Monday 00:00 New York even across the DST change');
  perform set_config('t.weekend', announce_week_end(now())::text, false);
end $$;
delete from announcements where created_at > '2030-01-01';

-- ---- permissions ----
:as_alice
do $$ begin
  perform t.throws($q$select announcement_audience_count('all')$q$, 'forbidden', '0038: participant can''t count recipients');
  perform t.throws($q$select announcement_email_cap()$q$, 'forbidden', '0038: participant can''t read the cap');
  perform t.throws($q$select recent_announcements()$q$, 'forbidden', '0038: participant can''t list');
  perform t.throws($q$select set_announcement_email_settings(5, 10)$q$, 'forbidden', '0038: participant can''t change the settings');
  perform t.throws(format('select cancel_announcement(%L)', gen_random_uuid()), 'forbidden', '0038: participant can''t cancel');
end $$;
:as_anon
do $$ begin
  perform t.denied($q$select announcement_audience_count('all')$q$, '0038: anon can''t count recipients');
  perform t.denied(format('select cancel_announcement(%L)', gen_random_uuid()), '0038: anon can''t cancel');
end $$;
:as_bob
do $$ begin
  perform t.throws($q$select set_announcement_email_settings(5, 10)$q$, 'forbidden', '0038: a plain admin can''t change the cap (YACquest Chairs only)');
  perform t.eq((announcement_email_cap()->>'cap')::int, 3, '0038: admins can read the cap (default 3)');
  perform t.eq((announcement_email_cap()->>'holdMinutes')::int, 10, '0038: cancel window default 10 minutes');
end $$;
:as_chair1
do $$ declare r json; begin
  perform t.throws($q$select set_announcement_email_settings(21, 10)$q$, 'weekly_cap', '0038 settings: cap 0–20');
  perform t.throws($q$select set_announcement_email_settings(3, 61)$q$, 'hold_minutes', '0038 settings: window 0–60 minutes');
  r := set_announcement_email_settings(4, 15);
  perform t.ok((r->>'cap')::int = 4 and (r->>'holdMinutes')::int = 15, '0038 settings: a chair changes them');
  perform set_announcement_email_settings(3, 10);
end $$;
:as_super
do $$ begin
  perform t.eq((select count(*) from admin_actions where action = 'announcement_settings_changed'), 2::bigint, '0038 settings: each change is logged');
  perform t.eq((select announce_all_email_weekly_cap from app_config), 3, '0038 settings: stored in app_config');
end $$;

-- ---- the count matches who is really queued ----
:as_bob
do $$
declare c json; r json; v_cap json;
begin
  c := announcement_audience_count('all');
  perform t.eq((c->>'inApp')::int, current_setting('t.everyone')::int, '0038 count: in-app = everyone');
  v_cap := announcement_email_cap();
  perform t.ok((v_cap->>'used')::int = 0 and (v_cap->>'left')::int = 3, '0038 cap: 3 of 3 left in a fresh week');
  perform t.eq((v_cap->>'resetsAt')::timestamptz, current_setting('t.weekend')::timestamptz, '0038 cap: resets next Monday 00:00 New York');
  r := send_announcement('Cap one', 'Hello everyone!', 'all', null, null, true);
  perform set_config('t.a1', r->>'id', false);
  perform set_config('t.a1count', c->>'email', false);
  perform t.eq((r->>'emailed')::int, (c->>'email')::int, '0038 count: "emailed" = the count shown before sending');
  perform t.eq((r->>'emailHoldUntil')::timestamptz, now() + interval '10 minutes', '0038 hold: the response says when the emails go');
  perform t.eq((r->>'holdMinutes')::int, 10, '0038 hold: … and how long the window is');
end $$;
:as_super
do $$
declare v_camp text := 'announcement:' || current_setting('t.a1');
begin
  perform t.eq((select count(*)::int from email_messages where campaign_id = v_camp and status = 'queued'), current_setting('t.a1count')::int,
               '0038 count: email count = the emails actually queued (emails on, confirmed, not bouncing)');
  perform t.ok(not exists (select 1 from email_messages where campaign_id = v_camp and status = 'queued' and email in ('erin@example.edu', 'frank@example.edu', 'unver@example.edu')),
               '0038 count: opted-out, bouncing and unconfirmed people are not queued');
  perform t.ok((select bool_and(not_before = now() + interval '10 minutes') from email_messages where campaign_id = v_camp and status = 'queued'), '0038 hold: every queued email waits 10 minutes (not_before)');
  perform t.eq((select send_before from email_messages where campaign_id = v_camp limit 1), now() + interval '3 days', '0038 hold: expiry is still 3 days from sending');
  perform t.eq((select email_hold_until from announcements where id = current_setting('t.a1')::uuid), now() + interval '10 minutes', '0038 hold: stored on the announcement');
  perform t.eq((select count(*)::int from notifications where announcement_id = current_setting('t.a1')::uuid), current_setting('t.everyone')::int, '0038: every in-app notice is tagged with its announcement');
end $$;
:as_bob
do $$
declare c json; r json;
begin
  c := announcement_audience_count('campus', 'unc');
  r := send_announcement('Campus one', 'Hi UNC', 'campus', 'unc', null, true);
  perform set_config('t.c1', r->>'id', false);
  perform t.eq((c->>'inApp')::int, (r->>'recipients')::int, '0038 count: campus in-app count = recipients');
  perform t.eq((c->>'email')::int, (r->>'emailed')::int, '0038 count: campus email count = emails queued');
  perform t.throws($q$select announcement_audience_count('campus', 'mars')$q$, 'campus', '0038 count: bad campus');
  perform t.throws($q$select announcement_audience_count('nobody')$q$, 'audience', '0038 count: bad audience');
  c := announcement_audience_count('user', null, t.u('alice'));
  perform t.ok((c->>'inApp')::int = 1 and (c->>'email')::int = 1 and c->>'emailReason' is null, '0038 count: one person, emailed: yes');
  perform t.eq(announcement_audience_count('user', null, t.u('erin'))->>'emailReason', 'emails_off', '0038 count: one person, emailed: no (emails off)');
  perform t.eq(announcement_audience_count('user', null, t.u('unver'))->>'emailReason', 'not_confirmed', '0038 count: one person, emailed: no (not confirmed)');
  perform t.eq(announcement_audience_count('user', null, t.u('frank'))->>'emailReason', 'bouncing', '0038 count: one person, emailed: no (bouncing)');
  perform t.eq((announcement_audience_count('user', null, gen_random_uuid())->>'inApp')::int, 0, '0038 count: unknown person → 0');
  r := send_announcement('For Frank', 'Hi', 'user', null, t.u('frank'), true);
  perform t.eq((r->>'emailed')::int, 0, '0038 count: … and sending to the bouncing person really emails nobody');
end $$;

-- ---- not_before: held rows are skipped until the window ends ----
:as_super
update email_messages set status = 'sent', sent_at = now() - interval '3 days' where status = 'queued' and campaign_id not in ('announcement:' || current_setting('t.c1'), 'announcement:' || current_setting('t.a1'));
update email_messages set not_before = not_before + interval '1 hour' where campaign_id = 'announcement:' || current_setting('t.a1');   -- parked for the cancel tests below
select set_config('t.c1n', (select count(*) from email_messages where campaign_id = 'announcement:' || current_setting('t.c1') and status = 'queued')::text, false) \g /dev/null
:as_service
do $$ begin
  perform t.ok(current_setting('t.c1n')::int > 0, '0038 hold: the campus send queued some emails');
  perform t.eq((select count(*) from claim_email_messages(50, now() + interval '9 minutes 59 seconds')), 0::bigint, '0038 hold: claim skips emails still in their cancel window');
  perform t.eq((select count(*)::int from claim_email_messages(50, now() + interval '10 minutes')), current_setting('t.c1n')::int, '0038 hold: … and picks them up once it ends');
end $$;
:as_super
update email_messages set not_before = not_before - interval '1 hour' where campaign_id = 'announcement:' || current_setting('t.a1');
:as_chair1
do $$ begin
  perform t.throws(format('select cancel_announcement(%L)', current_setting('t.c1')), 'already_sending', '0038 cancel: refused once any email has been picked up ("Already sending — can’t cancel")');
  perform t.ok((select not (x->>'canCancel')::boolean and (x->>'emailsStarted')::boolean from json_array_elements(recent_announcements(50)) x where x->>'id' = current_setting('t.c1')),
               '0038 list: emailsStarted, no Cancel offered');
end $$;

-- ---- the cap: 3 allowed, the 4th email refused, in-app still fine; campus and one-person not capped ----
:as_bob
do $$ declare r json; v_msg text; begin
  r := send_announcement('Cap two', 'Hello again', 'all', null, null, true);
  perform set_config('t.a2', r->>'id', false);
  r := send_announcement('Cap three', 'And again', 'all', null, null, true);
  perform set_config('t.a3', r->>'id', false);
  perform t.eq((announcement_email_cap()->>'left')::int, 0, '0038 cap: 3 sent → 0 left');
  begin
    perform send_announcement('Cap four', 'One too many', 'all', null, null, true);
  exception when others then v_msg := sqlerrm;
  end;
  perform t.eq(v_msg, 'email_cap: 3 all-member announcement emails have already gone out this week (resets Monday). You can still post it in the app, or send the email to one campus.',
               '0038 cap: the 4th all-member email is refused with the friendly message');
  perform t.eq((select count(*) from announcements where title = 'Cap four'), 0::bigint, '0038 cap: … and nothing was posted');
  r := send_announcement('Cap four', 'One too many', 'all', null, null, false);
  perform t.eq((r->>'recipients')::int, current_setting('t.everyone')::int, '0038 cap: the same message in the app only is fine');
  perform t.ok(r->>'emailHoldUntil' is null and (r->>'emailed')::int = 0, '0038 cap: in-app only → no hold, no emails');
  r := send_announcement('Campus after cap', 'Hi Duke', 'campus', 'duke', null, true);
  perform t.ok((r->>'emailed')::int > 0, '0038 cap: campus emails are not capped');
  r := send_announcement('Person after cap', 'Hi Alice', 'user', null, t.u('alice'), true);
  perform t.eq((r->>'emailed')::int, 1, '0038 cap: one-person emails are not capped');
end $$;
:as_chair1
do $$ begin
  perform t.throws($q$select send_announcement('Chair try', 'Hi', 'all', null, null, true)$q$, 'email_cap', '0038 cap: across ALL senders (a chair is refused too)');
end $$;

-- ---- cancel: permissions, effects, log, frees the slot ----
:as_ref2
do $$ begin
  perform t.throws(format('select cancel_announcement(%L)', current_setting('t.a1')), 'forbidden', '0038 cancel: another (plain) admin can''t cancel someone else''s');
  perform t.ok((select not (x->>'canCancel')::boolean from json_array_elements(recent_announcements(50)) x where x->>'id' = current_setting('t.a1')), '0038 list: no Cancel for another admin');
end $$;
:as_bob
do $$ declare r json; x json; begin
  select y into x from json_array_elements(recent_announcements(50)) y where y->>'id' = current_setting('t.a1');
  perform t.ok((x->>'canCancel')::boolean and not (x->>'emailsStarted')::boolean and (x->>'emailHoldUntil')::timestamptz = now() + interval '10 minutes',
               '0038 list: the sender sees Cancel with the window end');
  r := cancel_announcement(current_setting('t.a1')::uuid);
  perform t.eq((r->>'emailsCancelled')::int, current_setting('t.a1count')::int, '0038 cancel: the sender cancels; every queued email is cancelled');
  perform t.eq((r->>'notificationsRemoved')::int, current_setting('t.everyone')::int, '0038 cancel: … and every in-app notice removed');
  perform t.throws(format('select cancel_announcement(%L)', current_setting('t.a1')), 'already_cancelled', '0038 cancel: twice → already cancelled');
  perform t.eq((announcement_email_cap()->>'left')::int, 1, '0038 cancel: frees the weekly slot');
  select y into x from json_array_elements(recent_announcements(50)) y where y->>'id' = current_setting('t.a1');
  perform t.ok(x->>'cancelledAt' is not null and x->>'cancelledByName' = (select display_name from profiles where id = t.u('bob')) and not (x->>'canCancel')::boolean,
               '0038 list: shows "Cancelled by {name}"');
  perform t.throws(format('select cancel_announcement(%L)', (select id from announcements where title = 'Cap four')), 'not_cancellable', '0038 cancel: in-app-only announcements have no cancel');
  perform t.throws(format('select cancel_announcement(%L)', gen_random_uuid()), 'not_found', '0038 cancel: unknown id');
end $$;
:as_super
do $$
declare v_camp text := 'announcement:' || current_setting('t.a1');
begin
  perform t.ok((select bool_and(status = 'skipped_cancelled' and error like 'Cancelled by %' and body_html = '') from email_messages where campaign_id = v_camp and status not like 'skipped_opted%' and status <> 'skipped_unverified' and status <> 'skipped_bouncing'),
               '0038 cancel: rows are skipped_cancelled, contents emptied');
  perform t.eq((select count(*) from notifications where announcement_id = current_setting('t.a1')::uuid), 0::bigint, '0038 cancel: in-app notices gone');
  perform t.ok(exists (select 1 from notifications where announcement_id = current_setting('t.a2')::uuid), '0038 cancel: other announcements'' notices untouched');
  perform t.ok((select cancelled_at = now() and cancelled_by = t.u('bob') from announcements where id = current_setting('t.a1')::uuid), '0038 cancel: announcement marked cancelled');
  perform t.ok(exists (select 1 from admin_actions where action = 'announcement_cancelled' and actor_id = t.u('bob') and details->>'title' = 'Cap one'
                         and (details->>'emailsCancelled')::int = current_setting('t.a1count')::int), '0038 cancel: logged as announcement_cancelled');
  perform t.eq((select status from email_outbox where dedupe_key = v_camp), 'failed', '0038 cancel: its outbox row is closed (nothing left to send)');
end $$;
:as_chair1
do $$ declare r json; begin
  perform t.ok((select (x->>'canCancel')::boolean from json_array_elements(recent_announcements(50)) x where x->>'id' = current_setting('t.a2')), '0038 list: a YACquest Chair sees Cancel on anyone''s');
  r := cancel_announcement(current_setting('t.a2')::uuid);
  perform t.ok((r->>'cancelled')::boolean, '0038 cancel: a YACquest Chair can cancel anyone''s');
  r := send_announcement('Slot freed', 'Back in', 'all', null, null, true);
  perform t.ok((r->>'emailed')::int > 0, '0038 cancel: a freed slot can be used again');
end $$;
:as_super
update announcements set email_hold_until = now() - interval '1 second' where id = current_setting('t.a3')::uuid;
:as_bob
do $$ begin
  perform t.throws(format('select cancel_announcement(%L)', current_setting('t.a3')), 'window_closed', '0038 cancel: refused after the window');
  perform t.ok((select not (x->>'canCancel')::boolean from json_array_elements(recent_announcements(50)) x where x->>'id' = current_setting('t.a3')), '0038 list: no Cancel after the window');
end $$;

:as_service
do $$ begin
  perform t.eq((select count(*) from claim_email_messages(50, now() + interval '1 hour') c join email_messages m on m.id = c.id where m.campaign_id = 'announcement:' || current_setting('t.a1')), 0::bigint,
               '0038 cancel: cancelled emails are never sent');
end $$;

-- ---- stats: cancelled is not sent and not failed ----
:as_chair1
do $$ declare s json; c json; begin
  s := email_stats(1);
  select x into c from json_array_elements(s->'campaigns') x where x->>'id' = 'announcement:' || current_setting('t.a1');
  perform t.ok((c->>'cancelled')::int = current_setting('t.a1count')::int and (c->>'sent')::int = 0 and (c->>'failed')::int = 0 and (c->>'waiting')::int = 0,
               '0038 stats: cancelled emails count as cancelled — not sent, not failed, not waiting');
  perform t.ok((s->'totals'->>'cancelled')::int >= current_setting('t.a1count')::int, '0038 stats: totals report cancelled');
  perform t.ok(exists (select 1 from email_log(500) where status = 'skipped_cancelled'), '0038: the delivery log shows cancelled rows');
end $$;

-- ---- hold 0 → no window ----
:as_super
update app_config set announce_email_hold_minutes = 0;
:as_bob
do $$ declare r json; begin
  r := send_announcement('No window', 'Hi Duke', 'campus', 'duke', null, true);
  perform t.ok(r->>'emailHoldUntil' is null, '0038 hold 0: no cancel window');
  perform set_config('t.nw', r->>'id', false);
end $$;
:as_super
do $$ begin
  perform t.ok((select bool_and(not_before is null) from email_messages where campaign_id = 'announcement:' || current_setting('t.nw')), '0038 hold 0: emails not held');
end $$;
rollback;

-- A cancelled row stays in the DB so the final "all migrations once more" proves 0034/0038 re-run with it present.
:as_super
insert into email_messages (kind, campaign_id, email, status, error) values ('announcement', 'announcement:rerun-check', 'rerun@example.edu', 'skipped_cancelled', 'Cancelled by test.');

-- =============================================================================
-- 0039. EMAILS: no winner details in the prize email, wording, per-type choices,
--       one-click unsubscribe per type, email health
-- =============================================================================
begin;
:as_super
update profiles set role = 'participant' where id in (t.u('alice'), t.u('carol'), t.u('dave'), t.u('erin'), t.u('frank'), t.u('ref3'));
update profiles set role = 'admin' where id = t.u('bob');
update profiles set role = 'chair' where id = t.u('chair1');
update profiles set email_opt_in = true, email_bounced = false, email_verified_at = coalesce(email_verified_at, now())
 where id in (t.u('alice'), t.u('carol'), t.u('dave'), t.u('erin'), t.u('frank'), t.u('ref3'), t.u('chair1'));
update app_config set email_daily_budget = 450, email_reserve = 50, announce_all_email_weekly_cap = 20, announce_email_hold_minutes = 0;

-- ---- columns, back-fill, email_opt_in kept in sync ----
do $$ begin
  perform t.ok((select bool_and(column_default = 'true' and is_nullable = 'NO') from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name in ('email_announcements', 'email_events', 'email_wrapped'))
               and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                     and column_name in ('email_announcements', 'email_events', 'email_wrapped')) = 3, '0039: three per-type columns, not null, default true');
  perform t.ok(not exists (select 1 from profiles where email_opt_in <> (email_announcements or email_events or email_wrapped)),
               '0039: every profile: email_opt_in = any of the three on');
  update profiles set email_opt_in = false where id = t.u('alice');
  perform t.ok((select not (email_announcements or email_events or email_wrapped) from profiles where id = t.u('alice')),
               '0039 sync: email_opt_in off (old app, mailto, old links) → all three off');
  update profiles set email_opt_in = true where id = t.u('alice');
  perform t.ok((select email_announcements and email_events and email_wrapped from profiles where id = t.u('alice')),
               '0039 sync: email_opt_in on (old app) → all three on');
  update profiles set email_events = false where id = t.u('alice');
  perform t.ok((select email_opt_in and email_announcements and not email_events and email_wrapped from profiles where id = t.u('alice')),
               '0039 sync: one type off → email_opt_in stays on');
  update profiles set email_announcements = false, email_wrapped = false where id = t.u('alice');
  perform t.ok((select not email_opt_in from profiles where id = t.u('alice')), '0039 sync: all three off → email_opt_in off');
  update profiles set email_wrapped = true where id = t.u('alice');
  perform t.ok((select email_opt_in and not email_announcements and not email_events from profiles where id = t.u('alice')),
               '0039 sync: one type back on → email_opt_in on, the others stay off');
  update profiles set email_announcements = true, email_events = true where id = t.u('alice');
end $$;
-- back-fill: an account whose master switch was off before 0039 (trigger bypassed to recreate that state)
alter table profiles disable trigger profiles_email_prefs_sync;
update profiles set email_opt_in = false, email_announcements = true, email_events = true, email_wrapped = true where id = t.u('frank');
alter table profiles enable trigger profiles_email_prefs_sync;
do $$ begin
  perform t.eq(email_prefs_backfill(), 1, '0039 back-fill: one account had emails off');
  perform t.ok((select not (email_opt_in or email_announcements or email_events or email_wrapped) from profiles where id = t.u('frank')),
               '0039 back-fill: emails off before → all three off');
  perform t.eq(email_prefs_backfill(), 0, '0039 back-fill: re-run changes nothing');
  update profiles set email_opt_in = true where id = t.u('frank');
end $$;
-- sign-up with the box unticked → all three off; ticked (default) → all three on
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003901', 'optout39@example.edu', now(), '{"handle":"optout39","display_name":"Opt Out","campus":"unc","avatar":"yak","email_opt_in":"false"}'),
  ('00000000-0000-0000-0000-000000003902', 'optin39@example.edu', now(), '{"handle":"optin39","display_name":"Opt In","campus":"unc","avatar":"yak"}');
do $$ begin
  perform t.ok((select not (email_opt_in or email_announcements or email_events or email_wrapped) from profiles where id = '00000000-0000-0000-0000-000000003901'),
               '0039 sign-up: "Email me YACquest updates" unticked → all three off');
  perform t.ok((select email_opt_in and email_announcements and email_events and email_wrapped from profiles where id = '00000000-0000-0000-0000-000000003902'),
               '0039 sign-up: ticked → all three on');
end $$;

-- ---- campus lines + yak puns ----
do $$ begin
  perform t.ok(not exists (select 1 from unnest(campus_puns('duke') || campus_puns('unc') || campus_puns('ncsu')) x
                            where x like '%😈%' or x ilike '%bet they%' or x ilike '%devilish%'), '0039 puns: no 😈, no "Bet they", no devil lines');
  perform t.eq(campus_puns('duke'), array['Go Blue Devils — see you soon!', 'From the Gothic Wonderland to YAC: welcome back!',
                                         'Duke''s got spirit — bring it to the next event!', 'Forever Duke, forever NCSSM.'], '0039 puns: Duke');
  perform t.eq(campus_puns('unc'), array['Go Heels!', 'Carolina blue skies ahead 💙', 'Heel yeah, see you there!', 'Ram-arkable things happen when Tar Heels show up.'], '0039 puns: UNC');
  perform t.eq(campus_puns('ncsu'), array['Go Pack!', 'Howl about joining us?', 'Wolfpack, roll call! 🐾', 'Think and Do — and come hang with YAC!'], '0039 puns: NC State');
  perform t.ok(email_fill('{campus_pun}', email_fill_values(t.u('alice'), 'k')) = any (campus_puns('duke')), '0039 puns: {campus_pun} still fills in');
  perform t.ok(not exists (select 1 from generate_series(0, 37) i where yak_pun(i) in ('Big yak energy.', 'Yak in business, baby!')), '0039: two yak lines removed');
end $$;

-- ---- every generated subject: no emoji, no URGENT (one email of every kind, made by the real functions) ----
update report_settings set prize_alerts_enabled = true, include_chairs = true;
insert into events (id, cycle_id, title, campus, kind, location, starts_at, ends_at, activity_id) values
  ('00000000-0000-0000-0000-000000003911', active_cycle_id(), 'Board Game Night', 'duke', 'active', 'Bryan Center', now() + interval '50 minutes', now() + interval '3 hours', 'home_event'),
  ('00000000-0000-0000-0000-000000003912', active_cycle_id(), 'Past Picnic', 'all', 'active', 'Duke Gardens', now() - interval '5 hours', now() - interval '3 hours', 'home_event'),
  ('00000000-0000-0000-0000-000000003913', active_cycle_id(), 'Trivia Night', 'all', 'active', 'Top of the Hill', '2030-11-21 19:00-05', '2030-11-21 21:00-05', 'home_event');
insert into event_rsvps (event_id, user_id) values
  ('00000000-0000-0000-0000-000000003911', t.u('alice')), ('00000000-0000-0000-0000-000000003911', t.u('carol')),
  ('00000000-0000-0000-0000-000000003912', t.u('alice')), ('00000000-0000-0000-0000-000000003912', t.u('carol')),
  ('00000000-0000-0000-0000-000000003912', t.u('dave'));
insert into ledger (cycle_id, user_id, amount, source, activity_id, ref_id, reason)
values (active_cycle_id(), t.u('dave'), 20, 'checkin', 'home_event', '00000000-0000-0000-0000-000000003912', 'Checked in: Past Picnic');
-- per-type: alice has event emails OFF (in-app only), carol has them on
update profiles set email_events = false where id = t.u('alice');
delete from wrapped_sends;
update profiles set email_wrapped = false where id = t.u('carol');
update profiles set email_verified_at = null where id = t.u('ref3');
:as_chair1
do $$ declare r json; begin
  perform send_test_email();
  r := send_announcement('Subjects check', 'Hello {first_name}', 'campus', 'duke', null, true);
  perform set_config('t.ann39', r->>'id', false);
end $$;
:as_service
do $$ begin
  perform queue_event_reminders(now());
  perform queue_wrapped_notifications(wrapped_opens_at((select ends_at from cycles where id = active_cycle_id())) + interval '1 hour');
end $$;
:as_super
do $$ declare c prize_claims; rep json; begin
  perform send_followup_for_event('00000000-0000-0000-0000-000000003912', now(), null);
  perform queue_verification_email(t.u('ref3'), 'signup', now());
  rep := build_weekly_report();
  perform enqueue_email('weekly_report', array['board39@example.edu'], rep->>'subject', rep->>'text', rep->>'html', 'weekly:t39');
  insert into prize_claims (cycle_id, spot, user_id, display_name, campus, reference)
  values (active_cycle_id(), 97, t.u('ref3'), 'Ref Three', 'ncsu', 'YQ-T39') returning * into c;
  update prize_claims set status = 'info_submitted',
         contact = '{"fullName":"Rhea Three","email":"rhea@example.com","phone":"(919) 555-0139","address":"39 Elm St, Raleigh NC","preference":"Target","notes":"leave at door"}'
   where id = c.id;
  perform set_config('t.claim39', c.id::text, false);

  perform t.eq((select array_agg(distinct kind order by kind) from email_outbox where created_at = now()),
               array['announcement', 'event_followup', 'event_reminder', 'prize_info', 'prize_qualified', 'test', 'verify_email', 'weekly_report', 'wrapped'],
               '0039 subjects: one email of every kind was generated');
  perform t.ok(not exists (select 1 from email_outbox where created_at = now() and (subject ~ '[^\x20-\x7E’—·…–]' or subject ~* 'urgent')),
               '0039 subjects: no emoji and no URGENT in any generated subject: '
               || coalesce((select string_agg(kind || '=' || subject, ' | ') from email_outbox where created_at = now() and (subject ~ '[^\x20-\x7E’—·…–]' or subject ~* 'urgent')), 'none'));
  perform t.ok(not exists (select 1 from email_messages where created_at = now() and subject ~ '[^\x20-\x7E’—·…–]'), '0039 subjects: per-person copies too');
  perform t.eq((select subject from email_outbox where created_at = now() and kind = 'test'), 'YACquest test email', '0039 subject: test');
  perform t.eq((select subject from email_outbox where created_at = now() and kind = 'prize_qualified'), 'YACquest: Ref Three won prize spot #97', '0039 subject: prize_qualified');
  perform t.eq((select subject from email_outbox where created_at = now() and kind = 'prize_info'), 'YACquest winner info received: Ref Three (spot #97)', '0039 subject: prize_info');
  perform t.ok((select bool_and(subject = 'Your YACquest Wrapped is here') from email_outbox where created_at = now() and kind = 'wrapped'), '0039 subject: Wrapped');
  perform t.ok((select title = 'Your YACquest Wrapped is here! 🎁' from notifications where kind = 'wrapped' and user_id = t.u('alice') order by created_at desc limit 1),
               '0039: the in-app Wrapped title is unchanged');
end $$;

-- ---- ET in reminders, follow-ups, the weekly report ----
do $$ declare m email_outbox; v_t text := to_char((now() + interval '50 minutes') at time zone 'America/New_York', 'FMHH12:MI AM'); begin
  select * into m from email_outbox where created_at = now() and kind = 'event_reminder';
  perform t.eq(m.subject, 'Reminder: Board Game Night starts at ' || v_t || ' ET', '0039 ET: reminder subject "starts at 7:00 PM ET"');
  perform t.ok(m.body_text like 'Board Game Night starts at ' || v_t || ' ET.%' and m.body_html like '%starts at <b>' || v_t || ' ET</b>%',
               '0039 ET: reminder text + HTML');
  perform t.ok((select body = 'Board Game Night starts at ' || v_t || ' at Bryan Center. Check in at the event to earn ' || tier_points(2) || ' points.'
                  from notifications where kind = 'event_reminder' and user_id = t.u('alice') order by created_at desc limit 1),
               '0039: the in-app reminder is unchanged');
  select * into m from email_outbox where created_at = now() and kind = 'event_followup' and to_emails = array['carol@example.edu'];
  perform t.ok(m.body_text ~ E'\nNext up: [^\n]+\nWhen: [A-Z][a-z]{2}, [A-Z][a-z]{2} \\d{1,2} at \\d{1,2}:\\d{2} [AP]M ET\nWhere: '
               and m.body_html ~ '🕒 [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d{2} [AP]M ET<br>',
               '0039 ET: missed-you follow-up "Thu, Nov 19 at 7:00 PM ET" (text + HTML)');
  perform t.ok(m.body_text like 'We missed you at Past Picnic. Hope to see you next time!%' and m.body_html like '%We missed you at <b>Past Picnic</b>. Hope to see you next time!%',
               '0039: follow-up plain text opens with the same words as the HTML');
  perform t.ok((select body_text like '%(' || followup_when(now() + interval '50 minutes') || ' ET) · 2 going%' from email_outbox where dedupe_key = 'weekly:t39'),
               '0039 ET: weekly report "Next 7 days" has the time + ET');
  perform t.eq(email_event_when('2030-11-21 19:00-05'), 'Thu, Nov 21 at 7:00 PM ET', '0039: email_event_when');
  perform t.eq(email_event_time('2030-07-04 19:00-04'), '7:00 PM ET', '0039: email_event_time (summer too)');
  perform t.ok((select body_text like '%🩺 Email health: %' and body_html like '%Email health:%' from email_outbox where dedupe_key = 'weekly:t39'),
               '0039: weekly report has an "Email health" line');
end $$;

-- ---- per-type opt-out enforced for every kind ----
do $$ begin
  perform t.ok(not exists (select 1 from email_outbox where created_at = now() and kind = 'event_reminder' and 'alice@example.edu' = any (to_emails))
               and exists (select 1 from email_outbox where created_at = now() and kind = 'event_reminder' and to_emails = array['carol@example.edu'])
               and exists (select 1 from notifications where kind = 'event_reminder' and user_id = t.u('alice') and created_at = now()),
               '0039 events off: no reminder email for alice (in-app still), carol gets one');
  perform t.ok(not exists (select 1 from email_outbox where created_at = now() and kind = 'event_followup' and 'alice@example.edu' = any (to_emails))
               and exists (select 1 from notifications where kind = 'event_followup' and user_id = t.u('alice') and created_at = now()),
               '0039 events off: no follow-up email for alice (in-app still)');
  perform t.ok(not exists (select 1 from email_outbox where created_at = now() and kind = 'wrapped' and 'carol@example.edu' = any (to_emails))
               and exists (select 1 from email_outbox where created_at = now() and kind = 'wrapped' and 'alice@example.edu' = any (to_emails)),
               '0039 Wrapped off: carol gets no Wrapped email; alice (events off, Wrapped on) does');
  perform t.ok(exists (select 1 from email_messages where campaign_id = 'announcement:' || current_setting('t.ann39') and user_id = t.u('alice') and status = 'queued'),
               '0039: alice (events off, announcements on) still gets announcements');
end $$;
-- the expand step and the sender check each kind's own setting
do $$
declare
  k text;
  v_types text[] := array['announcement', 'event_reminder', 'event_followup', 'wrapped'];
  v_ref text;
  v_n int := 0;
begin
  foreach k in array v_types loop
    v_n := v_n + 1;
    -- everything on except this kind's type
    update profiles set email_announcements = (email_kind_type(k) <> 'announcement'), email_events = (email_kind_type(k) <> 'events'),
                        email_wrapped = (email_kind_type(k) <> 'wrapped') where id = t.u('dave');
    v_ref := case when k = 'announcement' then gen_random_uuid()::text when k = 'wrapped' then active_cycle_id()::text
                  else '00000000-0000-0000-0000-000000003913' end;
    perform enqueue_email(k, array['dave@example.edu'], 'Hello ' || k, 'Hi', email_layout('Hi', '<p>Hi</p>'), k || ':' || v_ref || ':t39off' || v_n);
    perform t.ok((select m.status = 'skipped_opted_out' and m.error = email_type_off_error(k) from email_messages m join email_outbox o on o.id = m.outbox_id
                   where o.dedupe_key = k || ':' || v_ref || ':t39off' || v_n),
                 '0039 per type: ' || k || ' with its type off → skipped (' || email_type_off_error(k) || ')');
    -- another type is still on → that kind is queued
    perform enqueue_email(case when email_kind_type(k) = 'wrapped' then 'announcement' else 'wrapped' end, array['dave@example.edu'], 'Other', 'Hi',
                          email_layout('Hi', '<p>Hi</p>'), case when email_kind_type(k) = 'wrapped' then 'announcement:' || gen_random_uuid() else 'wrapped:' || active_cycle_id() end || ':t39on' || v_n);
    perform t.ok((select m.status = 'queued' from email_messages m join email_outbox o on o.id = m.outbox_id where o.dedupe_key like '%:t39on' || v_n),
                 '0039 per type: with ' || k || ' off, the other types still go');
  end loop;
  update profiles set email_announcements = true, email_events = true, email_wrapped = true where id = t.u('dave');
  -- queued while on, turned off before the sender picked it up → skipped by claim_email_messages
  perform enqueue_email('event_followup', array['dave@example.edu'], 'Thanks for coming to Past Picnic!', 'x', email_layout('x', '<p>x</p>'),
                        'followup:00000000-0000-0000-0000-000000003913:t39late');
  perform enqueue_email('announcement', array['dave@example.edu'], 'YACquest: late', 'x', email_layout('x', '<p>x</p>'), 'announcement:' || gen_random_uuid() || ':t39late');
  update profiles set email_events = false where id = t.u('dave');
end $$;
update email_messages set status = 'sent', sent_at = now() - interval '30 days' where status in ('queued', 'sending', 'failed') and email <> 'dave@example.edu';
:as_service
do $$ begin
  perform t.ok(not exists (select 1 from claim_email_messages(50) c where c.kind = 'event_followup'), '0039 claim: a follow-up whose type was turned off after queuing is not sent');
end $$;
:as_super
do $$ begin
  perform t.ok((select m.status = 'skipped_opted_out' and m.error = 'Event reminder and thank-you emails are off for this person.' from email_messages m join email_outbox o on o.id = m.outbox_id
                 where o.dedupe_key like '%:t39late' and o.kind = 'event_followup'), '0039 claim: … it is skipped with the type in the reason');
  perform t.ok((select m.status = 'sending' from email_messages m join email_outbox o on o.id = m.outbox_id where o.dedupe_key like 'announcement:%:t39late'),
               '0039 claim: the announcement (type still on) is sent');
  update profiles set email_events = true where id = t.u('dave');
end $$;

-- ---- announcements + the recipient count use the "Announcements" choice ----
update profiles set email_announcements = false where id = t.u('carol');
:as_bob
do $$ declare c json; r json; v_n int; begin
  c := announcement_audience_count('user', null, t.u('carol'));
  perform t.ok(c->>'emailReason' = 'emails_off' and (c->>'email')::int = 0, '0039 count: one person with Announcements off → emails_off');
  perform t.ok((c->'emailTypes'->>'announcements')::boolean = false and (c->'emailTypes'->>'events')::boolean and not (c->'emailTypes'->>'wrapped')::boolean,
               '0039 count: one person → per-type status for the Announce screen');
  c := announcement_audience_count('user', null, t.u('alice'));
  perform t.ok(c->>'emailReason' is null and (c->>'email')::int = 1, '0039 count: events off but Announcements on → emailed');
  c := announcement_audience_count('campus', 'duke');
  r := send_announcement('Count check', 'Hi Duke', 'campus', 'duke', null, true);
  perform t.eq((r->>'emailed')::int, (c->>'email')::int, '0039 count: campus count = emails really queued');
  perform set_config('t.cc39', r->>'id', false);
end $$;
:as_super
do $$ begin
  perform t.ok(not exists (select 1 from email_messages where campaign_id = 'announcement:' || current_setting('t.cc39') and user_id = t.u('carol')),
               '0039: carol (Announcements off) isn''t even queued');
end $$;
update profiles set email_announcements = true where id = t.u('carol');

-- ---- one-click unsubscribe: one type, or everything ----
do $$ declare v_tok text := email_unsub_token(t.u('carol')); m email_messages; begin
  perform set_config('t.tok39', v_tok, false);
  select * into m from email_messages where user_id = t.u('carol') and kind = 'event_reminder' and created_at = now();
  perform t.ok(m.body_html like '%/#/unsubscribe?t=' || v_tok || '&amp;k=event_reminder"%' and m.body_text like '%/#/unsubscribe?t=' || v_tok || '&k=event_reminder' || E'\n%',
               '0039: the reminder''s one-click link carries ?k=event_reminder');
  perform t.ok(m.body_text like '%You''re getting this because you have YACquest event reminder and thank-you emails on.%', '0039: the footer names the type');
  perform t.eq(email_unsub_url_for(v_tok, 'test'), email_unsub_url(v_tok), '0039: no k for non-member kinds');
  perform t.eq((select count(*) from pg_proc where proname = 'unsubscribe_by_token' and pronamespace = 'public'::regnamespace), 1::bigint,
               '0039: one unsubscribe_by_token (the one-argument version was replaced)');
end $$;
:as_anon
do $$ declare r json; begin
  r := unsubscribe_by_token(current_setting('t.tok39'), 'event_followup');
  perform t.ok(r->>'type' = 'events' and r->>'label' = 'Event reminders and thank-yous' and not (r->>'alreadyOff')::boolean and (r->>'othersOn')::boolean,
               '0039 unsubscribe (anon) with a kind → only that type: {type, label, othersOn}');
  r := unsubscribe_by_token(current_setting('t.tok39'), 'event_reminder');
  perform t.ok((r->>'alreadyOff')::boolean, '0039 unsubscribe: same type again → alreadyOff');
  perform t.throws($q$select unsubscribe_by_token('nope', 'wrapped')$q$, 'invalid_token', '0039 unsubscribe: bad token still refused');
end $$;
:as_super
do $$ begin
  perform t.ok((select email_announcements and not email_events and not email_wrapped and email_opt_in from profiles where id = t.u('carol')),
               '0039 unsubscribe with a kind: only events turned off; the others stay as they were (announcements on, Wrapped off), email_opt_in on');
  perform t.eq((select count(*) from email_events where user_id = t.u('carol') and type = 'unsubscribe' and detail = 'one-click:events' and created_at = now()), 1::bigint,
               '0039 unsubscribe: one event, detail records the type');
end $$;
:as_anon
do $$ declare r json; begin
  r := unsubscribe_by_token(current_setting('t.tok39'));
  perform t.ok(r->>'type' = 'all' and not (r->>'alreadyOff')::boolean and not (r->>'othersOn')::boolean, '0039 unsubscribe without a kind (old links) → everything off');
end $$;
:as_super
do $$ begin
  perform t.ok((select not (email_opt_in or email_announcements or email_events or email_wrapped) from profiles where id = t.u('carol')), '0039 unsubscribe without a kind: all off');
  perform t.ok(exists (select 1 from email_events where user_id = t.u('carol') and type = 'unsubscribe' and detail = 'one-click' and created_at = now()),
               '0039 unsubscribe without a kind: detail one-click');
  update profiles set email_wrapped = true where id = t.u('carol');
end $$;
:as_anon
do $$ declare r json; begin
  r := unsubscribe_by_token(current_setting('t.tok39'), 'nonsense');
  perform t.ok(r->>'type' = 'all', '0039 unsubscribe: an unknown kind counts as "everything"');
end $$;
:as_service
do $$ begin
  perform t.ok(unsubscribe_by_email('carol@example.edu'), '0039 mailto: still works');
end $$;
:as_super
do $$ begin
  perform t.ok((select not (email_opt_in or email_announcements or email_events or email_wrapped) from profiles where id = t.u('carol')), '0039 mailto unsubscribe: still all off');
end $$;

-- ---- the person's own choices ----
:as_carol
do $$ declare r json; begin
  r := set_my_email_prefs(true, null, null);
  perform t.ok((r->>'announcements')::boolean and not (r->>'events')::boolean and not (r->>'wrapped')::boolean and (r->>'optIn')::boolean,
               '0039 set_my_email_prefs: one on, nulls leave the others');
  r := set_my_email_prefs(null, true, true);
  perform t.ok((r->>'events')::boolean and (r->>'wrapped')::boolean and (r->>'announcements')::boolean, '0039 set_my_email_prefs: the rest on');
  r := my_email_status();
  perform t.ok((r->>'optIn')::boolean and (r->>'announcements')::boolean and (r->>'events')::boolean and (r->>'wrapped')::boolean, '0039 my_email_status: per-type');
  r := (select row_to_json(x) from update_profile(null, null, false) x);
  perform t.ok((select not (email_announcements or email_events or email_wrapped) from profiles where id = t.u('carol')), '0039: the old app''s single switch (update_profile) still turns all off');
end $$;
:as_anon
do $$ begin
  perform t.denied('select set_my_email_prefs(true, true, true)', '0039: anon can''t call set_my_email_prefs');
end $$;

-- ---- winner email: no delivery details; old rows scrubbed ----
:as_super
do $$ declare o email_outbox; n int; begin
  select * into o from email_outbox where kind = 'prize_info' and dedupe_key like 'prize_info:' || current_setting('t.claim39') || ':%';
  perform t.ok(o.body_text like 'Ref Three (NC State) sent their delivery details for prize spot #97. Open YACquest → Admin → Prizes to see them and send the $% gift card by %. For privacy, delivery details are only shown in the app.%',
               '0039 prize_info: the agreed sentence');
  perform t.ok(o.body_text like '%A YACquest chair can see them in Admin → Prizes%' and o.body_html like '%(only chairs can open it). If you%re not a chair, please pass this on to one.%'
               and o.body_html like '%href="https://ncssmyac.github.io/YACquest/#/admin/prizes"%>Open Admin → Prizes</a>%', '0039 prize_info: chairs only + button to Admin → Prizes');
  perform t.ok(o.body_text like '%Reference: YQ-T39%' and o.body_html like '%YQ-T39%', '0039 prize_info: reference kept');
  perform t.ok((o.subject || o.body_text || o.body_html) !~* 'Rhea|555-0139|39 Elm|Raleigh|rhea@example|Target|leave at door|preference|phone|mailing',
               '0039 prize_info: no name, phone, address, email, preference or notes');
  -- an old-style alert (before 0039) still waiting, and its outbox copy → rewritten
  insert into email_outbox (kind, to_emails, subject, body_text, body_html, dedupe_key, status)
  values ('prize_info', array['old39@example.edu'], 'URGENT 🎁 YACquest winner info: Ref Three (spot #97)',
          E'Full name: Rhea Three\nPhone: (919) 555-0139\nMailing address: 39 Elm St, Raleigh NC', '<p>39 Elm St, Raleigh NC · (919) 555-0139</p>',
          'prize_info:' || current_setting('t.claim39') || ':old39', 'pending') returning * into o;
  update email_messages set subject = o.subject, body_text = o.body_text, body_html = o.body_html where outbox_id = o.id;
  insert into email_outbox (kind, to_emails, subject, body_text, body_html, dedupe_key, status, body_purged_at)
  values ('prize_info', array['old39@example.edu'], 'URGENT purged', '', '', 'prize_info:' || current_setting('t.claim39') || ':purged39', 'sent', now());
  update email_messages set body_text = '', body_html = '', body_purged_at = now()
   where outbox_id = (select id from email_outbox where dedupe_key like '%:purged39');
  n := email_scrub_prize_info();
  perform t.eq(n, 2, '0039 scrub: the old outbox row + its unsent per-person copy were rewritten');
  perform t.ok((select subject = 'YACquest winner info received: Ref Three (spot #97)' and body_text not like '%555-0139%' and body_html not like '%39 Elm%'
                  from email_outbox where id = o.id), '0039 scrub: outbox copy has no details, new subject');
  perform t.ok((select status = 'queued' and body_text like '%For privacy, delivery details are only shown in the app.%' and body_text like '%staff email list%'
                       and body_text not like '%555-0139%' and body_html not like '%39 Elm%' and body_html not like '%yac:greeting%'
                  from email_messages where outbox_id = o.id), '0039 scrub: unsent copy has no details and still goes out');
  perform t.ok((select subject = 'URGENT purged' and body_text = '' from email_outbox where dedupe_key like '%:purged39'), '0039 scrub: emptied rows are left alone');
  perform t.ok(not exists (select 1 from email_outbox where kind = 'prize_info' and body_text ~* 'Phone:|Mailing address:|Full name:'), '0039 scrub: no prize_info row anywhere has delivery details');
  perform t.eq(email_scrub_prize_info(), 0, '0039 scrub: re-run changes nothing');
end $$;

-- ---- staff footer wording (HTML + plain text), confirmation email line ----
do $$ begin
  perform t.ok((select body_html like '%You get this because you''re on the YACquest staff email list. Manage these in Admin → System.%'
                       and body_text like '%You get this because you''re on the YACquest staff email list. Manage these in Admin → System.%'
                  from email_messages where email = 'board39@example.edu'), '0039 staff footer: same words in HTML and plain text');
  perform t.ok(not exists (select 1 from email_messages where created_at = now() and (body_html || body_text) like '%committee list%'), '0039: no "committee list" anywhere');
  perform t.ok((select body_text like '%Confirming lets you hold a prize spot and get YACquest emails.%' and body_html like '%Confirming lets you hold a prize spot and get YACquest emails.%'
                       and (body_text || body_html) not like '%locks in your points%'
                  from email_messages where kind = 'verify_email' and created_at = now()), '0039: confirmation email says what confirming does');
end $$;

-- ---- email health ----
delete from email_runs;
delete from email_events;
update email_messages set status = 'sent', sent_at = now() - interval '40 days', claimed_at = null where status not like 'skipped%';
update app_config set email_daily_budget = 450, email_reserve = 50;
insert into email_runs (ran_at, sent, failed, imap_status) values (now() - interval '25 minutes', 2, 0, 'ok'), (now() - interval '15 minutes', 1, 0, 'ok'), (now() - interval '5 minutes', 3, 0, 'ok');
:as_alice
do $$ begin
  perform t.throws('select email_health()', 'forbidden', '0039 health: participants can''t see it');
end $$;
:as_anon
do $$ begin
  perform t.denied('select email_health()', '0039 health: anon can''t call it');
  perform t.denied('select email_health_data(now())', '0039 health: the internal function isn''t callable');
end $$;
:as_bob
do $$ declare h json; begin
  h := email_health();
  perform t.ok(h->>'status' = 'green' and json_array_length(h->'reasons') = 0 and (h->>'minutesSinceRun')::int = 5, '0039 health: all good → green, no reasons (admins can see it)');
  h := email_health(now() + interval '3 hours');
  perform t.ok(h->>'status' = 'red' and h->'reasons'->0->>'code' = 'not_running'
               and h->'reasons'->0->>'title' = 'Email sender hasn’t run in 3 hours — check Supabase → Integrations → Cron'
               and h->'reasons'->0->>'todo' like '%Integrations → Cron%', '0039 health: no run in 60 minutes → red, with what to do');
end $$;
:as_chair1
do $$ declare h json; begin
  perform t.eq(email_health()->>'status', 'green', '0039 health: chairs can see it');
end $$;
:as_super
-- Gmail login rejected
insert into email_messages (kind, campaign_id, email, status, attempts, claimed_at, error)
values ('test', 'test', 'x39@example.edu', 'failed', 1, now() - interval '20 minutes', 'Invalid login: 535-5.7.8 Username and Password not accepted.');
do $$ declare h json; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'red' and exists (select 1 from json_array_elements(h->'reasons') e where e->>'code' = 'gmail_login'
               and e->>'title' = 'Gmail rejected the login — check the app password' and e->>'todo' like '%SMTP_PASS%'), '0039 health: SMTP auth error → red "Gmail rejected the login"');
end $$;
delete from email_messages where email = 'x39@example.edu';
-- last 3 runs sent nothing while emails were waiting
update email_runs set sent = 0;
insert into email_messages (kind, campaign_id, email, status, priority, created_at) values ('test', 'test', 'wait39@example.edu', 'queued', 1, now() - interval '40 minutes');
do $$ declare h json; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'red' and exists (select 1 from json_array_elements(h->'reasons') e where e->>'code' = 'not_sending'
               and e->>'title' = 'Emails aren’t going out: the last 3 runs sent nothing while 1 was waiting'), '0039 health: 3 runs sent nothing while emails waited → red');
  perform t.ok(not exists (select 1 from json_array_elements(h->'reasons') e where e->>'code' = 'stuck'), '0039 health: (no extra "stuck" warning when a red reason explains it)');
end $$;
update email_runs set sent = 1;
do $$ begin
  perform t.eq(email_health_data(now())->>'status', 'green', '0039 health: runs that send → no alarm (a 40-minute wait is fine)');
end $$;
-- stuck more than 2 hours while the budget has room
update email_messages set created_at = now() - interval '3 hours' where email = 'wait39@example.edu';
do $$ declare h json; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'amber' and h->'reasons'->0->>'code' = 'stuck' and h->'reasons'->0->>'title' = '1 email has been waiting more than 2 hours', '0039 health: stuck > 2 h → amber');
  update app_config set email_daily_budget = 0;
  perform t.ok(not exists (select 1 from json_array_elements(email_health_data(now())->'reasons') e where e->>'code' = 'stuck'), '0039 health: not "stuck" when the budget is used up');
  update app_config set email_daily_budget = 450;
end $$;
delete from email_messages where email = 'wait39@example.edu';
-- bounce check can't reach Gmail
update email_runs set imap_status = 'error', imap_error = 'connect ETIMEDOUT' where ran_at = (select max(ran_at) from email_runs);
do $$ declare h json; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'amber' and h->'reasons'->0->>'code' = 'bounce_check' and h->'reasons'->0->>'title' = 'Bounce/unsubscribe check can’t reach Gmail'
               and h->'reasons'->0->>'detail' = 'connect ETIMEDOUT', '0039 health: imap error in the last 3 runs → amber');
  perform t.eq(email_health_line(h), 'Email health: warning — Bounce/unsubscribe check can’t reach Gmail (see the Admin dashboard)', '0039 health: the weekly report line');
  perform t.eq(email_health_line(json_build_object('status', 'green', 'reasons', '[]'::json)), 'Email health: all good', '0039 health: line when all good');
end $$;
update email_runs set imap_status = 'ok', imap_error = null;
-- tracking down: > 20 member emails this week, no opens, no clicks
insert into email_messages (kind, campaign_id, email, status, sent_at)
select 'announcement', 'announcement:t39track', 'track' || i || '@example.edu', 'sent', now() - interval '2 days' from generate_series(1, 21) i;
do $$ declare h json; v_id uuid; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'amber' and h->'reasons'->0->>'code' = 'tracking'
               and h->'reasons'->0->>'title' = 'Open/click tracking may be down — check the email-track function', '0039 health: 21 member emails, 0 opens/clicks → amber');
  select id into v_id from email_messages where campaign_id = 'announcement:t39track' limit 1;
  insert into email_events (message_id, type) values (v_id, 'open');
  perform t.eq(email_health_data(now())->>'status', 'green', '0039 health: one open → tracking works');
end $$;
-- daily budget more than 90% used
update app_config set email_daily_budget = 20, email_reserve = 2;
update email_messages set sent_at = now() - interval '1 hour' where campaign_id = 'announcement:t39track';
do $$ declare h json; begin
  h := email_health_data(now());
  perform t.ok(h->>'status' = 'amber' and exists (select 1 from json_array_elements(h->'reasons') e where e->>'code' = 'budget'
               and e->>'title' = 'Today’s email budget is 100% used (21 of 20)'), '0039 health: budget > 90% → amber');
end $$;
rollback;

-- =============================================================================
-- 0040. PRE-APPROVED ADMINS: chair-only list, normalization, promotion on verify / right away,
--       never chairs, never unverified, notice + System log row, used_at kept.
-- =============================================================================
\set as_pa1 'reset role; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000040a1''; set role authenticated;'
begin;
:as_super
alter table auth.users disable trigger on_auth_user_mark_test_verified;
update profiles set role = 'chair' where id in (t.u('chair1'), t.u('dave'));   -- dave plays a second chair (example.edu address)
update profiles set role = 'admin' where id = t.u('admin');
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'), t.u('carol'));
update profiles set email_verified_at = coalesce(email_verified_at, now()) where id in (t.u('chair1'), t.u('dave'), t.u('admin'), t.u('alice'), t.u('bob'));
update profiles set email_verified_at = null where id = t.u('carol');
do $$ begin perform set_config('t.act40', (select coalesce(max(id), 0) from admin_actions)::text, false); end $$;
-- signed up (quick start, not confirmed yet) BEFORE being added
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000040a1', 'Later40@Example.edu', '{"handle":"later40","display_name":"Later Forty","campus":"unc"}'),
  ('00000000-0000-0000-0000-0000000040a2', 'conf40@example.edu', '{"handle":"conf40","display_name":"Conf Forty","campus":"duke"}');
do $$ begin
  perform t.ok((select role = 'participant' and email_verified_at is null from profiles where id = '00000000-0000-0000-0000-0000000040a1'), '0040 setup: quick-start account starts unverified');
  perform t.ok((select relrowsecurity from pg_class where oid = 'public.admin_preapproved'::regclass), '0040: RLS on admin_preapproved');
  perform t.eq((select count(*) from pg_policies where tablename = 'admin_preapproved'), 0::bigint, '0040: no policies (RPCs only)');
end $$;

-- ---- permissions ----
:as_anon
do $$ begin
  perform t.denied('select * from list_preapproved_admins()', '0040: anon can''t list');
  perform t.denied($q$select add_preapproved_admins(array['x40@example.edu'])$q$, '0040: anon can''t add');
  perform t.denied($q$select remove_preapproved_admin('x40@example.edu')$q$, '0040: anon can''t remove');
  perform t.denied('select count(*) from admin_preapproved', '0040: anon can''t read the table');
end $$;
:as_alice
do $$ begin
  perform t.throws('select * from list_preapproved_admins()', 'forbidden', '0040: participants can''t list');
  perform t.throws($q$select add_preapproved_admins(array['x40@example.edu'])$q$, 'forbidden', '0040: participants can''t add');
  perform t.throws($q$select remove_preapproved_admin('x40@example.edu')$q$, 'forbidden', '0040: participants can''t remove');
  perform t.denied('select count(*) from admin_preapproved', '0040: participants can''t read the table');
  perform t.denied($q$insert into admin_preapproved (email) values ('me40@example.edu')$q$, '0040: participants can''t write the table');
  perform t.denied(format('select preapproved_promote(%L)', auth.uid()), '0040: the promotion helper isn''t callable');
end $$;
:as_admin
do $$ begin
  perform t.throws('select * from list_preapproved_admins()', 'forbidden', '0040: admins (not chairs) can''t list');
  perform t.throws($q$select add_preapproved_admins(array['x40@example.edu'])$q$, 'forbidden', '0040: admins (not chairs) can''t add');
end $$;

-- ---- add: normalization, dedupe, skip reasons, immediate promotion ----
:as_chair1
do $$ declare r json; begin
  perform t.throws('select add_preapproved_admins(array[]::text[])', 'invalid', '0040 add: empty list refused');
  r := add_preapproved_admins(array['  New.Admin40@Example.EDU ', 'new.admin40@example.edu', 'NEW.admin40@EXAMPLE.edu', 'not-an-email', '', 'a@b',
                                    'later40@example.edu', 'conf40@example.edu', 'BOB@example.edu', 'helper@example.edu', ' Dave@Example.edu']);
  perform t.eq((select string_agg(x->>'email' || ':' || (x->>'promoted'), ',') from json_array_elements(r->'added') x),
               'new.admin40@example.edu:false,later40@example.edu:false,conf40@example.edu:false,bob@example.edu:true',
               '0040 add: trimmed + lower-cased, added in order; Bob (already verified) promoted right away');
  perform t.eq((select string_agg(x->>'email' || ':' || (x->>'reason'), ',') from json_array_elements(r->'skipped') x),
               'new.admin40@example.edu:duplicate,new.admin40@example.edu:duplicate,not-an-email:invalid,a@b:invalid,helper@example.edu:already_admin,dave@example.edu:already_admin',
               '0040 add: duplicates, invalid and existing staff skipped with a reason (blank lines ignored)');
  r := add_preapproved_admins(array['Later40@example.edu', 'bob@example.edu']);
  perform t.ok(json_array_length(r->'added') = 0 and (select bool_and(x->>'reason' = 'already_listed') from json_array_elements(r->'skipped') x), '0040 add: already on the list (used or not) → skipped');
end $$;
:as_super
do $$ declare a admin_actions; begin
  perform t.eq((select count(*) from admin_preapproved), 4::bigint, '0040: 4 entries stored');
  perform t.ok(not exists (select 1 from admin_preapproved where email in ('helper@example.edu', 'dave@example.edu')), '0040: staff emails never stored');
  perform t.eq((select role from profiles where id = t.u('bob')), 'admin', '0040 immediate: verified participant becomes admin when added');
  perform t.ok((select used_at is not null and used_by = t.u('bob') from admin_preapproved where email = 'bob@example.edu'), '0040 immediate: entry kept, marked used (used_at / used_by)');
  perform t.eq((select count(*) from notifications where user_id = t.u('bob') and title = 'You’re now a YACquest admin' and created_at = now()
                and body = 'You can review submissions, award points and run events. Thanks for helping!'), 1::bigint, '0040 immediate: the same notice set_role sends');
  select * into a from admin_actions where id > current_setting('t.act40')::bigint and action = 'role_changed' and target_user_id = t.u('bob');
  perform t.ok(a.actor_id is null and a.actor_name = 'System' and a.details->>'reason' = 'pre-approved' and a.details->>'from' = 'participant' and a.details->>'to' = 'admin',
               '0040 immediate: logged role_changed, actor System, reason pre-approved');
  perform t.eq((select count(*) from admin_actions where id > current_setting('t.act40')::bigint and action = 'role_changed' and target_user_id = t.u('bob')), 1::bigint, '0040: exactly one log row');
  perform t.ok(exists (select 1 from admin_actions where id > current_setting('t.act40')::bigint and action = 'preapproved_admins_added' and (details->>'count')::int = 4 and (details->>'promoted')::int = 1),
               '0040 add: the chair''s change is logged (counts only)');
  perform t.ok(position('@' in (select string_agg(details::text, '') from admin_actions where id > current_setting('t.act40')::bigint)) = 0, '0040: no emails in the action log');
end $$;

-- ---- list: statuses ----
:as_chair1
do $$ begin
  perform t.eq((select status from list_preapproved_admins() where email = 'new.admin40@example.edu'), 'waiting', '0040 list: no account yet → waiting');
  perform t.eq((select status from list_preapproved_admins() where email = 'later40@example.edu'), 'needs_confirm', '0040 list: account not confirmed → needs_confirm');
  perform t.ok((select status = 'admin' and used_at is not null and display_name = 'Bob' from list_preapproved_admins() where email = 'bob@example.edu'), '0040 list: promoted → admin + joined date');
  perform t.eq((select added_by_name from list_preapproved_admins() where email = 'bob@example.edu'), 'Iesha', '0040 list: who added it');
end $$;

-- ---- no promotion while unverified (signing up isn't enough) ----
:as_super
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000040a3', 'new.admin40@example.edu', '{"handle":"newadmin40","display_name":"New Admin","campus":"ncsu"}');
update auth.users set email_confirmed_at = created_at + interval '1 second' where id = '00000000-0000-0000-0000-0000000040a3';  -- quick-start auto-confirm: not a verification
do $$ begin
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000040a3'), 'participant', '0040: signing up (unverified) does NOT promote');
  perform t.ok((select used_at is null from admin_preapproved where email = 'new.admin40@example.edu'), '0040: entry still unused');
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000040a1'), 'participant', '0040: listed but unverified account stays participant');
end $$;

-- ---- promotion when they confirm: the app's link (verify_email_token) ----
do $$ begin
  perform set_config('t.tok40', (select substring(body_text from '#/verify\?t=([0-9a-f]+)') from email_messages where kind = 'verify_email' and email = 'later40@example.edu'), false);
end $$;
:as_anon
do $$ begin
  perform t.eq(verify_email_token(current_setting('t.tok40'))->>'status', 'verified', '0040 verify: link works as before');
end $$;
:as_super
do $$ declare a admin_actions; begin
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000040a1'), 'admin', '0040 verify: pre-approved person becomes admin on confirming');
  perform t.ok((select used_at is not null and used_by = '00000000-0000-0000-0000-0000000040a1' from admin_preapproved where email = 'later40@example.edu'), '0040 verify: used_at / used_by set');
  perform t.ok(exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000040a1' and title = 'You’re now a YACquest admin'), '0040 verify: admin notice');
  perform t.ok(exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000040a1' and title = 'Email confirmed ✓'), '0040 verify: the usual "Email confirmed" notice too');
  select * into a from admin_actions where id > current_setting('t.act40')::bigint and action = 'role_changed' and target_user_id = '00000000-0000-0000-0000-0000000040a1';
  perform t.ok(a.actor_name = 'System' and a.details->>'reason' = 'pre-approved', '0040 verify: logged as System, pre-approved');
end $$;

-- ---- promotion through a later Supabase confirmation (auth confirm path) ----
update auth.users set email_confirmed_at = created_at + interval '5 minutes' where id = '00000000-0000-0000-0000-0000000040a2';
do $$ begin
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000040a2'), 'admin', '0040 auth confirm: a later Supabase confirmation promotes too');
  perform t.ok((select used_by = '00000000-0000-0000-0000-0000000040a2' from admin_preapproved where email = 'conf40@example.edu'), '0040 auth confirm: entry marked used');
end $$;

-- ---- not on the list → nothing; chairs and admins untouched; never demotes ----
update profiles set email_verified_at = now() where id = t.u('carol');
insert into admin_preapproved (email) values ('dave@example.edu'), ('helper@example.edu');   -- (the RPC refuses these; a stray row must still be harmless)
update profiles set email_verified_at = null where id in (t.u('dave'), t.u('admin'));
update profiles set email_verified_at = now() where id in (t.u('dave'), t.u('admin'));
do $$ begin
  perform t.eq((select role from profiles where id = t.u('carol')), 'participant', '0040: verifying when not on the list changes nothing');
  perform t.eq((select role from profiles where id = t.u('dave')), 'chair', '0040: a YACquest Chair is never touched');
  perform t.eq((select role from profiles where id = t.u('admin')), 'admin', '0040: an admin stays an admin');
  perform t.ok((select bool_and(used_at is null) from admin_preapproved where email in ('dave@example.edu', 'helper@example.edu')), '0040: their rows stay unused');
  perform t.eq(preapproved_promote(t.u('dave')), false, '0040: promote helper refuses chairs');
  delete from admin_preapproved where email in ('dave@example.edu', 'helper@example.edu');
end $$;

-- ---- remove (never demotes) + a later manual change still logs the chair ----
:as_chair1
do $$ begin
  perform t.ok(remove_preapproved_admin('  BOB@example.edu '), '0040 remove: normalized, removed');
  perform t.ok(not remove_preapproved_admin('bob@example.edu'), '0040 remove: second time → false');
  perform t.eq((select role from profiles where id = t.u('bob')), 'admin', '0040 remove: never demotes');
  perform set_role('00000000-0000-0000-0000-0000000040a1', 'participant');
  perform t.eq((select status from list_preapproved_admins() where email = 'later40@example.edu'), 'removed', '0040 list: promoted then removed by a chair → removed');
end $$;
:as_super
do $$ begin
  perform t.ok(exists (select 1 from admin_actions where id > current_setting('t.act40')::bigint and action = 'role_changed' and target_user_id = '00000000-0000-0000-0000-0000000040a1'
               and actor_name = 'Iesha' and details->>'to' = 'participant' and not details ? 'reason'), '0040: set_role is still logged with the chair as actor');
  perform t.eq((select role from profiles where id = '00000000-0000-0000-0000-0000000040a1'), 'participant', '0040: not re-promoted');
end $$;
rollback;

-- =============================================================================
-- 0041: seasonal items wearable only during their holiday's window; daily cleanup; edition stars
-- =============================================================================
:as_super
-- ---- the window rule (real 0035/0036 windows, fixed timestamps), Dec → Jan wrap ----
do $$ begin
  perform t.eq(season_of('2026-12-10'), '2026-27', '0041 season_of: December → 2026-27');
  perform t.eq(season_of('2027-06-30'), '2026-27', '0041 season_of: Jun 30 → same season');
  perform t.eq(season_of('2027-07-01'), '2027-28', '0041 season_of: Jul 1 → next season');
  perform t.eq(season_of('2099-08-01'), '2099-00', '0041 season_of: century wrap');
  -- Christmas Dec 1–31 (New York)
  perform t.ok(not seasonal_item_wearable('holiday_hat', '2026-12-01 04:59Z'), '0041 wear: 11:59 PM Nov 30 in New York → not yet');
  perform t.ok(seasonal_item_wearable('holiday_hat', '2026-12-01 05:00Z'), '0041 wear: midnight Dec 1 in New York → wearable');
  perform t.ok(seasonal_item_wearable('holiday_hat', '2027-01-01 04:30Z'), '0041 wear: 11:30 PM Dec 31 in New York → still wearable');
  perform t.ok(not seasonal_item_wearable('holiday_hat', '2027-01-01 00:00-05'), '0041 wear: Jan 1 → Christmas closed');
  -- Dec → Jan wrap
  perform t.ok(seasonal_item_wearable('kwanzaa_scarf', '2026-12-31 23:59-05') and seasonal_item_wearable('kwanzaa_scarf', '2027-01-01 00:00-05'), '0041 wrap: Kwanzaa across New Year');
  perform t.ok(seasonal_item_wearable('kwanzaa_scarf', '2027-01-08 23:59-05'), '0041 wrap: Kwanzaa through Jan 8');
  perform t.ok(not seasonal_item_wearable('kwanzaa_scarf', '2027-01-09 00:00-05'), '0041 wrap: Kwanzaa closed Jan 9');
  perform t.ok(seasonal_item_wearable('rosca_de_reyes', '2027-01-13 23:59-05') and not seasonal_item_wearable('rosca_de_reyes', '2027-01-14 00:00-05'), '0041 wrap: Three Kings Day through Jan 13');
  perform t.ok(seasonal_item_wearable('rosca_de_reyes', '2026-12-01 00:00-05') and not seasonal_item_wearable('rosca_de_reyes', '2026-11-30 23:59-05'), '0041 wrap: Three Kings Day (keyed 2027) opens Dec 1, 2026');
  perform t.ok(seasonal_item_wearable('red_envelope', '2027-01-20 12:00-05') and seasonal_item_wearable('red_envelope', '2027-02-20 23:59-05'), '0041 wrap: Lunar New Year Jan 20 + Feb 20');
  perform t.ok(not seasonal_item_wearable('red_envelope', '2027-02-21 00:00-05'), '0041 wrap: Lunar New Year closed Feb 21');
  perform t.ok(seasonal_item_wearable('red_envelope', '2027-12-01 00:00-05'), '0041 wrap: Lunar New Year 2028 window opens Dec 1, 2027');
  -- everything else, any time
  perform t.ok(seasonal_item_wearable('party_hat', '2027-07-04 12:00-04') and seasonal_item_wearable('cozy_beanie', '2027-07-04 12:00-04')
               and seasonal_item_wearable('moonlit_nook', '2027-07-04 12:00-04') and seasonal_item_wearable('hero_crown', '2027-07-04 12:00-04')
               and seasonal_item_wearable('nope', '2027-07-04 12:00-04'), '0041 wear: regular, limited (Brew & Quest), staff and unknown items any time');
  -- the friendly message: the next window, else the latest one
  perform t.eq(seasonal_wear_message('dreidel', '2027-01-20 12:00-05'), 'Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!', '0041 message: Hanukkah in January');
  perform t.eq(seasonal_wear_message('kwanzaa_scarf', '2027-01-20 12:00-05'), 'Kwanzaa items can be worn Dec 1 – Jan 8. They’ll be back next season!', '0041 message: Kwanzaa (crosses New Year)');
  perform t.eq(seasonal_wear_message('red_envelope', '2028-03-01 12:00-05'), 'Lunar New Year items can be worn Dec 1 – Feb 20. They’ll be back next season!', '0041 message: no later window known → the latest one');
end $$;

-- ---- equip_look: allowed inside the window, refused outside (real now(), windows set around today) ----
begin;
delete from seasonal_unlocks;
delete from seasonal_collections;
delete from seasonal_windows;
update profiles set role = 'participant' where id in (t.u('alice'), t.u('bob'));
insert into seasonal_windows (holiday, year, starts_on, ends_on) values
  ('christmas', 2999, (now() at time zone 'America/New_York')::date - 1, (now() at time zone 'America/New_York')::date + 1),   -- open today
  ('hanukkah',  2999, (now() at time zone 'America/New_York')::date + 10, (now() at time zone 'America/New_York')::date + 20); -- opens later
insert into seasonal_unlocks (user_id, item_id, unlocked_at) values (t.u('alice'), 'dreidel', now() - interval '400 days');
select set_config('t.season41', season_of((now() at time zone 'America/New_York')::date), false) \g /dev/null
:as_alice
do $$ declare r jsonb; begin
  r := claim_seasonal_items()::jsonb;
  perform t.ok(r ?& array['claimed', 'active', 'seasons'], '0041 claim_seasonal_items → {claimed, active, seasons}');
  perform t.eq(r->'seasons'->'holiday_hat', jsonb_build_array(current_setting('t.season41')), '0041 claim: seasons for an item claimed today');
  perform t.eq(equip_look('holiday_hat', 'candy_cane', 'snowy_pine')->>'hat', 'holiday_hat', '0041 equip: Christmas items inside their window → allowed');
  perform t.throws('select equip_look(''holiday_hat'', ''dreidel'', null)', 'out_of_season', '0041 equip: an owned Hanukkah item outside its window → out_of_season');
  perform t.ok((select hat = 'holiday_hat' and accessory = 'candy_cane' from profiles where id = auth.uid()), '0041 equip: a refused save changes nothing');
  begin
    perform equip_look(null, 'dreidel', null);
  exception when others then
    perform t.ok(sqlerrm like 'out_of_season: Hanukkah items can be worn % – %. They’ll be back next season!', '0041 equip: friendly message (' || sqlerrm || ')');
  end;
  perform t.eq(equip_look(null, null, null)::jsonb, '{"hat":null,"accessory":null,"background":null}'::jsonb, '0041 equip: clearing still works');
end $$;
:as_bob
do $$ begin
  perform t.throws('select equip_look(null, ''dreidel'', null)', 'locked', '0041 equip: not owned → still "locked" first');
end $$;
:as_super
rollback;

-- ---- daily cleanup: only closed seasonal items, once a New York day, from the send-emails call ----
begin;
delete from seasonal_windows;
delete from seasonal_cleanup_runs;
insert into seasonal_windows (holiday, year, starts_on, ends_on) values
  ('christmas', 2999, (now() at time zone 'America/New_York')::date - 1, (now() at time zone 'America/New_York')::date + 1);
update profiles set hat = 'holiday_hat', accessory = 'dreidel,medal', background = 'snowy_pine' where id = t.u('alice');  -- Christmas open, Hanukkah closed (0042: + a regular medal)
update profiles set hat = 'cozy_beanie', accessory = 'gold_chain', background = 'three_sisters' where id = t.u('bob');   -- limited + regular + closed seasonal
update profiles set hat = 'crown', accessory = 'latte_aplus', background = 'moonlit_nook' where id = t.u('carol');       -- nothing seasonal
do $$ declare r jsonb; n bigint := (select count(*) from notifications); begin
  r := clear_closed_seasonal_looks(now(), false);
  perform t.eq(r, '{"cleared": 2}'::jsonb, '0041 cleanup: two people changed');
  perform t.ok((select hat = 'holiday_hat' and accessory = 'medal' and background = 'snowy_pine' from profiles where id = t.u('alice')), '0041 cleanup: closed Hanukkah item off, open Christmas items stay (0042: the medal stays on)');
  perform t.ok((select hat = 'cozy_beanie' and accessory = 'gold_chain' and background is null from profiles where id = t.u('bob')), '0041 cleanup: limited + regular items never touched');
  perform t.ok((select hat = 'crown' and accessory = 'latte_aplus' and background = 'moonlit_nook' from profiles where id = t.u('carol')), '0041 cleanup: nothing seasonal → unchanged');
  perform t.eq((select count(*) from notifications), n, '0041 cleanup: notifies nobody');
  update profiles set background = 'three_sisters' where id = t.u('bob');
  perform t.eq(clear_closed_seasonal_looks(now(), false), '{"skipped": "ran_today"}'::jsonb, '0041 cleanup: once per New York day');
  perform t.eq((select background from profiles where id = t.u('bob')), 'three_sisters', '0041 cleanup: skipped run changes nothing');
  perform t.eq(clear_closed_seasonal_looks(now() + interval '1 day', false), '{"cleared": 1}'::jsonb, '0041 cleanup: the next day it runs again (Christmas still open: only Bob changes)');
  perform t.eq(clear_closed_seasonal_looks(now() + interval '3 days', false), '{"cleared": 1}'::jsonb, '0041 cleanup: Christmas window closed → Alice''s Christmas items come off');
  perform t.ok((select hat is null and accessory = 'medal' and background is null from profiles where id = t.u('alice')), '0041 cleanup: Alice has nothing seasonal left on');
  perform t.eq((select count(*) from seasonal_cleanup_runs), 3::bigint, '0041 cleanup: one run row per day');
end $$;
rollback;

-- the send-emails call runs it (once a day), and a failing cleanup never blocks the emails
begin;
delete from seasonal_windows;
delete from seasonal_cleanup_runs;
update profiles set hat = 'cozy_beanie', accessory = 'dreidel', background = 'three_sisters' where id = t.u('bob');
create function t.boom() returns trigger language plpgsql as $f$ begin raise exception 'boom'; end $f$;
create trigger t_boom before insert on seasonal_cleanup_runs for each row execute function t.boom();
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.ok((select accessory = 'dreidel' and background = 'three_sisters' from profiles where id = t.u('bob')), '0041 hook: a failing cleanup is skipped, enqueue_weekly_report_if_due still returns');
end $$;
drop trigger t_boom on seasonal_cleanup_runs;
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.ok(position('clear_closed_seasonal_looks' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0
               and position('purge_email_data' in pg_get_functiondef('public.enqueue_weekly_report_if_due()'::regprocedure)) > 0,
               '0041 hook: enqueue_weekly_report_if_due calls the cleanup (and still the 0037 purge)');
  perform t.ok((select hat = 'cozy_beanie' and accessory is null and background is null from profiles where id = t.u('bob')), '0041 hook: send-emails call cleared the closed seasonal items, kept the limited hat');
  perform t.eq((select count(*) from seasonal_cleanup_runs where day = (now() at time zone 'America/New_York')::date), 1::bigint, '0041 hook: today''s run recorded');
  update profiles set accessory = 'dreidel' where id = t.u('bob');
end $$;
:as_service
select enqueue_weekly_report_if_due() \g /dev/null
:as_super
do $$ begin
  perform t.eq((select accessory from profiles where id = t.u('bob')), 'dreidel', '0041 hook: a second send-emails run the same day doesn''t clean again');
end $$;
rollback;

-- ---- edition rows: a claim in a second season adds a second row ----
begin;
delete from seasonal_unlocks;
delete from seasonal_collections;
update profiles set role = 'participant' where id = t.u('alice');
do $$ declare v text[]; n bigint; begin
  v := claim_seasonal_for(t.u('alice'), '2026-12-10 12:00-05');
  perform t.eq(cardinality(v), 17, '0041 editions: Dec 10, 2026 claims the 17 winter items');
  perform t.eq((select array_agg(season order by season) from seasonal_collections where user_id = t.u('alice') and item_id = 'holiday_hat'), array['2026-27'], '0041 editions: one row for 2026–27');
  n := (select count(*) from notifications where user_id = t.u('alice') and kind = 'seasonal');
  perform t.ok((select bool_and(body = 'Free in Prize → Wardrobe → Collection while it lasts. Yours to keep in your Collection, wearable every year during the holiday. Tap “About this item” to learn what it celebrates.')
                  from notifications where user_id = t.u('alice') and kind = 'seasonal'), '0041 notification body: new wording');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2026-12-20 12:00-05'), '{}'::text[], '0041 editions: same season again → nothing new');
  perform t.eq((select count(*) from seasonal_collections where user_id = t.u('alice')), 17::bigint, '0041 editions: same season → no extra rows');
  perform t.eq(claim_seasonal_for(t.u('alice'), '2027-12-10 12:00-05'), '{}'::text[], '0041 editions: next winter → already owned, nothing "new"');
  perform t.eq((select array_agg(season order by season) from seasonal_collections where user_id = t.u('alice') and item_id = 'holiday_hat'), array['2026-27', '2027-28'], '0041 editions: second season → second row');
  perform t.eq((select count(*) from seasonal_collections where user_id = t.u('alice')), 34::bigint, '0041 editions: every winter item twice');
  perform t.eq((select count(*) from notifications where user_id = t.u('alice') and kind = 'seasonal'), n, '0041 editions: no second notification');
  perform t.ok(not exists (select 1 from seasonal_collections where user_id = t.u('alice') and item_id = 'three_sisters'), '0041 editions: November items not collected');
  perform claim_seasonal_for(t.u('alice'), '2027-11-05 12:00-05');
  perform t.eq((select array_agg(season) from seasonal_collections where user_id = t.u('alice') and item_id = 'three_sisters'), array['2027-28'], '0041 editions: November 2027 → three_sisters 2027–28');
end $$;
rollback;

-- ---- back-fill (re-running 0041 on existing unlocks) ----
begin;
delete from seasonal_collections;
delete from seasonal_unlocks;
insert into seasonal_unlocks (user_id, item_id, unlocked_at) values
  (t.u('alice'), 'diya',             '2026-11-05 12:00-05'),
  (t.u('alice'), 'red_envelope',     '2027-02-01 12:00-05'),   -- February → same 2026–27 season
  (t.u('bob'),   'land_of_longleaf', '2027-07-01 03:30Z'),     -- 11:30 PM Jun 30 in New York → 2026–27
  (t.u('bob'),   'kinara_glow',      '2027-07-01 05:00Z');     -- 1 AM Jul 1 in New York → 2027–28
insert into seasonal_collections (user_id, item_id, season, collected_at) values (t.u('alice'), 'diya', '2025-26', '2025-11-05 12:00-05');
\ir ../migrations/0041_seasonal_wear_windows.sql
\ir ../migrations/0041_seasonal_wear_windows.sql
do $$ begin
  perform t.eq((select string_agg(item_id || ':' || season, ',' order by item_id, season) from seasonal_collections where user_id in (t.u('alice'), t.u('bob'))),
               'diya:2025-26,diya:2026-27,kinara_glow:2027-28,land_of_longleaf:2026-27,red_envelope:2026-27',
               '0041 back-fill: one row per unlock for its New York season, existing rows kept, re-run adds nothing');
  perform t.eq((select collected_at from seasonal_collections where user_id = t.u('alice') and item_id = 'red_envelope'), timestamptz '2027-02-01 12:00-05', '0041 back-fill: collected_at = unlocked_at');
end $$;
rollback;

-- ---- permissions: no direct table access, helpers internal ----
:as_alice
do $$ begin
  perform t.denied('select * from seasonal_collections', '0041: participants can''t read seasonal_collections');
  perform t.denied('insert into seasonal_collections (user_id, item_id, season) values (auth.uid(), ''crown'', ''2026-27'')', '0041: participants can''t write seasonal_collections');
  perform t.denied('select * from seasonal_cleanup_runs', '0041: participants can''t read seasonal_cleanup_runs');
  perform t.denied('select seasonal_item_wearable(''dreidel'', now())', '0041: seasonal_item_wearable is internal');
  perform t.denied('select seasonal_wear_message(''dreidel'', now())', '0041: seasonal_wear_message is internal');
  perform t.denied('select season_of(current_date)', '0041: season_of is internal');
  perform t.denied('select clear_closed_seasonal_looks(now(), true)', '0041: participants can''t run the cleanup');
  perform t.denied('select enqueue_weekly_report_if_due()', '0041: enqueue still service_role only');
end $$;
:as_anon
do $$ begin
  perform t.denied('select * from seasonal_collections', '0041: anon can''t read seasonal_collections');
  perform t.denied('select equip_look(null, null, null)', '0041: anon can''t equip');
  perform t.denied('select claim_seasonal_items()', '0041: anon can''t claim');
end $$;
:as_service
do $$ begin
  perform t.denied('select clear_closed_seasonal_looks(now(), true)', '0041: the cleanup only runs inside enqueue_weekly_report_if_due');
end $$;
:as_super
-- =============================================================================
:as_super
select 'PASSED: ' || current_setting('t.passed') || ' assertions' as result;
