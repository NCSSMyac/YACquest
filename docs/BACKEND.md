# YACquest backend (Supabase) — contract

The database SQL (`supabase/migrations/*.sql`) and the front end's live API (`src/api/live.ts`) **both follow this file**. If you change one, update this file and the other.

## Principles
- **Points only change through the `ledger` table**, and only via `security definer` RPC functions that check the caller's role. Nobody (not even admins) can insert into `ledger`, `prize_claims` or `profiles.role` directly.
- **Row Level Security (RLS) is on for every table.** Reads go through table selects (allowed by RLS) or RPCs; all writes go through RPCs.
- Settings live in the one-row `app_config` table. Defaults match `src/config.ts`; keep them in sync.
- Times are `timestamptz`. IDs are `uuid` (`gen_random_uuid()`), except `activities.id` (text slug) and `ledger.id` (bigint identity).
- Every RPC raises errors as `raise exception using errcode = 'P0001', message = '<code>: <friendly message>'`. The front end splits on the first `': '` → `ApiError(code, message)`. Codes match the mock (`wrong_password`, `expired`, `duplicate`, `not_open`, `limit`, `forbidden`, `reason`, `amount`, `confirm`, `not_found`, `already_reviewed`, `has_attendees`, `chair_limit`, `not_verified`, `last_chair`, `handle`, `friendCode`, …).

## Roles
| role | who | can |
|---|---|---|
| `participant` | anyone who signs up | earn points, submit proof, claim prize |
| `admin` | helpers granted by a YACquest Chair | review submissions, award/adjust points, create/edit events, see event passwords, search players, see suggestions, overview, send announcements (incl. email to everyone, since 0012) — **all campuses** |
| `chair` | the YACquest Chairs (up to `app_config.max_chairs` = 6, since 0011) | everything admins can + team (admins/YACquest Chairs), prize claims & fulfillment, admin action log, system settings (weekly committee email, export, cycle reset) |

- **Bootstrap:** table `chair_bootstrap(email)` seeded with `iesha.landis.yac@ncssm.edu`, `jacob.rodriguez.yac@ncssm.edu`. When an auth user is created with one of those emails, their profile starts as `chair`. (They still must confirm the email before they can log in.)
- **Max 2 YACquest Chairs in 0001; up to 6 since 0011** (`app_config.max_chairs`; `set_role` can make YACquest Chairs, see 0011). In 0001 `set_role` couldn't create YACquest Chairs. A YACquest Chair passes their seat with `transfer_chair(target)` → target becomes `chair`, caller becomes `admin`, in one transaction. A YACquest Chair cannot demote the other YACquest Chair. Emergency recovery: run SQL in the Supabase dashboard (see SETUP.md).
- Only accounts with a **confirmed email** (`auth.users.email_confirmed_at is not null`) can be made admin or YACquest Chair (`not_verified`).
- Helper SQL functions: `is_admin()` (admin or YACquest Chair), `is_chair()`, both `stable security definer` reading `profiles.role` for `auth.uid()`.

## Tables (public schema)
- `app_config` (id int pk check id=1, prize_goal int 650 **(350 since 0014; 0016 briefly set 300, now a no-op; 350 since 0018)**, prize_count int 5 **(4 since 0004)**, prize_value_usd int 50 **(75 since 0004)**, fulfill_by date '2027-05-15', tier1_points 40 **(35 since 0003; column default 35 since 0017)**, tier2_points 20, tier3_points 5, digital_per_week 1, social_tag_per_month 2, referrals_per_cycle 3, photos_per_event 1, photos_per_cycle 4, max_chairs **(6, since 0011)**)
- `cycles` (id uuid, name text, starts_at, ends_at, is_active bool, archived_at) — exactly one active. Seed: '2026–27 Pilot', 2026-10-15 → 2027-05-01 23:59:59 America/New_York. (The app *shows* the quest as Nov 8, 2026 – May 1, 2027, the first event — `CYCLE.displayStart` in src/config.ts, display only; the database start stays Oct 15.) Helper `active_cycle_id()`.
- `chair_bootstrap` (email citext pk)
- `activities` (id text pk, tier int 1–3, title text, method text check in ('event_password','screenshot','photo','lead_award','referral')) — seeded with the 13 ids in `src/lib/activities.ts`.
- `profiles` (id uuid pk → auth.users on delete cascade, handle citext unique 3–20 `[a-zA-Z0-9_.]`, display_name text 2–24, email citext, campus text check in ('duke','unc','ncsu'), role text default 'participant', avatar text check in ('yak','knight','mage','ranger'), friend_code text unique like 'YAC-XXXX', referred_by uuid → profiles, email_opt_in bool default true, points int default 0 **(current cycle total, maintained by ledger trigger)**, created_at)
- `events` (id uuid, cycle_id, title, campus text check in ('duke','unc','ncsu','all'), cross_campus bool, kind text check in ('home','cross_campus','panel') **(since 0002: kind decides points — cross_campus → Tier 1 and campus forced to 'all'; home/panel → Tier 2 and need a host campus; cross_campus flag is derived)**, location, starts_at, ends_at, check_in_grace_minutes int default 60, activity_id text → activities, attendee_count int default 0, created_by uuid, created_at)
- `event_secrets` (event_id uuid pk → events on delete cascade, password text) — admins only.
- `event_rsvps` **(0022)** (event_id → events on delete cascade, user_id → profiles on delete cascade, created_at; pk (event_id, user_id)) — written only by `set_rsvp()`.
- `submissions` (id uuid, cycle_id, user_id, activity_id, event_id null, image_path text — storage path in bucket `proofs`, note text ≤280, status text 'pending'|'approved'|'rejected', reviewer_id, review_reason, created_at, reviewed_at)
- `ledger` (id bigint identity, cycle_id, user_id, amount int ≠ 0, source text check in ('checkin','submission','manual','referral'), activity_id null, ref_id text null, reason text, created_by uuid null, created_at)
- `prize_claims` (id uuid, cycle_id, spot int, user_id, display_name text, campus text, qualified_at, status text 'qualified'|'info_submitted'|'fulfilled'|'revoked', reference text, contact jsonb {fullName,email,preference,notes}, fulfilled_at, revoked_at, revoke_reason). Partial unique indexes: (cycle_id, spot) where status <> 'revoked'; (cycle_id, user_id) where status <> 'revoked'.
- `notifications` (id uuid, user_id, kind text, title, body, read bool default false, created_at)
- `prize_suggestions` (id uuid, user_id, idea text ≤300, created_at)
- `sync_status` (id int pk =1, last_sync_at, rows_pushed, rows_pulled, conflicts, state text default 'not_configured', sheet_url text)

### RLS read rules
- `profiles`: own row; admins read all.
- `events`: any authenticated user. `event_secrets`: admins only. `event_rsvps` (0022): own rows only (counts via `event_rsvp_summary()`, lists via `admin_event_rsvps()`).
- `activities`, `app_config`, `cycles`: any authenticated user (app_config/activities also anon).
- `submissions`, `ledger`, `notifications`: own rows; admins read all (notifications: own only).
- `prize_claims`: own rows; YACquest Chairs read all. (Public view of the race is the `prize_status()` RPC — no contact info.)
- `prize_suggestions`: admins.
- `sync_status`: YACquest Chairs.
- Storage bucket `proofs` (private): authenticated users may upload only under `<their uid>/…`; read own files; admins read all.

## Triggers
1. **New auth user → profile** (`after insert on auth.users`, security definer). Reads `raw_user_meta_data`: `handle`, `display_name`, `campus`, `avatar`, `friend_code` (optional, the *referrer's* code). Generates a unique `friend_code` (`YAC-` + 4 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`). Role = `chair` if email in `chair_bootstrap`, else `participant`. Inserts a welcome notification. Invalid/duplicate handle → raise so signup fails (front end pre-checks with `handle_available`).
2. **Ledger insert → points + prize race** (`after insert on ledger`): recompute `profiles.points` = sum of ledger for user in active cycle, then call `refresh_prize_race(cycle_id)` which, under `lock table prize_claims in share row exclusive mode`:
   - **revokes** any non-revoked, non-fulfilled claim whose user now has `points < prize_goal` (status 'revoked', revoked_at, revoke_reason 'Points fell below the goal after a correction', notify the user);
   - **fills open spots** (lowest free spot numbers 1..prize_count) with eligible participants (`role='participant'`, `points >= prize_goal`, no active claim) **ordered by the time they most recently crossed the goal** (running ledger sum; tie → ledger id), notify each winner ("You won spot #N!").

## RPC functions (all `security definer`, `set search_path = public`)
Anon-callable:
- `handle_available(p_handle text) → boolean`
- `friend_code_exists(p_code text) → boolean`

Participant (authenticated):
- `dashboard_stats() → json {points, rankOverall, rankCampus, participants, referralsUsed, unreadCount}` (ranks: 1 + count of participants with more points; participants = count role 'participant')
- `leaderboard(p_limit int default 10, p_campus text default null) → table(rank int, user_id uuid, display_name text, campus text, avatar text, points int)` — participants only, ordered points desc, display_name asc; ties share rank (`rank()` window).
- `my_rank() → same row shape` (null if not a participant)
- `campus_cup() → table(campus text, members int, total_points int, per_capita numeric)` per-capita desc
- `prize_status() → json {goal, total, remaining, claims:[{spot,userId,displayName,campus,qualifiedAt,status}]}` (non-revoked claims, spot asc)
- `check_in(p_event_id uuid, p_password text) → json {points int, activityId text}` — rules: event exists (`not_found`); now ≥ starts_at − 30 min (`not_open`); now ≤ ends_at + grace (`expired`); not already checked in (ledger source 'checkin' ref_id = event id → `duplicate`); password case-insensitive trimmed match (`wrong_password`). Activity: cross_campus or campus='all' → `cross_campus_event` (tier 1); kind 'panel' → `panel_mentorship`; else `home_event`. Inserts ledger, bumps attendee_count. **Referral:** if this is the user's first check-in this cycle and `referred_by` is set and the referrer has < referrals_per_cycle 'referral' rows this cycle → ledger tier-1 'referral' for referrer (activity `bring_new_alum`, ref_id = new user id) + notification.
- `can_submit(p_activity_id text, p_event_id uuid default null) → text` (null = OK, else friendly reason) — same rules as the mock's `submissionBlocker`: method must be screenshot/photo; once-per-cycle for `annual_fund`, `follow_ig`; tier-3 combined ≤ digital_per_week per ISO week (America/New_York, Monday start), counting pending+approved; `social_tag` ≤ social_tag_per_month per calendar month; `event_photos` needs an event the user checked into, ≤ photos_per_event per event, ≤ photos_per_cycle per cycle.
- `submit_proof(p_activity_id text, p_event_id uuid, p_image_path text, p_note text) → submissions row` — re-runs `can_submit` (`limit`), image_path must start with `<uid>/` (`file_type`), note ≤ 280.
- `submit_claim_info(p_full_name text, p_email text, p_preference text, p_notes text) → json claim` — own active claim (`no_claim`), not fulfilled; sets contact, status 'info_submitted', reference `YQ-<year>-<spot 2 digits><4 random>` if null.
- `suggest_prize(p_idea text)` (3–300 chars)
- `mark_notifications_read(p_ids uuid[] default null)` (null = all own)
- `update_profile(p_display_name text, p_avatar text, p_email_opt_in boolean) → profiles row` (nulls = unchanged; also updates display_name on own claims)

Admin (`is_admin()` else `forbidden`):
- `review_submission(p_id uuid, p_decision text, p_reason text)` — pending only (`already_reviewed`); reject needs reason (`reason`); approve → ledger tier points (source 'submission', ref_id submission id) + notification; reject → notification with reason.
- `adjust_points(p_user_id uuid, p_amount int, p_reason text)` — integer, ≠0, |x| ≤ 500 in 0001; **since 0003: at most +tier1_points (35) per entry, removals down to −prize_goal (−350)** (`amount`); reason ≥3 chars (`reason`); ledger source 'manual' + notification.
- `award_activity(p_user_id uuid, p_activity_id text, p_note text)` — ledger tier points, source 'manual', reason "<title>: <note>" + notification.
- `search_users(p_query text, p_limit int default 20) → table(id, handle, display_name, email, campus, role, points)`
- `admin_list_events() → table(events.* + password text)` newest first
- `create_event(p_event jsonb) → json event incl. password` — keys: title, campus, crossCampus, kind, location, startsAt, endsAt, checkInGraceMinutes, password. Validates title ≥3, password ≥4, ends > starts. Derives activity_id like check_in.
- `update_event(p_id uuid, p_event jsonb) → json event`
- `delete_event(p_id uuid)` — refuse if attendee_count > 0 (`has_attendees`)
- `admin_overview() → json {participants, activeThisWeek, pointsThisWeek, pendingReviews, newSignupsThisWeek, prize (same as prize_status), nearGoal:[leaderboard rows within 75 of goal (100 before 0014), unclaimed, top 10]}`

YACquest Chair (`is_chair()` else `forbidden`):
- `list_team() → table(id, display_name, handle, email, role, email_verified boolean)` — admins + YACquest Chairs
- `set_role(p_user_id uuid, p_role text)` — p_role in ('participant','admin') only (0011 adds 'chair'); target must not be a YACquest Chair (`forbidden`); for 'admin' target email must be confirmed (`not_verified`); notify target.
- `transfer_chair(p_user_id uuid)` — target ≠ caller, email confirmed; the number of YACquest Chairs stays ≤ max_chairs (2 in 0001, 6 since 0011): target → YACquest Chair, caller → admin; notify both.
- `list_claims() → setof prize_claims` (all statuses, spot asc then revoked last)
- `mark_fulfilled(p_spot int)` — active claim in active cycle + notify.
- `reset_cycle(p_confirm text, p_name text, p_ends_at timestamptz)` — p_confirm = 'RESET' (`confirm`); archive current cycle (is_active false, archived_at now()), create new active cycle, set all profiles.points = 0, notify all participants. Ledger/claims/submissions stay (they belong to the old cycle_id).
- `archives() → table(cycle name, archived_at, ledger_rows bigint, winners json)`

## Storage
Bucket `proofs`, private, 5 MB limit, image mime types only. Path: `<uid>/<uuid>.jpg`. Admin review screens use `createSignedUrls` (1 hour). Front end uploads after `can_submit` passes, then calls `submit_proof` with the path.

## Auth (Supabase dashboard settings — see SETUP.md)
Email + password; **Confirm email ON**; min password length 8; PKCE flow. Redirects: confirmation → `<site>?confirmed=1`, password reset → `<site>?reset=1` (query string, not hash, because the app uses HashRouter).

---

## 0004 — Emails, action log, winner form, $75 × 4 prizes (no Google Sheets)

**Config:** `app_config.prize_count = 4`, `prize_value_usd = 75`. Drop table `sync_status` (Google Sheets sync is cancelled).

### New tables (RLS on; **YACquest Chairs read**, nobody writes directly; writes via RPCs/triggers)
- `report_settings` (id int pk check id=1, weekly_enabled bool default true, weekly_day int 0–6 default 1 (0=Sunday, America/New_York), weekly_hour int 0–23 default 9, near_goal_points int default 150 **(75 since 0014; 0016 briefly set 50, now a no-op; 75 since 0018)**, recipients text[] default '{}' (extra emails), include_chairs bool default true, include_admins bool default true, prize_alerts_enabled bool default true, updated_at, updated_by uuid). Seed one row.
- `email_outbox` (id uuid, kind text check in ('weekly_report','prize_qualified','prize_info','test'), to_emails text[] not null, subject text, body_text text, body_html text, dedupe_key text unique not null, status text check in ('pending','sending','sent','failed') default 'pending', attempts int default 0, last_error text, created_at, sent_at). **dedupe_key prevents duplicate reports/alerts.**
- `admin_actions` (id bigint identity, actor_id uuid null, actor_name text, action text, target_user_id uuid null, target_name text, details jsonb default '{}', created_at default now()). Append-only.

### Recipients
`report_recipients() → text[]` (internal): distinct lower-case emails from `report_settings.recipients` ∪ (YACquest Chairs if include_chairs) ∪ (admins if include_admins), only profiles whose auth email is confirmed.

### Weekly committee report
`build_weekly_report() → json {subject, text, html}` (internal). Contents: spots left (`N of 4 left`); **Close to the prize**: participants with no active claim and points ≥ goal − near_goal_points, ordered by points desc, showing name, campus, points, points to go (this is the "Johnny is dominating" shout-out list); top 5 overall; Campus Cup per-capita; this week (Mon 00:00 NY): active participants, points awarded, new sign-ups; pending reviews; days left in cycle. Simple inline-styled HTML (navy/gold), plain-text twin.
- `enqueue_weekly_report_if_due() → boolean` — **service_role only**. If weekly_enabled and now (NY) is on/after weekly_day+weekly_hour of the current ISO week, insert with dedupe_key `weekly:<IYYY-IW>` (on conflict do nothing). Returns true if a row was inserted. No recipients → do nothing.
- `send_weekly_report_now() → void` — YACquest Chair; dedupe_key `weekly-manual:<epoch ms>`.
- `weekly_report_preview() → json {subject, text, html, recipients text[]}` — admin or YACquest Chair.
- `send_test_email() → void` — YACquest Chair; to the caller's email, kind 'test', dedupe `test:<uuid>`.

### Prize alerts (triggers on `prize_claims`, only if prize_alerts_enabled and recipients exist)
- After insert (a new winner): kind 'prize_qualified', dedupe `prize_qualified:<claim id>`, subject `YACquest: <name> won prize spot #N` (0039; was `🏆 YACquest: <name> won spot #N`), body says they're waiting for delivery info.
- After update when `contact` changes and is not null: kind 'prize_info', dedupe `prize_info:<claim id>:<md5(contact::text)>`. **Since 0039** subject `YACquest winner info received: <name> (spot #N)` and the body only says they sent their details, where to see them (Admin → Prizes, chairs), the deadline and the reference — no delivery details (before 0039: `URGENT 🎁 …` with the full contact). See "0039".

### Sending (Edge Function `send-emails`, run every 10 min by Supabase Cron)
- `claim_email_batch(p_limit int default 20) → setof email_outbox` — service_role only. Picks rows with status 'pending', or 'failed' with attempts < 5, or 'sending' older than 15 min; sets status 'sending', attempts+1; returns them (`for update skip locked`).
- `mark_email_result(p_id uuid, p_ok boolean, p_error text)` — service_role only. ok → 'sent', sent_at now(), last_error null; else 'failed', last_error = left(p_error, 500).
- YACquest Chair: `email_log(p_limit int default 50) → table(id, kind, to_emails, subject, status, attempts, last_error, created_at, sent_at)` newest first; `retry_email(p_id uuid)` → status 'pending', attempts 0.
- YACquest Chair: `get_report_settings() → json` (camelCase: weeklyEnabled, weeklyDay, weeklyHour, nearGoalPoints, recipients, includeChairs, includeAdmins, prizeAlertsEnabled, updatedAt) and `update_report_settings(p_settings jsonb) → json` (same keys, any subset; validate day 0–6, hour 0–23, near_goal_points 0–1000, recipients valid emails ≤ 20).

### Winner form
`submit_claim_info(p_full_name text, p_email text, p_phone text, p_address text, p_preference text default null, p_notes text default null) → json claim` — drop the old 4-argument version. Validation codes: `fullName` (≥2), `email`, `phone` (≥7 digits), `address` (≥10 chars). Contact jsonb keys: fullName, email, phone, address, preference, notes. Everything else as before.

### Admin action log (triggers; actor = auth.uid(), null = system)
Actions: `points_added` / `points_removed` (ledger insert with created_by and source 'manual'; details {amount, reason, activityId}), `submission_approved` / `submission_rejected` (status change; details {activityId, reason}), `role_changed` (details {from, to}), `event_created` / `event_updated` / `event_deleted` (details {title, kind, campus}), `prize_fulfilled` / `prize_revoked` (details {spot, reason}), `cycle_reset` (details {name}), `report_settings_changed` (details = changed keys). actor_name/target_name are display names at the time.
- `admin_action_log(p_limit int default 100, p_before bigint default null) → table(id, actor_name, action, target_name, details, created_at)` — **YACquest Chair**, newest first, keyset paging by id.

---

## 0005 — Event kinds are the three tiers
`events.kind` ∈ ('high_impact','active','digital') → activities `cross_campus_event` ("High-Impact Event", Tier 1), `home_event` ("Active Event", Tier 2), `digital_event` ("Digital Event", Tier 3, new). Campus is chosen independently ('duke','unc','ncsu','all'); `cross_campus` = (campus = 'all'). Points always come from the tier via app_config. `panel_mentorship` is no longer used for new events (kept for history).

---

## 0006 — Announcements
- Table `announcements` (admins read via RLS). `send_announcement(p_title, p_body, p_audience 'all'|'campus'|'user', p_campus, p_user_id, p_send_email) → json {id, recipients, emailed}` — admin/YACquest Chair; any admin or YACquest Chair may email 'all' (only YACquest Chairs until 0012); 20 per sender per day (`limit`); codes `title`, `body`, `audience`, `campus`, `user`.
- Creates one `notifications` row (kind 'announcement') per target; Home shows the latest 3. Email copy → `email_outbox` kind 'announcement', ≤ 90 BCC per row, only opted-in confirmed emails (a direct message always emails that person). Logged as `announcement_sent`.
- `list_announcements(p_limit default 20)` — admin/YACquest Chair, newest first, snake_case rows.

---

## 0007 — Characters
`profiles.avatar` ∈ ('yak','unicorn','dragon','knight','mage','ranger').

## 0008 — Feedback
- Table `feedback` (id, user_id, category 'idea'|'bug'|'event'|'other', message 3–1000, status 'new'|'reviewed', reviewed_by, reviewed_at, created_at); admins read via RLS. `prize_suggestions` gains status/reviewed_by/reviewed_at.
- `submit_feedback(p_category, p_message) → json {id}` (10/day, codes `category`, `message`, `limit`).
- `list_feedback(p_status default null, p_limit default 50)` admin → feedback + prize suggestions (kind 'feedback'|'prize'), newest first.
- `mark_feedback_reviewed(p_kind, p_id)` admin; logged as `feedback_reviewed`.
- `build_weekly_report()` adds "💬 Feedback (last 7 days)".

---

## 0009 — Quest extras (badges, wardrobe, shout-out — weekly here, monthly since 0012)
- `profiles` + `hat`, `accessory`, `background` (nullable). Table `cosmetics(id, slot, name, rule_type, rule_value, sort_order)` mirrors `src/lib/cosmetics.ts`.
- `my_badges() → table(id, earned, progress, goal)` (current cycle, order of `src/lib/badges.ts`). Badges never award points.
- `my_unlocks() → text[]`; `equip_look(p_hat, p_accessory, p_background) → json {hat, accessory, background}` ('' clears; errors `locked`, `look`).
- `leaderboard(p_limit int default 10, p_campus varchar default null)` and `my_rank(p_campus text default null)` now also return `hat, accessory, background`.
- ~~`weekly_shoutout()`~~ — replaced by `monthly_shoutout()` in 0012.
- Weekly email gains the shout-out (monthly since 0012) after the headline.

## 0010 — Name filter
- `name_is_clean(text)` (internal) mirrors `src/lib/nameFilter.ts`. Enforced in `handle_new_user` (codes `handle` / `displayName`), `update_profile`, and `handle_available` (false for unclean handles).
- `admin_rename_user(p_user_id, p_display_name)` — admin/YACquest Chair; renames, updates active claims, notifies the user, logs `user_renamed` {from, to}.

---

## 0011 — More YACquest Chairs (`max_chairs`; 6 for 2026–27)
- `app_config.max_chairs int default 5 (set to 6 for 2026–27)` (`MAX_CHAIRS` in src/config.ts).
- `set_role(p_user_id, p_role)` now accepts 'participant' | 'admin' | **'chair'** (caller must be a YACquest Chair). Making a YACquest Chair: target email must be confirmed (`not_verified`) and current YACquest Chairs < max_chairs (`chair_limit`: "There are already 6 YACquest Chairs." — wording since 0023). A YACquest Chair still can't demote another YACquest Chair (`forbidden`).
- `step_down_chair() → void`: caller (a YACquest Chair) becomes 'admin'; refused if they're the only YACquest Chair (`last_chair`: "You're the only YACquest Chair — make someone else a YACquest Chair first." — wording since 0023). Notifies the caller; logged as role_changed.
- `transfer_chair` unchanged. Bootstrap emails (chair_bootstrap) become YACquest Chairs on sign-up while YACquest Chairs < max_chairs.

---

## 0012 — Admins email everyone; Adventurer of the Month
- `send_announcement(...)`: same signature; **admins and YACquest Chairs** may send audience 'all' with `p_send_email = true`. Participants still get `forbidden` for any announcement.
- `monthly_shoutout() → json {userId, displayName, campus, avatar, hat, accessory, background, look, pointsThisMonth, month 'YYYY-MM', final boolean}` or null — any logged-in user. Replaces `weekly_shoutout()` (dropped, with `weekly_shoutout_data()`).
  - Counts **positive** ledger rows of the **active cycle**, **participants only** (current role), grouped by **America/New_York calendar month**.
  - Shows the winner of the most recent completed month (last month) → `final: true`. If nobody earned points last month in this cycle (e.g. the cycle started this month), falls back to the current month's leader so far → `final: false`. Older months are never shown. null if nobody earned points last month or this month.
  - Ties: whoever reached that month's total first (earliest time of their last positive row that month), then display name, then user id.
  - Internal helpers (not callable through the API): `monthly_standings()`, `monthly_shoutout_data()`, `month_label('YYYY-MM') → 'November'`.
- Badges: `my_badges()` now returns **15** badges (**16** since 0022, which adds `hot_streak`); new last one `monthly_star` ("Adventurer of the Month", goal 1) = number of completed months in this cycle the user won (same rule as above). The other 14 are unchanged. Rainbow still needs 6 badges.
- Weekly committee email stays weekly; its "⭐ Adventurer of the month" section shows `monthly_shoutout` ("<name> (<campus>) — N points in <Month>", or "Leading <Month> so far: …", or "No points earned this month yet."). When a weekly report is queued and the shout-out is `final`, the winner gets a notification "⭐ You’re Adventurer of the Month!" — at most once per calendar month.

---

## 0013 — Launch extras (anonymous feedback, sign-up email opt-in, attendance list)
- `feedback.anonymous boolean not null default false`.
- `submit_feedback(p_category, p_message, p_anonymous boolean default false) → json {id}` — same rules/codes as 0008. The old 2-argument version is dropped; 2-argument calls still work through the default. The sender (`user_id`) is always stored (10/day limit, "Voice of the Herd" badge).
- `list_feedback(p_status varchar default null, p_limit int default 50)` now also returns `anonymous boolean`. Anonymous rows: `display_name = 'Anonymous'`, `handle` and `campus` null. (`p_status` is varchar so re-running 0008 can't clash — the old `(text, int)` version is dropped.)
- `build_weekly_report()`: copy of 0012; in "💬 Feedback (last 7 days)" anonymous rows show **Anonymous** (no name, handle or campus).
- `handle_new_user()`: copy of 0011; reads `raw_user_meta_data.email_opt_in` (sign-up checkbox "Email me announcements from YAC") into `profiles.email_opt_in`. Missing → true. `email_opt_in` only controls whether **admin announcements** are also emailed (`send_announcement`); there is no participant weekly email.
- `admin_event_attendees(p_event_id uuid) → table(user_id, display_name, handle, campus, checked_in_at, points)` — admin or YACquest Chair (else `forbidden`); unknown event → `not_found`. One row per check-in ledger row (`source = 'checkin'`, `ref_id = event id`) as recorded, oldest first.
- Check-in QR links (front end only, no DB change): `<site>#/checkin?event=<eventId>&code=<password>[&title=<title>]` calls the existing `check_in()`.

## 0014 — Prize goal 350 (fewer events this year)
- YAC runs only ~6 more events and posts every other week, so `app_config.prize_goal` = **350** (column default too). Tier points (35/20/5), 4 spots and $75 are unchanged. After setting the goal it runs `refresh_prize_race(active_cycle_id())`, so anyone already at 350+ claims a spot in the order they crossed.
- `badges_for()`: copy of 0012; the `halfway` goal is now half the prize goal, rounded up (**175**), instead of a hard-coded 325. `legend` already used `prize_goal`.
- `cosmetics`: Sparkle Aura (`sparkles`) unlocks at **300** points (was 500). Same in `src/lib/cosmetics.ts`.
- `admin_overview()`: copy of 0001; `nearGoal` = within **75** of the goal (was 100).
- `report_settings.near_goal_points` default **75** (was 150); the existing row is moved from 150 to 75 (a different value chosen by a YACquest Chair is kept).
- Manual removals in `adjust_points` are capped at the goal, so now at −350.

## 0015 — Yak puns
- `yak_pun(p_seed int) → text` — internal (no API grant). One pun from a fixed list of 40: `list[|seed| mod 40]` (null seed = 0). The list is a copy of `src/lib/yakPuns.ts`, same order; `src/__tests__/yakPuns.test.ts` parses the migration and fails if they drift, so change both together.
- `yak_pun_of_the_week() → text` — internal. Seed = America/New_York ISO week as `YYYYWW` (`to_char(…, 'IYYYIW')`, e.g. 202645), same as `yakPunOfTheWeek()` in the app.
- `build_weekly_report()`: copy of 0013 plus a footer line **🐂 Yak of the week: …** (text and HTML).
- `on_prize_claim_alert()`: copy of 0004 plus the same line in both admin prize alerts (`prize_qualified`, `prize_info`). Dedupe keys unchanged. Participant announcement emails are not changed.
- App only (no DB): Home shows **🐂 Yak of the day** under the greeting (same pun for everyone each NY date, `yakPunOfTheDay()`), the login tagline shows it too, and treasure-map checkpoint pop-ups add a random pun.

## 0016 — Prize goal 300 (superseded by 0018; a no-op since the 0019 pass)
**Now does nothing.** Its statements were removed because 0018 undoes all of them and re-running them on a live database handed a prize spot to anyone at 300–349 (which 0018 then revoked). What it originally did:
- `app_config.prize_goal` = **300** (column default too); 0016 runs after 0003 (650) and 0014 (350), so running every migration in order ends at 300. 0015 does not touch the goal. Then `refresh_prize_race(active_cycle_id())` (inside a `do` block, so the SQL Editor shows no result box) gives anyone already at 300+ a spot in the order they crossed. Tier points (35/20/5), 4 spots and $75 unchanged.
- `halfway` badge: no function change — `badges_for()` from 0014 already uses half the goal rounded up, now **150**. `legend` = 300.
- `cosmetics`: Sparkle Aura (`sparkles`) unlocks at **275** points (was 300 = the goal). Same in `src/lib/cosmetics.ts`.
- `report_settings.near_goal_points` default **50** (was 75); the existing row is moved from 75 to 50 (a different value chosen by a YACquest Chair is kept). `admin_overview()` `nearGoal` stays within **75** of the goal.
- Manual removals in `adjust_points` are capped at the goal, so now at −300.

## 0017 — Consistency pass (no rule changes)
- `app_config` column defaults: `tier1_points` **35** (was 40) and `max_chairs` **6** (was 5). The existing row already had these values.
- `badges_for()`: copy of 0014; only the fallback goal used when `app_config` has no row changes from 350 to **300**.
- `handle_new_user()`: copy of 0013; only the chair-bootstrap fallback (if `max_chairs` were null) changes from 5 to **6**.
- `send_announcement()`: copy of 0012; only the email footer changes, to name the real setting: "To stop announcement emails, turn off “Email me announcements from YAC” in the app under Me → Settings."
- App only (no DB): `CYCLE.displayStart` (Nov 8, 2026, the first event) is the start date shown in Rules, Sign-up, Help and Admin → System. `CYCLE.start` and `cycles.starts_at` stay Oct 15, 2026.

## 0018 — Prize goal back to 350
- `app_config.prize_goal` = **350** (column default too); running every migration in order ends at **350** (0014 also sets 350; since the 0019 pass 0003 no longer sets 650 and 0016 is a no-op). Then `refresh_prize_race(active_cycle_id())` (inside a `do` block) gives anyone already at 350+ a spot in the order they crossed, **and revokes** any open claim (qualified / info submitted, not fulfilled) whose holder is below 350, with a "Your prize spot was released" notification. Tier points (35/20/5), 4 spots and $75 unchanged.
- `badges_for()`: copy of 0017; only the fallback goal used when `app_config` has no row changes from 300 to **350**. `halfway` = half the goal rounded up = **175**, `legend` = 350.
- `cosmetics`: Sparkle Aura (`sparkles`) back to **300** points (was 275). Same in `src/lib/cosmetics.ts`.
- `report_settings.near_goal_points` default **75** (was 50); the existing row is moved from 50 to 75 (a different value chosen by a YACquest Chair is kept). `admin_overview()` `nearGoal` stays within **75** of the goal.
- Manual removals in `adjust_points` are capped at the goal, so now at −350 again.
- App: `PRIZE.goal` = 350; treasure-map checkpoints Trailhead 50 · Camp 100 · Halfway 175 · Summit 250 · Treasure 350.

## 0019 — Consistency pass for the 350 goal (no rule changes)
- `set_role()` and `transfer_chair()`: copies of 0011; only the fallback YACquest Chair limit (used if `app_config.max_chairs` were null — it is NOT NULL, 6) changes from 5 to **6**. Same signatures and grants.
- Old migrations made re-run safe for the goal: `0003` no longer sets `prize_goal = 650`, and `0016` (goal 300) is now a no-op, so running every migration again on a live database never hands out or revokes spots at a stale goal.
- Final state after all migrations: `prize_goal` 350 (default 350), Halfway 175, Quest Legend 350, cosmetics Sunset 50 · Flower Crown 100 · Starry Night 200 · Gold Chain 250 · Sparkle Aura 300, `near_goal_points` 75 (default 75), `admin_overview()` `nearGoal` within 75 of the goal, manual removals down to −350, `max_chairs` 6.

## 0020 — Staff-only rewards (Hero of the Week, Council wardrobe + badges, Golden Yak)
Everything here is for **admins + YACquest Chairs only**; the server filters by role, not just the UI. Participants get `null` from `my_staff_rewards()`, `forbidden` from the rest, and the plain `look` / `avatar` errors if they try to wear any of it. Nothing participants already see changes: `my_badges()`, `my_unlocks()`, `leaderboard()`, `my_rank()`, `monthly_shoutout()` are untouched and only ever list participants, so a staff look can't show up there.

### New tables (RLS on, **no policies, no grants**: RPC-only, not even readable by staff directly)
- `staff_cosmetics` (id pk, slot hat|accessory|background, name, rule_type staff|reviews|announcements|hosted|grant|hero, rule_value int, sort_order). Mirrors `STAFF_COSMETICS` in `src/lib/staffRewards.ts` (kept out of the public `cosmetics` table on purpose).
- `hero_reigns` (id uuid pk, seq identity, user_id → profiles, note text ≤ 120, crowned_by, crowned_at, ended_at, ended_by). Unique partial index: at most one row with `ended_at is null` (the reigning hero). No auto-expiry.
- `staff_grants` (user_id, reward_id wizard_council_hat|royal_scepter|starlit_throne|council_mvp, granted_by, granted_at; pk user_id + reward_id).
- `profiles.normal_avatar` text: the last normal character, restored when a Golden Yak goes back to participant. `profiles.avatar` check now also accepts `golden_yak`.

### Rules (staff work counts **all-time**, not per cycle)
| Item | Slot | Unlock |
|---|---|---|
| Council Chamber | background | every admin/YACquest Chair |
| Gatekeeper’s Monocle | accessory | reviewed 25 submissions (`submissions.reviewer_id`, approved or rejected) |
| Herald’s Horn | accessory | sent 5 announcements (`announcements.created_by`) |
| Event Host Top Hat | hat | created 3 events (`events.created_by`) that each reached 5 check-ins (`attendee_count >= 5`) |
| Wizard Council Hat · Royal Scepter · Starlit Throne Room | hat · accessory · background | YACquest Chair grant only |
| Hero’s Crown · Hero’s Cape · Hall of Heroes | hat · accessory · background | only while reigning Hero of the Week; taken off automatically when the reign ends |

Council badges (`staff_badges_for(uuid)`, order = `STAFF_BADGES`): `gatekeeper` (25 reviews), `town_crier` (5 announcements), `event_host` (3 events with 5+ check-ins), `hero_week` (progress = times crowned, **not capped**, goal 1), `council_legend` (progress 0–4: the three above + crowned at least once).
**Golden Yak** (`avatar = 'golden_yak'`): staff with `council_legend` **or** a `council_mvp` grant (`legendary_for(uuid)`).

### RPCs
- `my_staff_rewards()` → json `{isHero, heroCount, unlocks: text[], badges: [{id, earned, progress, goal}], legendary, grants: text[]}`, or **null** for participants.
- `hero_board()` (admins + YACquest Chairs) → json `{current: reign|null, history: [reign…] newest first, team: [{userId, displayName, handle, role, campus, avatar, hat, accessory, background, isHero, heroCount, grants, legendary}]}`; reign = `{id, userId, displayName, campus, avatar, hat, accessory, background, note, crownedAt, crownedByName, endedAt}`.
- `crown_hero(p_user_id uuid, p_note text default '')` (YACquest Chairs): target must be admin/YACquest Chair (`not_staff`), note ≤ 120 (`note`). Ends the current reign (taking hero items off the previous hero unless it's the same person), starts a new one, notifies the hero (kind `hero_crowned`, "You’re Hero of the Week!"), logs `hero_crowned` `{note}`.
- `clear_hero()` (YACquest Chairs): ends the reign, takes hero items off, logs `hero_cleared`. `not_found` if nobody reigns.
- `grant_staff_reward(p_user_id uuid, p_reward text)` (YACquest Chairs): `reward` (unknown id), `not_staff`, `already`. Notifies (kind `staff_reward`) and logs `staff_reward_granted` `{reward, name}`. `council_mvp` = Council MVP (unlocks the Golden Yak).
- `equip_look(…)`: copy of 0009 + staff items (staff only and unlocked → else `locked`; participants get `look`, as for any unknown item).
- `update_profile(…)`: copy of 0010 + `golden_yak` only when `legendary_for(caller)` (else `avatar`); keeps `normal_avatar` up to date.
- Internal (no API access): `is_staff_user`, `staff_stats`, `staff_badges_for`, `staff_unlocks_for`, `legendary_for`, `strip_staff_look`, `hero_reign_json`.

### Back to participant
Trigger `profiles_staff_rewards_role` (before update of `role`): when an admin/YACquest Chair becomes a participant (only `set_role` can do that), staff items come off, a Golden Yak goes back to `normal_avatar` (or `yak`), and a current reign ends (logged `hero_cleared` with `{reason: 'role_changed'}`). Reigns, grants and work counts are kept, so everything returns if they become staff again.

**Re-run note:** 0007 re-creates the avatar check without `golden_yak`. If you ever re-run 0007 after 0020, run 0020 again right after (0007 fails while someone is a Golden Yak; switch them back first).

## 0021 — Council team board (staff only, view-only)
- `council_board()` (admins + YACquest Chairs; participants get `forbidden`) → json array, one row per admin/YACquest Chair: `{userId, displayName, handle, role, campus, avatar, hat, accessory, background, isHero, heroCount, badges: [{id, earned, progress, goal}] (0020 Council badges, same order), unlockCount (Council items they can wear now, hero perks included while reigning), legendary}`. Sorted: reigning hero first, then YACquest Chairs, then admins, then display name.
- Shown in Admin → **Council** (all staff). Crowning and granting stay in Admin → Heroes (YACquest Chairs). Nothing else changes.

## 0022 — Event RSVPs, monthly check-in streaks, Hot Streak badge, My Quest Card
Additive only: no point values, caps or prize rules change.

### RSVPs
- Table `event_rsvps (event_id → events on delete cascade, user_id → profiles on delete cascade, created_at; PK (event_id, user_id))`. RLS on: `select` own rows only (`user_id = auth.uid()`); no write policies (writes only through `set_rsvp`). No points.
- `set_rsvp(p_event_id uuid, p_going boolean)` (any signed-in user, participants + staff) → json `{eventId, going, goingCount}`. Idempotent. Errors: `not_found` (unknown event or not in the active cycle), `going` (null), `closed` ("RSVPs close when the event starts." — on **and** off are refused once `now() >= starts_at`).
- `event_rsvp_summary()` → json `[{eventId, goingCount, myRsvp}]` for every event of the active cycle (counts only — participant-safe). The app merges it into `listEvents()` as `goingCount` / `myRsvp`.
- `admin_event_rsvps(p_event_id uuid)` (admins + YACquest Chairs; participants get `forbidden`) → table `(user_id, display_name, handle, campus, email, rsvp_at, checked_in boolean)`, oldest RSVP first. `checked_in` = a ledger row with `source = 'checkin'` and `ref_id = event id`. `not_found` for an unknown event.
- `admin_event_rsvp_counts()` (admins + YACquest Chairs, `forbidden` otherwise) → table `(event_id, going, going_came)`. Admin → Events shows "going · came" (came = `attendee_count`) and, for past events, "RSVP'd but didn't come" = `going − going_came`.

### Monthly check-in streaks
- Internal `checkin_streak(p_user uuid)` → `(current_streak, best_streak, this_month)`: distinct America/New_York calendar months with a `ledger` row `source = 'checkin'`, `amount > 0`, active cycle. `current` = the run ending this month, or — when there's no check-in yet this month — the run ending last month (`this_month = false`, the app says "Check in this month to keep your streak!"); 0 if neither month has one. `best` = longest run this cycle.
- `my_streak()` → json `{current, best, checkedInThisMonth}`. The app adds it to the dashboard as `streak` (zeros if 0022 isn't installed yet).

### Hot Streak badge
- `badges_for()`: copy of 0018's + a 16th row `hot_streak` (goal 3, progress = `best_streak`). `my_badges()` therefore returns **16** badges. Staff Council badges (`staff_badges_for`) are unchanged.

### My Quest Card
- `my_recap()` (no arguments: always the caller) → json `{displayName, handle, campus, role, avatar, hat, accessory, background, points, earnedBadgeIds (badges.ts order), badgesEarned, badgeTotal, eventsAttended (distinct check-in events this cycle), currentStreak, bestStreak, monthWins (finished months won), cycleName, cycleEndsAt}` plus, for participants only, `{rankOverall, rankCampus, participants, campusParticipants}` (same formula as `dashboard_stats`), or for staff only `{councilBadges}` (earned Council badges). The card itself is drawn in the browser (`src/lib/questCard.ts`, lazy-loaded).

### Weekly committee email
- `build_weekly_report()`: copy of 0015 + one line before "This week": `📅 NEXT 7 DAYS (RSVPs): <title> (Tue Nov 10) · 12 going; …` (events of the active cycle starting in the next 7 days, soonest first; "No events scheduled." otherwise). Same line in the HTML.

### Grants
`badges_for`, `checkin_streak`, `build_weekly_report` are internal (revoked from everyone). `set_rsvp`, `event_rsvp_summary`, `admin_event_rsvps`, `admin_event_rsvp_counts`, `my_streak`, `my_recap`: revoked from `public, anon`, granted to `authenticated`.

## 0023 — "YACquest Chair" wording
The people with role `chair` run this app; they are not chairs of the YAC organization. 0023 only changes the human-readable text the server produces; the role value `chair`, every error **code** (the part before `': '`), rules and grants are unchanged.
- Re-created from their latest definitions with new wording only: `require_chair()` (0001; `forbidden: Only a YACquest Chair can do that.`), `set_role()` and `transfer_chair()` (0019), `step_down_chair()` (0011), `crown_hero()` and `grant_staff_reward()` (0020), `admin_event_attendees()` (0013), `admin_event_rsvps()` (0022).
- Notifications now say e.g. "You’re now a YACquest Chair", "You stepped down as YACquest Chair", "A YACquest Chair crowned you…".
- Grants restated as before: revoked from `public, anon`, granted to `authenticated`.

## 0024 — Small improvements (quick game-win award, RSVP reminders)
Additive only: no point values, caps or prize rules change.

### Quick game-win award (Admin → Events → Who came)
- `award_game_win(p_event_id uuid, p_user_id uuid, p_note text default null)` (admins + YACquest Chairs; participants get `forbidden`) → json `{points, eventId, userId}`. Awards the `game_win` activity at its tier value (Tier 2 = `tier2_points`) through the ledger exactly like `award_activity`: `source = 'manual'`, `created_by` = the admin, plus `ref_id` = the event id; reason `"Win a Game or Competition: <note>"` (default note `"Won a game at <event title>"`, trimmed, max 120 → `note`). Notifies the winner (`points_adjusted`, "+20 pts — Win a Game or Competition", body = the note). Logged by the 0004 ledger trigger as `points_added` like every manual award.
- Errors: `not_found` (unknown event / person), `not_checked_in` (no `checkin` ledger row for that event), `duplicate` (already awarded for that event — also enforced by the unique index `ledger_one_game_win` on `ledger (user_id, ref_id) where source = 'manual' and activity_id = 'game_win' and ref_id is not null`; older `award_activity` game wins have `ref_id` null and are unaffected).
- The app reads who already got one with a plain ledger select (admins can read the ledger): `source = 'manual'`, `activity_id = 'game_win'`, `ref_id = <event id>`.

### RSVP reminders (~1 hour before)
- Table `event_reminders_sent (event_id → events on delete cascade, user_id → profiles on delete cascade, sent_at; PK (event_id, user_id))`. RLS on, no policies, no grants: written only by `queue_event_reminders()`.
- `queue_event_reminders(p_now timestamptz default now())` → int (reminders queued). Service role / pg_cron only (`require_service_role`, execute revoked from everyone else). For every RSVP to an event with `p_now < starts_at <= p_now + 70 min`, not in `event_reminders_sent`, whose person has no `checkin` ledger row for it: inserts the `event_reminders_sent` row, then
  - notification `kind = 'event_reminder'`, title `"⏰ Starts in 1 hour: <title> at <location>"` (`"⏰ Starts in N min: …"` if the event starts in under 45 minutes, e.g. it was created at short notice), body `"<title> starts at 2:00 PM at <location>. Check in at the event to earn N points."` (Eastern time; N = the event's activity tier points);
  - if `profiles.email_opt_in` and the email is confirmed: `enqueue_email('event_reminder', [email], 'Reminder: <title> starts at 2:00 PM', …)` with dedupe key `reminder:<event_id>:<user_id>`. Short body: time, location, "Check in at the event to earn N points." No yak pun.
  Staff are included like anyone who RSVP'd. Deleted events (hard delete) take their RSVPs and reminder rows with them. Idempotent: calling it again (or every 10 minutes) never duplicates.
- **Trigger, no new setup:** `enqueue_weekly_report_if_due()` (which the `send-emails` Edge Function already calls at the start of every run, every 10 minutes via Supabase Cron) is re-created from 0012 with one extra first step: `perform queue_event_reminders()` inside its own `begin … exception` block (a reminder failure is logged as a warning and never blocks the weekly report or email sending). Reminders created in a run are claimed by `claim_email_batch` in the same run. Reminders go out 60–70 minutes before the start.
- `email_outbox.kind` check now also allows `'event_reminder'` (Admin → System → Email delivery log shows "Event reminder").

### Grants
`award_game_win`: revoked from `public, anon`, granted to `authenticated` (the function checks for admins). `queue_event_reminders`, `enqueue_weekly_report_if_due`: revoked from everyone, granted to `service_role` only.

### App-only changes (no SQL)
Home "📅 Today" chip + bell dot (an RSVP'd event today, Eastern time, not yet checked in — from `listEvents()`), full-screen check-in confirmation with a live clock, the "N more points to <next checkpoint>" line, "Start here" tips for brand-new players, campus-color avatar frames on Ranks / Adventurer of the Month, and **Duplicate** on Admin → Events (prefills the New event form one week later with a new password; nothing is saved until Save).

## 0025 — Admin tools (door mode data, bulk approve, stats, exports, templates, staff notes, undo)
Additive only: no point values, caps or prize rules change. Everything is staff-only (admins + YACquest Chairs) unless noted; participants get `forbidden`, anon can't call anything (execute revoked from `public, anon`, granted to `authenticated`).

### Bulk approve (Admin → Review)
- `review_submissions_bulk(p_ids uuid[])` → json `{approved, skipped, results: [{id, ok, code?, message?}]}`. Duplicate ids count once (first position kept); 0 ids → `empty`, more than 100 → `too_many`. Each id runs the existing `review_submission(id, 'approved')` inside its own sub-transaction, so its rules apply unchanged (`forbidden` own submission, `already_reviewed`, `not_found`) and one failure never rolls back the others. `message` is the friendly part of the error (no `code:` prefix). Caps are unchanged: they are enforced when proof is uploaded (pending proofs already count toward them), so approving can never push anyone past one. Each approval is logged by the 0004 submissions trigger (`submission_approved`) and notifies the person, exactly like a single approval. Rejections stay one at a time (they need a reason).

### Door mode + Who came CSV
- `admin_event_checkins(p_event_id uuid)` → table `(user_id, display_name, handle, email, campus, avatar, hat, accessory, background, checked_in_at, points)`, oldest first: the same rows as `admin_event_attendees` (0013) plus email + avatar/look. `not_found` for an unknown event. Door mode polls it (and `admin_event_rsvps`) every ~5 s.

### Stats (Admin → Stats)
- `admin_stats(p_now timestamptz default null)` → one json. **Participants only** (`role = 'participant'`); staff check-ins, RSVPs, points and sign-ups never count. Current cycle only. `p_now` (default `now()`) exists for tests.
  - `goal`, `cycle {name, startsAt, endsAt}`, `generatedAt`
  - `totals {participants, active30, points, checkins, approvals}` — `active30` = earned points (positive ledger row) in the 30 days before `p_now`
  - `signupsBefore` (joined before the cycle started), `signupsByWeek [{week, count}]` — Monday-start weeks in America/New_York from the cycle's first week to `p_now`'s week (zeros filled)
  - `events [{id, title, campus, kind, startsAt, going, came}]` — this cycle's events that have started, oldest first; `going` = participant RSVPs, `came` = participant check-ins
  - `campuses [{campus, members, active, points, perMember}]` (Duke, UNC, NC State; `perMember` rounded to 0.1 like `campus_cup`)
  - `milestones [{points, count}]` for 50, 100, ⌈goal/2⌉ (175), 250, goal (350): participants at or above
  - `distribution [{label, min, count}]` buckets 0 · 1–49 · 50–99 · 100–174 · 175–249 · 250–349 · 350+
  - `sources {event, digital, referral, staff, removed}` — positive points by ledger source (`checkin`, `submission`, `referral`, `manual`) and points removed by negative rows
  - `badges [{id, count}]` — participants who earned each badge (`badges_for`), most first
- `admin_participants_export()` → json array, **YACquest Chairs only** (admins: `forbidden`): `{displayName, handle, email, campus, points, badges[], eventsAttended, joinedAt, emailOptIn}` for every participant, by name. The app builds the CSV in the browser.

### Announcement templates (Admin → Announce → Templates ▾)
- Table `announcement_templates (id, title 1–80, body 1–1000, created_by → profiles on delete set null, created_at)`. RLS on, no policies, no grants.
- `list_announcement_templates()` → `(id, title, body, created_by, author_name, created_at, can_delete)` newest first (max 200). `save_announcement_template(p_title, p_body)` → json (trimmed; `title` / `body` errors; 30 per person → `too_many`). `delete_announcement_template(p_id)` — your own; YACquest Chairs any (`forbidden`, `not_found`). Placeholders like `{event}` are stored as typed and filled in by the app. Built-in templates live in `src/lib/announceTemplates.ts`, not the database.

### Staff notes on players (Admin → Players)
- Table `player_notes (id, user_id → profiles on delete cascade, author_id → profiles on delete set null, body 1–500, created_at)`. RLS on, **no policies, no table grants**: participants can never read notes, not even about themselves.
- `list_player_notes(p_user_id)` → `(id, body, author_id, author_name, created_at, can_delete)` newest first. `add_player_note(p_user_id, p_body)` → json (trimmed; `body` for empty / over 500; `not_found`). `delete_player_note(p_id)` — your own; YACquest Chairs any. Both write the admin action log (`player_note_added` / `player_note_deleted`, details `noteId` (+ `length` / `authorName`) — never the note text).

### Undo a points change
- `undo_points_change(p_ledger_id bigint)` → json `{ledgerId, undoOf, amount, userId}`. Appends a correcting ledger row: `amount = −original`, `source = 'manual'`, `ref_id = 'undo:<original id>'`, reason `"Undo: <original reason>"`, `created_by` = the staff member; the original row is never edited. Only `source = 'manual'` rows (Adjust points, Award activity, Game win) — else `not_manual`; never an undo row (`not_manual`); only rows in the active cycle (`old_cycle`); once per original (`already_undone`, also enforced by the unique index `ledger_one_undo on ledger (ref_id) where source = 'manual' and ref_id like 'undo:%'`). The usual ledger trigger updates points and the prize race (a winner who drops below the goal loses the spot as with any removal). Undoing a removal gives those exact points back, even above the +`tier1_points` limit for new manual additions (it reverses, it doesn't award). The person is notified (`points_adjusted`, e.g. "-20 pts from Iesha", body "Undo: …").
- `audit_ledger()` (0004) re-created: same `points_added` / `points_removed` rows, with two extra detail keys: `ledgerId` (so Admin → Log can offer Undo; rows logged before 0025 don't have it) and `undoOf` on undo rows.

### App-only (no SQL)
Event-day **Door mode** (`#/admin/door/<eventId>`, full screen, lazy-loaded: QR + password, live counter, going/here bar, recent arrivals, Wake Lock + full-screen buttons), the Stats page charts (hand-rolled SVG, lazy-loaded), and client-side CSV files (`src/lib/csv.ts`: quotes commas/quotes/line breaks; text starting with `= + - @`, tab or CR gets a leading `'` so spreadsheets don't run it as a formula).

## 0026 — Participant extras (event follow-ups, welcome tour, photo wall, my friends)
Additive, safe to re-run, **no points-rule changes**.

### Automatic follow-up after events
- `events.survey_url` (optional; `http(s)://host.tld…`, no spaces, ≤ 500 chars; check constraint + `clean_survey_url()` raising `surveyUrl: …`). `create_event` / `update_event` (re-created from 0001, otherwise unchanged) read `"surveyUrl"` from the event JSON (`""` clears it); `event_json()` returns `surveyUrl`. The app reads it for staff with `select id, survey_url from events`.
- Table `event_followups_sent (event_id pk, sent_at, sent_by null = automatic, attended, missed, emailed)` — the once-per-event marker. RLS on, no policies, no grants.
- `queue_event_followups(p_now default now())` → int. Service role / pg_cron only. Every event whose check-in window (`ends_at + check_in_grace_minutes`) closed **within the last 3 days** and has no marker: (a) everyone who checked in → notification kind `event_followup` "Thanks for coming to <title>! 🐂" with the survey link (if any) and that it counts as the **Complete a Feedback Survey** digital quest (screenshot → Tier 3 points); (b) everyone who RSVP'd but didn't check in → "Sorry we missed you at <title>" + the next upcoming event (their campus or all campuses first, else any; "Sat, Nov 21 at 6:00 PM" Eastern). Email (`email_outbox.kind = 'event_followup'`, dedupe `followup:<event>:<user>`) only for people with `email_opt_in` and a confirmed email. Logged `event_followup_sent` (actor System).
- Runs with no new setup: `enqueue_weekly_report_if_due()` is re-created (exact copy of 0024) with one more guarded step `0b` calling `queue_event_followups()`; a failure only raises a warning.
- `send_event_followup_now(p_event_id)` → `{eventId, sentAt, attended, missed, emailed, automatic:false}`. Staff. Errors: `not_found`, `already_sent`, `not_ended` (check-in still open). Logged with the staff member. This is how events older than 3 days (e.g. ones that closed before 0026) get a follow-up.
- `admin_event_followups()` → `(event_id, sent_at, sent_by_name, automatic, attended, missed, emailed)`. Staff.

### Welcome tour
- `profiles.tour_done_at` (null = show the tour once) + `mark_tour_done()` → timestamptz (sets it the first time only). Existing accounts start null, so everyone sees the tour once. The app also remembers it per device (fallback on a server without 0026).

### Event photo wall (privacy enforced in the database)
- `submissions.share_on_wall` (default false; owner sets it with `set_submission_wall_share(p_id, p_share)` — own `event_photos` submissions only: `not_found`, `not_photo`), `submissions.wall_hidden_at / wall_hidden_by` (staff: `set_photo_wall_hidden(p_id, p_hidden default true)`, logged `photo_hidden` / `photo_unhidden`), `profiles.photo_wall_opt_out` (`set_photo_wall_opt_out(p_opt_out)` hides ALL of a person's photos).
- **On the wall** = approved AND `share_on_wall` AND not hidden AND owner not opted out (`photo_on_wall(image_path)`).
- `event_photos(p_event_id)` → `(id, image_path, display_name, campus, created_at, mine)`; `event_photo_counts()` → `(event_id, photos)`. Signed-in users only.
- Storage: the `proofs` bucket stays **private**. New SELECT policy `proofs_read_wall` on `storage.objects`: a signed-in user may read an object only while `photo_on_wall(name)` is true. The app signs those paths with the user's own session (`storage.from('proofs').createSignedUrls(paths, 3600)`, which requires SELECT access), so no service role or Edge Function is involved. Un-sharing, opting out or a staff hide stops new URLs immediately; URLs already handed out expire within 1 hour. The `submissions` table RLS is unchanged (own rows or staff), so nobody can list other people's unapproved photos.

### My friends
- `my_friends()` → `(display_name, campus, avatar, hat, accessory, background, joined_at, came, bonus)` for profiles with `referred_by = auth.uid()` only. `came` = any event check-in; `bonus` = you got the `bring_new_alum` row for them this cycle. No ids, emails, handles or codes.

### Grants
Participant/staff RPCs: `revoke … from public, anon; grant … to authenticated`. `queue_event_followups` + `enqueue_weekly_report_if_due`: service_role only. Internal helpers (`clean_survey_url`, `followup_when`, `send_followup_for_event`) are not callable through the API.

### App-only (no SQL)
Welcome tour (lazy `src/components/WelcomeTour.tsx`), photo wall modal (lazy `src/components/PhotoWall.tsx`), `#/signup?code=YAC-XXXX` prefills the friend code, links in notification bodies are clickable, participant Home restyled like the admin dashboard.

## 0027 — Privacy + reliability (report a problem, delete my account, storage purge)
Safe to re-run, **no points-rule changes**. Requires re-deploying the `send-emails` Edge Function (file purge).

### Report a problem
- `feedback.context jsonb` (null except bug reports). `submit_bug_report(p_message, p_context default null)` → `{id}`: signed-in users; message 3–1000 (`message`), shares the 10-a-day feedback limit (`limit`); saved as category `bug`, `anonymous = false`.
- `clean_bug_context(p)` keeps only `route` (≤200), `trying` (≤500), `version` (≤80), `browser` (≤120), `screen` (≤40), `online` (boolean), `theme` (`light|dark|system`), `time` (≤40), `errors` (array, first 5 non-empty, ≤300 each); every string goes through `scrub_text()` (emails → `[email]`, JWT-looking strings → `[token]`, `token=/code=/password=/key=…` values → `[hidden]`). Unknown keys are dropped. The app scrubs the same way first (`src/lib/bugContext.ts`).
- `feedback_details(p_ids uuid[])` → `(id, context)` for rows that have context. Staff (`require_admin`). `list_feedback` is unchanged (the app calls both). `feedback` RLS is unchanged: staff read, nobody else.
- `build_weekly_report()`: exact copy of 0022 + one line under Feedback: "Bug reports this week: N (M with technical details in Admin → Feedback)".

### Delete my account — `delete_my_account(p_confirm text)` → `{deleted: true, files}`
Signed-in users only. Checks, in order: `confirm` (the typed text, trimmed, leading `@` removed, case-insensitive, must equal the username), `last_chair` (the only YACquest Chair), `prize_pending` (a claim in `qualified` or `info_submitted`: email the chairs first so delivery isn't broken). Then:
1. `storage.objects` in bucket `proofs` owned by them or under `<uid>/` → `storage_purge_queue` (uploads are named `<uid>/<file>`).
2. Their prize claims (delivered or revoked) stay as rows with `user_id = null`, `display_name = 'Deleted account'`, `contact = null`, `reference = null`; the `prize_qualified` / `prize_info` emails for those claims are deleted from `email_outbox`.
3. Their address is removed from `email_outbox.to_emails`; rows left with no recipients are deleted.
4. `admin_actions` rows about them: `target_user_id = null`, `target_name = 'Deleted account'`, details keys `from/to/message/note/body` removed; rows by them: `actor_id = null`, `actor_name = 'Deleted account'`. (The append-only trigger allows this one update while `yacquest.anonymize_log = 'on'` is set inside the function.)
5. `delete from auth.users where id = auth.uid()` → cascades to `profiles` and everything with `on delete cascade`: ledger, submissions, prize suggestions, feedback (incl. bug reports), notifications, RSVPs, reminders sent, hero reigns, staff grants, player notes about them. `on delete set null`: things they did for others (ledger `created_by`, reviews, events, announcements, notes they wrote, referrals).
6. Logs `account_deleted` (actor System, no target, `{}`) — "An account was deleted".

**Removed vs kept:** removed = login, email, username, display name, campus, character, points history, check-ins, RSVPs, streak, uploads, notifications, feedback, prize ideas, badges/unlocks, staff notes about them, their address in the email log. Kept anonymously = a delivered prize spot ("Deleted account"), anonymized action-log rows, points staff gave other people. Their points leave the leaderboard and Campus Cup (totals are recomputed from the ledger). Copies of emails already delivered (e.g. a weekly report naming them) can't be recalled.

### FK changes so deletion always works
- `ledger_append_only()` lets exactly one UPDATE through: `created_by` → null with every other column unchanged (the `on delete set null` when a staff member deletes their account). Everything else still raises `forbidden`.
- `prize_claims.user_id` is nullable, FK `on delete set null` (was cascade), so spots taken stay right.

### Storage purge (files of deleted accounts)
- `storage_purge_queue (id, bucket_id, name, queued_at, unique(bucket_id, name))`. RLS on, no policies, no grants.
- `claim_storage_purge(p_limit default 100)` → `(id, bucket_id, name)` and `finish_storage_purge(p_ids bigint[])` → int. **Service role only.**
- The `send-emails` Edge Function calls them on every run (before sending emails) and removes the files with `storage.from(bucket).remove(names)`. Supabase blocks deleting storage files with plain SQL (and that would leave the file data behind), so the database only queues them. Until removed, the files stay private (only staff could read them by path; nothing in the app links to them).

### Grants
`submit_bug_report`, `feedback_details`, `delete_my_account`: `revoke … from public, anon; grant … to authenticated`. Purge RPCs: service_role only. `scrub_text`, `clean_bug_context`, `build_weekly_report`: not callable through the API.

### App-only (no SQL)
- Public `#/privacy` (Login, Sign-up, Help, Me link to it) and `#/goodbye` (after deleting an account).
- Offline banner (`src/lib/online.ts`): `navigator.onLine` events + the API's central error mapper (`toApiError` in `live.ts`: network failures → code `network`, one friendly message, banner on; any successful call → banner off). Back online → every `useAsync` reloads.
- App version: `vite.config.ts` defines `__APP_VERSION__` = `{version (package.json), sha (GITHUB_SHA[0:7] or 'dev'), builtAt}` and writes `dist/version.json`; Help shows "App version X (built DATE)"; the app re-fetches `./version.json` (no cache) on focus at most every 30 min and shows "New version available — Refresh" when a newer build is live (never for `dev` builds).
- Error buffer (`src/lib/errorBuffer.ts`): `window.onerror` + `unhandledrejection` + failed screen loads, last 5 messages in memory only, scrubbed; attached to problem reports. Global crash screen (`ErrorBoundary`) with Reload and Report a problem.
- Accessibility pass: Modal focus trap + Escape + focus return + `aria-labelledby`; toasts in a `role=status` live region (errors `role=alert`); `role=main` on pages outside the app chrome; contrast tokens (`--green`, `--red`, `--link`, chip text colors, new `--red-text` / `--green-text` / `--me-row`); 44px tap targets; accessible names include the visible text.

## 0028 — Pace tracker, YACquest Wrapped + end-of-year wrap-up, seasonal wardrobe
Safe to re-run, **no points-rule changes**, no Edge Function re-deploy.

### Pace (staff)
- `admin_pace(p_now default null)` → `{generatedAt, goal, prizeCount, cycle{name,startsAt,endsAt}, weeks[] (Mondays, America/New_York, cycle start → now), weeklyTotals[] (all participants' points per week), players[{id,name,campus,points,firstAt}] (participants with ledger rows up to p_now), top[{id,name,campus,points,cumulative[]}] (top 10, cumulative per week)}`. `require_admin`. Participants only. The projection is client-side: `src/lib/pace.ts` (`projectPace`, `paceChart`; settings `PACE` in config).

### Wrapped
- `wrapped_opens_at(ends_at)` = (NY day of `ends_at` − 7 days) at 00:00 NY → Apr 24, 2027 00:00 EDT (= `WRAPPED.opensAt`).
- `my_wrapped()` → `{cycleName, cycleEndsAt, opensAt, preview, displayName, handle, campus, role, avatar, hat, accessory, background, points, eventsAttended, favoriteCampus, favoriteKind, bestMonth{month,points}|null, bestStreak, friendsBrought, monthWins, mix{event,digital,photos,quests,referral,staff}, earnedBadgeIds[], badgeTotal, badgesEarned}` plus, for **participants**: `rarestBadge{id,holders,pct}|null, rankOverall, rankCampus, participants, campusParticipants, topPctOverall, topPctCampus` (ranks and rarity among `role = 'participant'` only; top % = ceil(100 × rank / players), min 1), or for **staff**: `staff{reviews, eventsHosted, checkinsAtHosted, announcements, heroCrowns (this cycle), councilBadges, councilBadgeIds}` and no rank/rarity. Errors: `not_open` before `wrapped_opens_at` unless YACquest Chair (`preview = true`).
- `wrapped_badge_rarity (cycle_id pk, computed_at, participants, counts jsonb)`: cache refreshed when older than 1 h by `badge_rarity()` (internal).
- `wrapped_sends (cycle_id pk, sent_at, notified, emailed)` + `queue_wrapped_notifications(p_now default now())` → int (**service role only**): if `p_now` is in `[opens_at, ends_at + 14 days)` and no marker yet → marker row, notification kind `wrapped` "Your YACquest Wrapped is here! 🎁" to **every profile** (participants + staff) with a teaser (points · events · badges), email kind `wrapped` (dedupe `wrapped:<cycle>:<user>`) to opted-in confirmed addresses linking to `app_config.app_url || '#/wrapped'`, logs `wrapped_sent` (System). `enqueue_weekly_report_if_due()` = exact copy of 0026 + guarded step 0c calling it. `email_outbox.kind` allows `wrapped`. New column `app_config.app_url` (default `https://ncssmyac.github.io/YACquest/`).

### End-of-year checklist
- `eoy_checklist (cycle_id, item ∈ ledger_backup|confirm_winners|deliver_gift_cards|thank_you|reset, done, done_by, done_at, pk(cycle_id,item))`, RLS on, no grants.
- `eoy_checklist()` → `{cycleName, opensAt, endsAt, windowEndsAt, inWindow, cycleEnded, fulfillBy, wrapped{sentAt,notified,emailed}|null, items[{id,done,doneAt,doneBy}]}` (staff).
- `set_eoy_item(p_item, p_done)` (staff): `auto` for `wrapped_sent`, `unknown`, `forbidden` (reset, non-chair), `too_early` (reset before `ends_at`). Logs `eoy_item_checked` / `eoy_item_unchecked`.

### Seasonal wardrobe
- `cosmetics.rule_type` adds `seasonal` (`rule_value` = holiday id); 7 items: `cempasuchil_crown` (hat), `papel_picado` (bg) — `dia_de_muertos`; `diya` (accessory), `rangoli_diyas` (bg) — `diwali`; `harvest_scarf` (accessory), `autumn_harvest` (bg) — `thanksgiving`; `land_of_longleaf` (bg) — `indigenous_peoples_day`.
- `seasonal_holidays (id, name, emoji, sort_order)`, `seasonal_windows (holiday, year, starts_on, ends_on)` (readable by anyone; inclusive NY dates; seeded 2026 + 2027; re-running 0028 resets those rows). `second_monday_of_october(year)`.
- `seasonal_unlocks (user_id, item_id, unlocked_at)` — no FK to `cosmetics` (re-running 0009 deletes unknown catalogue rows), not reset with the cycle, deleted with the account.
- `seasonal_active(p_now)` (internal) and `claim_seasonal_for(user, p_now)` (internal: inserts open items, one `seasonal` notification per holiday the first time) → `claim_seasonal_items()` → `{claimed[], active[{holiday,endsOn}]}` for any signed-in user.
- `unlocks_for()` (copy of 0009 + `seasonal` = owned) and `my_unlocks()` re-created; `equip_look()` = copy of 0020 that first claims today's open items. Owned seasonal items equip any time; unowned → `locked`.

### Grants
`admin_pace`, `my_wrapped`, `eoy_checklist`, `set_eoy_item`, `claim_seasonal_items`, `my_unlocks`, `equip_look`: `revoke … from public, anon; grant … to authenticated`. `queue_wrapped_notifications`, `enqueue_weekly_report_if_due`: service_role only. `wrapped_for`, `badge_rarity`, `claim_seasonal_for`, `seasonal_active`, `unlocks_for`: internal.

### App-only
`#/wrapped` (lazy `src/screens/Wrapped.tsx` + `wrapped.css`; share image `src/lib/wrappedCard.ts`, built from `src/lib/questCard.ts` pieces), Home Wrapped banner, `src/lib/wrapped.ts` (availability, YAC personality, slides), `src/lib/seasonal.ts` (dates, states), `src/components/cosmetics/seasonalArt.ts`, Wardrobe Seasonal tab + About this item, Admin `PaceViews.tsx` / `EndOfYear.tsx`, `?template=builtin:year_end` on Announce. Mock flag `WRAPPED.mockAlwaysOpen` opens Wrapped any time in the browser demo.

## 0029 — Upcoming events survive a reset

- **Bug fixed:** the app lists participants' events with `events.cycle_id = active cycle`, and `reset_cycle()` starts a new cycle, so events created before a reset (even ones that hadn't happened yet) disappeared from the Quests tab.
- `move_open_events_to_active_cycle()` → int (**internal**, no grants): `update events set cycle_id = active_cycle_id() where cycle_id is distinct from active_cycle_id() and ends_at + make_interval(mins => check_in_grace_minutes) > now()`; returns the number moved. Idempotent.
- `reset_cycle(p_confirm, p_name, p_ends_at)` = exact copy of 0001 + calls it right after the new cycle is inserted. Upcoming/live events move; finished events stay with the archived cycle.
- One-time repair: the migration runs the helper once (re-attaches events orphaned by an earlier reset; harmless if the same `update` was already run by hand).
- `event_rsvps` has no cycle column (keyed by event), so RSVPs follow the event. `check_in()` never compared the event's cycle (ledger rows go to the active cycle); `set_rsvp`, `event_rsvp_summary`, RSVP reminders, `admin_stats` and Wrapped's "events hosted" compare `events.cycle_id` with the active cycle, so a moved event behaves like a new one.
- `admin_list_events()` (unchanged) returns **every** cycle. The app marks archived-cycle rows `olderCycle: true` (live: `cycle_id` ≠ active cycle) and Admin → Events hides them behind an **Older cycles** toggle. Mock mirrors this (`eventCycles` / `cycleId` in the demo DB).

## 0030 — In-app event feedback survey (+5 for attendees)

Additive (no downtime): one table, one activity row, two widened CHECKs (added `not valid`, then validated), new functions, four re-created functions.
- **Activity** `event_survey` — "Event feedback survey", Tier 3 (`tier_points(3)` = 5), method `event_survey` (`activities.method` check widened). Once per person per event. **Not** part of the weekly digital cap (that cap only counts tier-3 *submissions*). The screenshot quest `survey` ("Complete a Feedback Survey") is unchanged and still covers external surveys.
- **Ledger:** `source` gets `'survey'`; `ledger_one_survey` unique index on `(user_id, ref_id) where source = 'survey'`, `ref_id` = event id, `activity_id = 'event_survey'`, reason `Event feedback survey: <title>`.
- **Table `event_surveys`** (id, event_id, user_id, rating 1–5, favorite 1–300, least_favorite ≤300, comments ≤1000, anonymous, created_at; `unique (event_id, user_id)`; cascades with the event / profile). RLS: a signed-in user SELECTs **own rows only**; no direct writes; staff read through the RPC below.
- **Window:** from your check-in until `ends_at + 14 days` (`survey_window_open(ends_at, now)`, internal).
- `submit_event_survey(p_event_id, p_rating, p_favorite, p_least_favorite default '', p_comments default '', p_anonymous default false)` → `{eventId, points, surveyId}` (signed in). Trims + strips control characters (`survey_text`, internal), then saves the answer **and** the ledger row in one transaction (advisory lock + unique index). Errors: `not_found`, `not_attended`, `closed`, `rating`, `favorite`, `least_favorite`, `comments`, `duplicate`.
- `my_survey_status(p_event_id)` → `{eventId, title, startsAt, endsAt, checkedIn, done, closesAt, open, points}` (signed in).
- `admin_event_survey(p_event_id)` → `{eventId, title, startsAt, attendees, responses, average, distribution [1★..5★], rows [{name, campus, anonymous, rating, favorite, leastFavorite, comments, createdAt}]}` (admins + chairs). **Anonymous rows have `name`/`campus` null and no id.** `attendees` = greatest(`attendee_count`, distinct check-ins).
- `admin_event_survey_counts()` → table `(event_id, responses, average)` (admins + chairs) for the Admin → Events "📊 Survey (N)" button.
- **Re-created (exact copies + marked additions):** `send_followup_for_event` (0026): the "Thanks for coming" note now reads `How was it? Rate it in the app for +5 points (takes a minute): #/survey/<id>` (+ `Or fill out the YAC survey here: <survey_url> …` when the event has one); the email links `<app_config.app_url>#/survey/<id>` (text + "⭐ Rate this event" button). `queue_event_followups` / `send_event_followup_now` unchanged. `admin_stats` (0025): `sources.survey` + `ratings [{id, title, startsAt, came, responses, average}]` (started events of this cycle with answers). `build_weekly_report` (0027): one line `📝 EVENT SURVEYS THIS WEEK: N new responses · average X★` (no names).
- **Grants:** the two participant + two staff RPCs and `admin_stats` → authenticated (revoked from public/anon); `survey_window_open`, `survey_text`, `send_followup_for_event`, `build_weekly_report` → nobody.
- **App:** `#/survey/<eventId>` (lazy), "📝 Rate this event (+5)" / "✓ Survey done" on past event cards (`listEvents` adds `surveyDone`; live reads own `event_surveys` rows), a line on the check-in pass, a button in the follow-up notification (`src/lib/linkify.ts` turns `#/survey/<id>` into a router link), Admin → Events "📊 Survey (N)" results modal (lazy, CSV via `src/lib/csv.ts`, anonymous rows without names), Stats "Event ratings" card. Rules in `src/lib/eventSurvey.ts`; mock mirrors everything (`surveys` in the demo DB, v13; four seeded Kickoff Mixer answers).

## 0031 — Seasonal: Diwali + Thanksgiving all November, Native American Heritage Month

Additive (no downtime): one new column with a default, new/upserted rows, one function re-created.
- **Windows** (`seasonal_windows`, upserted; inclusive NY dates): `diwali` 2026 Nov 1–30 (Diwali = Sun Nov 8, 2026, confirmed), 2027 **Oct 22 – Nov 30** (Diwali = Oct 29, 2027 — verify before Oct 2027); `thanksgiving` 2026 + 2027 Nov 1–30; new `heritage_month` 2026 + 2027 Nov 1–30. Día de los Muertos and Indigenous Peoples' Day unchanged. Same dates as `SEASONAL` in `src/config.ts` (a unit test checks 0028 + 0031 against it, last upsert wins).
- **Holiday** `seasonal_holidays` row `heritage_month` "Native American Heritage Month" 🌽 (sort 5). New column `seasonal_holidays.item_noun text not null default 'item'` ('background' for Heritage Month).
- **Item** `three_sisters` "Three Sisters Garden" — background, `rule_type 'seasonal'`, `rule_value 'heritage_month'`, sort 108 (8 seasonal items, 25 cosmetics in all). Never a costume.
- `claim_seasonal_for` re-created (copy of 0028; the notification uses `item_noun`: "🌽 New limited-time background for Native American Heritage Month — see what it honors"; others still say "item"). Still internal (revoked from everyone).
- Re-running 0028 alone puts the old windows and text back; re-run 0031 after it.
- **App:** `SEASONAL` gains `heritage_month` (About text + two links: NC Commission of Indian Affairs, native-land.ca), optional `links[]` and `noun`; `src/lib/seasonal.ts` `seasonalNoticeTitle()` + `seasonalOrder()` (Wardrobe: open now → owned → returns, each by window start then name); art `threeSisters()` in `seasonalArt.ts`. Mock mirrors (notification text, claims).


## 0032 — Personalized one-per-person emails, unsubscribe, tracking, bounce checks, safe sending

Additive (no downtime): 5 new tables, new columns with defaults, a trigger on `email_outbox`, new functions, re-created `send_announcement`, `email_layout`, `claim_email_batch`, `email_log`, `retry_email`. **Redeploy `send-emails` right after running it** and deploy the new public function `email-track`. Until `send-emails` is redeployed nothing is lost: the old (BCC) sender finds nothing to send (`claim_email_batch` only returns outbox rows without per-recipient rows) and emails wait in the queue.

### Model
- `email_outbox` is unchanged (same `enqueue_email()`, same dedupe keys: `weekly:<IYYY-IW>`, `announcement:<id>` (one row now, all addresses), `reminder:<event>:<user>`, `followup:<event>:<user>`, `wrapped:<cycle>:<user>`, `prize_*:<claim>…`, `test:<uuid>`). An `after insert` trigger (`email_expand_outbox`) splits each row into **`email_messages`** — one row per address (`unique (outbox_id, email)`), rendered for that person. The outbox row becomes `sent`/`failed` once none of its messages can still go out (`email_outbox_rollup`). Rows that were waiting when 0032 ran are split once by the migration.
- **`email_messages`** (id, outbox_id, kind, campaign_id, campaign_label, user_id, email, subject, body_text, body_html, priority, send_before, status `queued|sending|sent|failed|bounced|skipped_expired|skipped_opted_out|skipped_bouncing`, attempts, claimed_at, sent_at, error, created_at). Bodies are cleared when a message is sent or skipped (privacy + space). `campaign_id`: `announcement:<id>`, `event_reminder:<event>`, `event_followup:<event>`, `wrapped:<cycle>`, `weekly_report:<NY date>`, `prize:<claim>`, `test`.
- **`email_events`** (message_id nullable, user_id, type `open|click|bounce|unsubscribe|complaint`, url, detail, user_agent ≤120, created_at). **`email_unsub_tokens`** (user_id → random 32-hex token; never the user id). **`email_runs`** (one row per sender run: sent, failed, released, bounces, imap_status `ok|off|error|skipped`, imap_error; 30 days kept). **`email_secrets`** (one row: `track_secret`, 64 hex, generated by the migration; never readable through the API). All RLS on, no policies, no grants.
- New columns: `app_config.email_daily_budget` (450 — free Gmail; use **1900** on Google Workspace), `email_reserve` (50), `email_announcement_days` (3); `profiles.email_bounced`, `email_bounced_at`, `email_bounce_cleared_at`; `announcements.email_send_before`.

### Rendering (per recipient, at enqueue time; TS twin in `src/lib/emailRender.ts` for the demo)
- Participant kinds (`announcement`, `event_reminder`, `event_followup`, `wrapped`): greeting `Hi <first word of display_name>,` (`Hi there,`), fill-ins in subject/text/HTML (`email_fill_values`, `email_fill`; HTML values escaped with `html_escape`), the old "You get this because…" lines removed, footer *"You're getting this because you have YACquest emails on. Unsubscribe in one click · Manage in the app (Me → Settings)"* + identity line *"YACquest · NCSSM Young Alumni Council"*. The thank-you follow-up and Wrapped sign off with `{campus_pun}`. Opted-out people → `skipped_opted_out`; bouncing addresses → `skipped_bouncing`.
- Staff kinds: one row per address, no greeting, footer *"Manage these in Admin → System"* + identity line.
- `email_layout()` now leaves markers `<!--yac:greeting-->`, `<!--yac:signoff-->`, `<!--yac:footer-->…<!--/yac:footer-->` (same look).
- **Fill-ins** (`email_fill_tokens()`; same list as `FILL_INS` in `src/lib/emailFill.ts`): `{first_name}` (fallback "friend"), `{name}`, `{campus}` (Duke / UNC / NC State), `{campus_pun}`, `{points}`, `{points_to_goal}` (goal from `app_config.prize_goal`), `{next_stop}` (`email_next_stop`: "Camp (100 pts)", same checkpoints as `src/lib/checkpoints.ts`), `{next_event}` (`email_next_event`: their campus or `all`, "Title (Sat, Nov 21)" New York date, else "the next YAC event"), `{friend_code}`. `email_unknown_tokens(text)` → anything else in `{letters_underscores}`.
- **Campus puns:** `campus_puns(campus)` (4 per campus, same list/order as `src/lib/campusPuns.ts`; vitest compares them), `campus_pun(campus, seed)` = list[|seed| mod 4], seed = `email_seed(key)` = sum of character codes of the campaign id (one line per campus per send, rotating between sends).

### Announcements (`send_announcement`, copy of 0017 + 0032 changes)
- Refuses unknown `{tokens}` (`fill_in: Fill in or remove: {event}. …`). In-app notifications are filled per person too. Email subject `YACquest: <title>` (no emoji); one outbox row `announcement:<id>`; URLs in the body become links; an "Open YACquest" button. **Opt-out is respected for direct messages too.** `email_send_before` = start of the soonest upcoming event (title ≥ 4 chars) the title/body names.

### Sending (`send-emails`, service role)
- `claim_email_messages(p_limit 5, p_now)` → (id, kind, email, subject, body_text, body_html, unsub_token, attempts, priority): gives up on rows stuck in `sending` after 5 tries; marks `skipped_expired` everything whose `send_before` passed (*"Too late to send (daily email budget was used up)."*); marks opted-out/bouncing rows; then budget = `email_daily_budget` − (sent/bounced in the last 24 h + in flight); priority ≤ 2 may use all of it, priority ≥ 3 only what's left above `email_reserve`; order priority, created_at, id; `for update skip locked`. Same rules in TS: `planBatch()` in `supabase/functions/_shared/emailCore.ts`.
- **Priority:** 1 prize alerts, test, weekly report · 2 event reminders · 3 event follow-ups · 4 announcements · 5 Wrapped. **Expiry (`send_before`, `email_campaign()`):** reminder = event start · follow-up = event end + 3 days · announcement = queued + `email_announcement_days` (or the named event's start) · Wrapped = cycle end (queued + 3 days if queued after it) · weekly report = end of that New York day · prize alerts + test = never.
- `mark_email_message(p_id, p_ok, p_error, p_now)` (clears bodies when sent), `release_email_messages(p_ids)` (back to `queued`, the try doesn't count), `email_sign_links(p_msg, p_urls)` → (url, sig) for http(s) links of real messages, `email_run_finished(p_stats jsonb)`, `record_email_bounce(p_email, p_reason, p_hard, p_now)` → `{matched, flagged, messageId, hardBounces}`: latest `sent` message to that address in the last 3 days → `bounced` + event; 2 hard bounces (since `email_bounce_cleared_at`) → `profiles.email_bounced`.
- The function sends one address per email (no BCC), From `"YACquest · NCSSM Young Alumni" <SMTP_USER>` (secret `SMTP_FROM_NAME` overrides), Reply-To SMTP_USER, `Message-ID <yacquest.<message id>@<sender domain>>`, text + HTML parts, tracked links (`/c/`), an open pixel (`/o/<id>.gif`) and `List-Unsubscribe: <…/email-track/u/<token>>, <mailto:SMTP_USER?subject=unsubscribe>` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click` on participant emails. ~20/min (2.5–3.5 s apart) for ≤ 90 s per run, then reads Gmail bounce notices over IMAP (`npm:imapflow@2.9.1`, imap.gmail.com:993, same app password; unseen mail from mailer-daemon/postmaster in the last 3 days, ≤ 50 per run, ≤ 25 s, errors never stop sending) → marks them seen and moves them to the label **YACquest bounces**. `BOUNCE_CHECK=off` skips it.

### Tracking + unsubscribe (`email-track`, public, **Verify JWT OFF**)
- `GET /email-track/o/<message id>.gif` → `track_email_open` (≤ 20 per message) → 1×1 GIF, `Cache-Control: no-store`. `GET /email-track/c/<message id>?u=<url>&s=<sig>` → `track_email_click(p_msg, p_url, p_sig, p_ua)` returns true only if `s` = `email_link_sig(msg, url)` = left 32 hex of HMAC-SHA256(`track_secret`, `<msg id>|<url>`) and `u` is http(s); then 302, else 400 (no open redirect). `POST /email-track/u/<token>` → `unsubscribe_by_token`. `GET /email-track/u/<token>` → 303 to `#/unsubscribe?t=<token>`.
- `unsubscribe_by_token(p_token)` — **anon + authenticated + service_role**: 32 hex only; unknown/garbage → `invalid_token: …` (harmless); sets `email_opt_in = false` (nothing else), logs one `unsubscribe` event (attributed to their latest sent email) → `{unsubscribed, alreadyOff}`. Reveals nothing about the person.
- **The signing secret never leaves the database** (the Edge Functions ask it to sign and to verify), so there is no `TRACK_SECRET` to copy. To rotate it: `update public.email_secrets set track_secret = encode(gen_random_bytes(32), 'hex');` (older tracked links then stop redirecting).

### Staff (admins + chairs)
- `email_queue_status(p_now)` → `{budget, reserve, sent24h, waiting, waitingHigh, skippedToday, lastRunAt, nextRunAt, bounceCheck ('ok'|'error'|'off'|'skipped'|'never'), bounceError, lastBounceCheckAt}`.
- `email_stats(p_days 30, p_now)` → `{days, since, totals {sent, delivered (= sent − bounced), opened (unique, approximate), clicked (unique), openRate, ctr (clicked ÷ delivered, %), bounced, skipped, expired, failed (5 tries), unsubscribed}, daily [{day, sent, opened, clicked}] (New York days), campaigns [{id, label, kind, firstAt, recipients, sent, opened, clicked, bounced, unsubscribed, skipped, waiting, failed}] (≤ 100, newest first)}`.
- `email_campaign_recipients(p_campaign)` → (message_id, user_id, name, campus, email, status, sent_at, opened, opened_at, clicked_urls[], bounced, unsubscribed, error). `email_history_for(p_user)` → their last 50 (id, kind, label, subject, status, created_at, sent_at, opened, clicked, error). `email_bouncing_users()` → (user_id, bounced_at). `admin_clear_email_bounce(p_user)` (logged `email_bounce_cleared`).
- Chairs: `email_log` now lists one row per recipient (`queued` shows as `pending`; older pre-0032 outbox rows still listed); `retry_email(id)` takes a message id (only `failed`; else `not_failed`) or an old outbox id.
- Participants: `my_email_status()` → `{optIn, bounced, bouncedAt}`; `clear_my_email_bounce()` ("My email works now").
- Deleting an account blanks their messages (`email = 'deleted-account'`, bodies cleared; trigger on `profiles`); deleting an outbox row (0027 prize alerts) deletes its messages.

### Grants
Internal helpers → nobody. Sender/tracking RPCs → `service_role` only. `unsubscribe_by_token` → anon, authenticated, service_role. Staff + participant RPCs and `send_announcement` → authenticated (checked inside).

### App
`src/lib/emailFill.ts` (fill-ins, preview), `src/lib/campusPuns.ts`, `src/lib/emailRender.ts` (demo renderer + layout), `src/lib/emailStats.ts` (labels, queue line, started-event warning, CSV), `src/components/EmailBlocks.tsx` (queue card, Stats card, chart), screens `#/unsubscribe` (public) and `#/admin/stats/email` (staff, lazy). Announce: **Insert ▾**, live preview (sample people or the picked person), unknown-token flag, "already started" warning. Players: **Bouncing email** chip + **Emails** history. Me: bounce banner. Check your inbox: spam tip (+ `VITE_YAC_SENDER_EMAIL`). Mock mirrors everything (`messages`, `emailEvents`, `unsubTokens`, `emailBounced`; demo DB v14 with seeded opens/clicks/bounces/skips).

## 0033 — Brew & Quest: limited reward events, coffee passes, Latte Night Scholar, Early Bird

Additive; run after 0032. Normal events are unchanged.

### Tables (RLS on, no policies, no grants: RPC only)
- `event_rewards(event_id pk → events, item_label default 'free coffee', limit_count 1..500, venue default 'TBD', secret_word 3..30, outfit_set default 'latte_night_scholar', message ≤300, created_at, updated_at)`.
- `reward_passes(event_id, user_id, series, pass_no, created_at, used_at, used_by 'self'|'staff')`: pk `(event_id, user_id)`, `unique (event_id, pass_no)`, `unique (series, user_id)` (series = outfit set → one free item per person across all events of that series).
- `event_unlocks(user_id, item_id, event_id, unlocked_at, seen_at)`: owned event outfit items (forever; no FK to cosmetics). `seen_at` drives the "NEW" alerts.
- `cosmetics.rule_type` adds `'event'` (rule_value = outfit set): `cozy_beanie` (hat), `latte_aplus` (accessory), `moonlit_nook` (background). `unlocks_for()` = copy of 0028 + owned event items.

### Check-in
`check_in()` = copy of 0003 + `grant_event_reward(event, user, now())` after a successful check-in. Returns `{points, activityId, reward}`; `reward` is null for normal events, else `{outfitSet, items[], alreadyOwned (true when the person already had every piece, e.g. a second event of the series), badge?: 'early_bird', pass?: {eventId, eventTitle, campus, passNo, limit, venue, item, secretWord, checkedInAt, validUntil (= +30 min), usedAt, usedBy}}`. `pass` is only present for the person who just got one; nobody else is told counts.
`grant_event_reward` locks the event's `event_rewards` row (`for update`), unlocks the set for everyone, and for **participants only** (staff: points + outfit, never a pass) with no pass in that series yet, inserts pass `count + 1` while `count < limit_count` (a concurrent `unique (series, user)` violation → no pass).

### Badges
`badges_for()` = copy of 0022 + row 17 `early_bird` (special; earned = holds any reward pass). The app shows the 16 core badges as "x / 16" and Early Bird under "Special badges"; live `myWrapped` counts core badges only.

### RPCs
| RPC | Who | Notes |
|---|---|---|
| `set_event_reward(event, jsonb)` | staff | `{itemLabel, limit, venue, secretWord, outfitSet, message}`; blank secret → `gen_secret_word()` (e.g. `MOCHA-42`), upper-cased; null/{} removes (`has_passes` once passes went out); `limit` can't go below passes issued. Errors `limit`, `itemLabel`, `venue`, `secretWord`, `outfitSet`, `message`, `not_found`. Logged (`event_reward_set` / `event_reward_removed`). |
| `admin_event_rewards()` | staff | rows incl. `secret_word`, `issued`, `used` (Admin → Events chip). |
| `admin_event_passes(event)` | staff | `{limit, issued, used, itemLabel, venue, secretWord, outfitSet, passes[{passNo, userId, displayName, handle, campus, createdAt, validUntil, usedAt, usedBy}]}` (Door mode). |
| `admin_mark_pass_used(event, user, used=true)` | staff | mark used (`used_by 'staff'`) or undo; logged `reward_pass_used` / `reward_pass_unused`. |
| `event_rewards_public()` | logged in | active cycle; never the secret word or counts. |
| `my_event_rewards()` | logged in | `{unseen: item ids, passes: [...]}`; a pass's `secretWord` only while valid and unused. |
| `mark_event_unlocks_seen()` | logged in | clears the NEW alerts (opening the Wardrobe). |
| `mark_my_pass_used(event)` | logged in | own pass; `not_found`, `expired` (after 30 min); idempotent. |

Internal (nobody): `event_outfit_items`, `gen_secret_word`, `reward_pass_minutes`, `reward_pass_json`, `grant_event_reward`, `unlocks_for`, `badges_for`.

### App
`src/lib/rewardEvents.ts` (sets, preset, secret words, countdown text, pass validity, reveal timer, device memory), `src/lib/useEventRewards.tsx`, `src/components/RewardBanner.tsx` (Home + Quest Board countdown), `src/components/reward/` (lazy `RewardReveal`, `RewardCheckIn`, `reward.css`), `#/coffee-pass` (`src/screens/CoffeePassPage.tsx`, lazy), Wardrobe → ⭐ Limited, Badge Book → Special badges, Admin → Events (Special reward section, ☕ preset, ☕ N/M chip), Door mode (coffee counter, secret word, pass list, CSV). Art: `src/components/cosmetics/limitedArt.ts`. Mock mirrors everything (`eventRewards`, `rewardPasses`, `eventUnlocks`; demo DB v15 with a live Duke Brew & Quest (6/10 passes) and the NC State one tomorrow).

## 0034 — Quick start sign-ups, promo tools, Finals Study Break, reusable campaigns

Run AFTER 0033. Additive and re-run safe (new columns/tables/functions; `refresh_prize_race`, `set_role`, `transfer_chair`, `list_team`, `can_submit`, `email_priority`, `email_campaign`, `email_expand_outbox`, `reward_pass_json` re-created as copies + the 0034 lines). Then redeploy `send-emails`/`email-track`, deploy the app, and only then turn **off** Supabase "Confirm email" (SETUP.md). 0006/0024/0026/0028 now add `email_outbox_kind_check` as `not valid` so re-running every migration on a database with newer kinds still works.

### Quick start: the app's own email confirmation
- `profiles.email_verified_at timestamptz` (null = not confirmed). The app reads it with the profile (`emailVerifiedAt`); servers without it fall back to Supabase's `email_confirmed_at`.
- Backfill: `app_config.quickstart_since` is set the first time 0034 runs; `backfill_email_verified(quickstart_since)` copies `auth.users.email_confirmed_at` for accounts created before it. Re-running verifies nobody new.
- `email_verify_tokens(token_hash pk, user_id, email, reason 'signup'|'resend', created_at, expires_at = +7 days, used_at)`: SHA-256 of a 48-hex random token; RLS on, no grants.
- Trigger `on_auth_user_quickstart` (after insert on `auth.users`, runs after `on_auth_user_created`): a bootstrap admin/chair role is held in `quickstart_pending_roles` (profile starts as participant) and `queue_verification_email(user,'signup')` is called (errors never block sign-up). Trigger `on_auth_user_email_confirmed` (after update of `email_confirmed_at`): a Supabase confirmation more than 20 s after creation (a real link click, or "Confirm user" in the dashboard) also verifies; autoconfirm inside the sign-up does not.
- `queue_verification_email(user, reason, now)` (internal): no-op when verified, no valid email, or when `app_config.verify_emails_per_hour` (150) tokens were made in the last hour. Outbox kind `verify_email`, subject `Confirm your YACquest email`, dedupe `verify:<hash>`, body "Hi {first name}" + `<app_url>/#/verify?t=<token>`; the outbox copy's body is blanked right after the per-recipient row is written.
- `mark_email_verified(user, at)` (internal): sets `email_verified_at`, restores a held role (chair only if a seat is free), notifies "Email confirmed ✓", `refresh_prize_race()`.
- **`verify_email_token(p_token) → {status:'verified'|'already'}`** — granted to **anon + authenticated**; needs the token only. Errors: `invalid` (malformed/unknown/email changed), `used`, `expired`.
- **`resend_verification_email() → {sentTo, resendsLeft}`** — authenticated; `already_verified`, `rate_limit` (`app_config.verify_resends_per_hour` = 3 per rolling hour, or the global cap).
- Unverified people: `refresh_prize_race()` candidates require `email_verified_at` (one notification "Confirm your email to claim a prize spot" when past the goal with a spot open); on verify, open spots fill in crossing-time order with `qualified_at` = their real crossing time (existing winners keep their spots). `set_role`/`transfer_chair` → `not_verified`; `list_team.email_verified` = `email_verified_at is not null`.
- Emails: `email_messages.status` adds `skipped_unverified` — `email_expand_outbox()` writes it for participant kinds (announcement, event_reminder, event_followup, wrapped) to people not yet confirmed (in-app notifications unchanged). `verify_email`: priority 1, campaign `verify_email` ("Email confirmations"), `send_before` = queued + 7 days, no staff footer, not skipped for "email updates off". `emailCore.ts`: `EMAIL_PRIORITY.verify_email = 1`, `sendBeforeFor('verify_email')`, `isUntrackedUrl()` (unsubscribe + `#/verify` links are never rewritten into tracked links).

### Campaigns (reusable limited reward events)
- `reward_campaigns(id slug pk, name 2..60, item_label, pass_name, emoji, outfit_set UNIQUE, message, created_at, updated_at)`; seeded `brew_quest_2026` (Brew & Quest 2026 · free coffee · Coffee Pass · ☕ · latte_night_scholar). A campaign = one outfit set = one "series" (0033's one-pass-per-series rule).
- `reward_campaigns_list() → json[]` (authenticated), `save_reward_campaign(p jsonb)` (staff; `{id?, name, itemLabel, passName, emoji, outfitSet, message}`; errors `name`, `itemLabel`, `passName`, `emoji`, `outfitSet` (unknown set / already used by another campaign), `message`; logged `reward_campaign_saved`), `delete_reward_campaign(id)` (staff; `in_use` while any event uses its set; logged).
- `reward_pass_json()` adds `outfitSet`, `passName`, `emoji` (Coffee Pass / ☕ when no campaign). The app attaches `emoji`, `passName`, `campaignName` to each event's `reward` from the campaign list.

### Promo
- **`reward_teaser(p_now default now())`** — **anon + authenticated**: series (by outfit set, active cycle) whose earliest not-ended event starts within 14 days: `[{outfitSet, name (title before " @ "), emoji, startsAt, events:[{campus, startsAt}]}]`. No venue, secret or counts.
- **`reward_scoreboard(p_now default now())`** — authenticated: the series live from 3 days before its first event to 1 day after its last: `{outfitSet, name, campaign, emoji, startsAt, endsAt, events, campuses:[{campus, count}] (duke, unc, ncsu)}` = check-ins (`ledger.source='checkin'`) by **participants**, grouped by their profile campus; null otherwise.
- **`admin_event_recap(event)`** — staff: `{eventId, title, location, venue (reward venue, else location, else campus name), campus, startsAt, endsAt, attendees, reward?:{itemLabel, limit, outfitSet, given, passName, emoji, campaign}, characters:[{avatar, hat, accessory, background}] (first 12 check-ins; never names)}`.

### Finals Study Break
- Activity `finals_study_break` (Tier 3, screenshot). `quest_windows(activity_id, starts_on, ends_on)` (New York dates): 2026-12-01..18, 2027-04-20..05-01 (same as `QUEST_WINDOWS` in `src/config.ts`). `quest_open(activity, at)` (internal). `can_submit()` = copy of 0001 + "This quest is only open during finals season. It’ll be back!" outside a window; it's Tier 3, so the weekly digital limit applies as for every Tier 3 screenshot quest.

### Grants
Internal (nobody): `backfill_email_verified`, `email_verify_days`, `email_token_hash`, `queue_verification_email`, `mark_email_verified`, the two trigger functions, `refresh_prize_race`, `email_priority`, `email_campaign`, `email_expand_outbox`, `reward_pass_json`, `campaign_json`, `quest_open`. Anon + authenticated: `verify_email_token`, `reward_teaser`. Authenticated only (staff checks inside): `resend_verification_email`, `set_role`, `transfer_chair`, `list_team`, `reward_campaigns_list`, `save_reward_campaign`, `delete_reward_campaign`, `reward_scoreboard`, `admin_event_recap`, `can_submit`.

### App
`src/lib/quickstart.ts`, `src/lib/promo.ts`, `src/lib/collection.ts`, `src/lib/lookCard.ts`, `src/lib/recapCard.ts`; `src/screens/VerifyEmail.tsx` (`#/verify`), `src/components/promo/*` (VerifyBar: the red confirm-your-email bar under the top bar on every logged-in screen, MysteryTeaser, BringFriend, SpeechBubble, CampusScoreboard), `src/screens/admin/Campaigns.tsx`; Wardrobe → **Collection** (first tab; old `?cat=limited|seasonal` links open it). Tests: `src/__tests__/quickstartPromo.test.ts`, DB section "0034" in `supabase/tests/tests.sql`.

## 0035 — Winter seasonal wardrobe

Additive (no downtime): new rows, upserted windows, one function re-created. Run AFTER 0034; safe to re-run.
- **Holidays** (`seasonal_holidays`, sort 6–12, `item_noun`): `hanukkah` 🕎 items · `christmas` 🎄 items · `kwanzaa` 🕯️ background · `winter_solstice` ✨ items · `new_year` 🎆 items · `three_kings_day` ⭐ background · `lunar_new_year` 🧧 items.
- **Windows** (`seasonal_windows`, inclusive NY dates, may overlap): hanukkah 2026 Nov 30 – Dec 14, 2027 Dec 20 – Jan 3, 2028 (verify yearly); christmas Dec 1–31 (2026, 2027); kwanzaa Dec 19 – Jan 8 (2026, 2027); winter_solstice Dec 14–28 (2026, 2027; verify yearly); new_year Dec 26 – Jan 7 (2026, 2027); three_kings_day Jan 1–13 (2027, 2028); lunar_new_year 2027 Jan 30 – Feb 20, 2028 Jan 19 – Feb 9 (verify yearly). Same dates as `SEASONAL` in `src/config.ts` (unit test `src/__tests__/winterSeasonal.test.ts` + the 0028/0031/0035 sync test).
- **Items** (`cosmetics`, `rule_type 'seasonal'`, sort 109–122; 22 seasonal, 42 cosmetics in all): festival_of_lights (bg), dreidel · snowy_pine (bg), holiday_hat, candy_cane · kinara_glow (bg) · longest_night (bg), starlight_lantern · new_year_hat, party_popper, midnight_fireworks (bg) · rosca_de_reyes (bg) · lanterns_fireworks (bg), red_envelope. Cosmetic only.
- `claim_seasonal_for` re-created (copy of 0031): a plural `item_noun` reads "🕎 New limited-time items for Hanukkah — see what they honor"; the body now says "Prize → Wardrobe → Collection". Still internal (revoked from everyone). `unlocks_for`, `my_unlocks`, `equip_look`, `claim_seasonal_items` unchanged (owned forever, wearable any time; unowned outside the window → `locked`).
- **App:** `SEASONAL` gains the 7 holidays (`noun: 'items'`, `season: 'winter'`, `zodiac` for Lunar New Year); `src/lib/seasonal.ts` adds `aboutFor()` (zodiac sentence per window year), `zodiacFor()`, `newYearHatYear()` (the hat shows the year being welcomed), `seasonLabel()` ("Winter 2026–27" in the Collection) and plural notice titles; `returnsLabel()` says "Coming soon" within 100 days across the year boundary. Vector art in `src/components/cosmetics/winterVec.ts` (registered in `winterArt.ts`; drawn by Avatar, Wardrobe/Collection, About modal and every canvas card via `drawLayers`). Mock mirrors (claims, notification text). Tests: `src/__tests__/winterSeasonal.test.ts`, DB section "0035" in `supabase/tests/tests.sql`.

## 0036 — Winter windows widened, Kwanzaa accessories

Additive (no downtime): new rows + upserts; nothing dropped or re-created. Run AFTER 0035; safe to re-run.
- **Windows** (`seasonal_windows`, inclusive NY dates, same month/day for 2026–27 and 2027–28; upserted on the same `(holiday, year)` keys as 0035, so the 0035 dates are replaced): hanukkah Nov 30 – Dec 31 · christmas Dec 1–31 (unchanged) · kwanzaa Dec 1 – Jan 8 · winter_solstice Dec 1–31 · new_year Dec 1 – Jan 7 · three_kings_day Dec 1 – Jan 13 (keys 2027/2028) · lunar_new_year Dec 1 – Feb 20 (keys 2027/2028). Same dates as `SEASONAL` in `src/config.ts` (sync tests in `winterSeasonal.test.ts` and `seasonalWrapped.test.ts`, which now replay 0028 → 0031 → 0035 → 0036).
- **Items** (`cosmetics`, `rule_type 'seasonal'`, `rule_value 'kwanzaa'`, sort 123–125; 25 seasonal, 45 cosmetics in all): `kikombe_cha_umoja` "Kikombe cha Umoja (Unity Cup)" (accessory, held), `zawadi` "Zawadi (Gift)" (accessory, held), `kwanzaa_scarf` "Red, Black & Green Scarf" (accessory, worn at the neck). Cosmetic only.
- `seasonal_holidays.item_noun` for `kwanzaa` → `'items'`: the notification reads "🕯️ New limited-time items for Kwanzaa — see what they honor" (`claim_seasonal_for` from 0035 already handles plural nouns; not re-created).
- **App:** `SEASONAL` windows + Kwanzaa `noun: 'items'` and `itemAbout` (one short line per item, shown under the group's About text); the About texts no longer carry "not a costume" lines. `src/lib/seasonal.ts`: `holidayYear()` uses the window's last day (Lunar New Year opening Dec 1, 2026 still celebrates 2027, Year of the Goat); `newYearHatYear()` falls back to next year from Dec 1; `returnsLabel(st, at, holiday)` says "Coming soon" within 100 days or later this calendar year only if this year's window hasn't happened yet, else "Returns next year" / "Returns next winter"; `seasonalOrder()` breaks equal start dates by end date. Art: three new vector pieces in `winterVec.ts`; the Rosca de Reyes background moved the rosca to the bottom-right corner and the mugs to the bottom-left so they peek out beside every character. Tests: `src/__tests__/winterKwanzaa0036.test.ts`, updated `winterSeasonal.test.ts` / `seasonalWrapped.test.ts`, DB section "0035 + 0036" in `supabase/tests/tests.sql`.

## 0037 — Email retention purge, emailed unsubscribes, small email fixes

Additive (no downtime): one new table, nullable/defaulted columns, one index, one trigger, re-created functions; nothing dropped. Run AFTER 0036; safe to re-run. Then re-deploy `send-emails` (SETUP.md). `email-track` behaves exactly as before (its pasted copy of `emailCore.ts` only gained helpers it doesn't use), so re-deploying it is optional.

### Retention (named constants, SQL = `RETENTION` in `supabase/functions/_shared/emailCore.ts`, unit tested)
| Data | Kept | Constant |
|---|---|---|
| `email_events` (opens, clicks, bounces, unsubscribes, complaints) | 12 months, then deleted | `email_keep_log()` |
| `email_messages` (one row per recipient; their events cascade) | 12 months, then deleted | `email_keep_log()` |
| `email_outbox` (what the app queued; `email_outbox_forget` removes its messages) | 12 months, then deleted | `email_keep_log()` |
| `body_text`/`body_html` of `prize_info` (winner's delivery details), `prize_qualified`, `weekly_report` (names + feedback) and `verify_email` (a confirmation link), in `email_outbox` **and** `email_messages` | emptied 30 days after queuing; prize alerts also as soon as the claim is `fulfilled` | `email_keep_sensitive_body()`, `email_sensitive_kinds()` |
| `email_verify_tokens` that are used or expired | deleted 30 days after creation | `email_keep_verify_tokens()` |
| `email_unsub_tokens` | kept for the account's lifetime (old emails' links must keep working); deleted with the account (`on delete cascade`, since 0032) | — |
| `email_runs` | 30 days (unchanged, 0032) | — |
| `email_purge_runs` | 12 months | `email_keep_log()` |

- **`purge_email_data(p_now default now(), p_force default false) → jsonb`** — service role only. At most once per `email_purge_every()` (1 day, from `email_purge_runs`; `p_force` skips that check) and never twice at once (advisory lock). Returns `{events, messages, outbox, verifyTokens, bodiesOutbox, bodiesMessages}` or `{skipped: 'ran_today'|'running'}` and logs the run in `email_purge_runs(id, ran_at, stats jsonb)` (RLS on, no grants).
- **When it runs:** step "0d" of `enqueue_weekly_report_if_due()` (re-created as a copy of 0028 + that step), i.e. the call `send-emails` already makes every 10 minutes. Wrapped in `begin … exception when others → raise warning`, so a purge failure never blocks reminders, the weekly report or sending.
- `email_clear_sensitive_bodies(p_now, p_claim)` (internal): sets `body_text = ''`, `body_html = ''`, `body_purged_at = p_now`. Never touches rows still waiting to go out (outbox `pending`/`sending`; messages `queued`/`sending`, or `failed` with fewer than 5 tries). Prize alerts are tied to their claim through the dedupe key (`prize_info:<claim>:<md5>`, `prize_qualified:<claim>`) or the campaign id (`prize:<claim>`), via `email_prize_claim_id(text)`.
- Trigger **`prize_claim_clear_alerts`** (after update of `status` on `prize_claims`): when a claim becomes `fulfilled` (Admin → Prizes → mark delivered), that claim's prize alerts are emptied right away (errors only raise a warning).
- New columns: `email_outbox.body_purged_at`, `email_messages.body_purged_at` (null = contents intact). `retry_email()` (copy of 0032) refuses an emptied email with `purged`.
- New index `email_messages_created (created_at)` for the age-based delete.
- Admin → Email stats (`email_stats`, 7 or 30 days in the UI; the RPC accepts up to 365) is unaffected: the data now goes back at most 12 months.
- Old dedupe keys disappear with their outbox rows after 12 months. That's safe: weekly keys include the ISO year, prize keys the claim id, reminders use `event_reminders_sent`, Wrapped uses `wrapped_sends`, follow-ups only go out for events that just ended.

### Emailed unsubscribes (List-Unsubscribe `mailto:`)
- Participant emails carry `List-Unsubscribe: <…/email-track/u/<token>>, <mailto:<YAC Gmail>?subject=unsubscribe>` (0032). Since 0037 `send-emails` reads those requests in its IMAP step (same connection and same ≤ 25 s budget as the bounce check; never blocks sending, never replies): **unread** Inbox messages from the last 7 days (newest 50) whose subject is "unsubscribe" (`isUnsubscribeRequest()`: any case, surrounding spaces, optional trailing `.`/`!`, optional `Re:` prefixes; not `Fwd:`).
  - Sender passed Gmail's checks (`senderAuthenticated()`: DKIM, SPF or DMARC pass in `Authentication-Results`, no DMARC fail) **and** `unsubscribe_by_email(from)` returns true → marked read and moved to the label **YACquest unsubscribes**.
  - Otherwise (no account with that address, or an unverified sender) → left **unread in the Inbox** with the label **YACquest unsubscribes/unmatched** for a YACquest Chair to handle by hand; labelled messages are skipped on later runs. Messages from the YAC Gmail itself are left alone.
- **`unsubscribe_by_email(p_email) → boolean`** — service role only (revoked from public, anon, authenticated). Matches `auth.users.email` or `profiles.email` (lower-case, trimmed). True = an account uses the address: `email_opt_in = false` and, only if emails were on, one `email_events` row `type 'unsubscribe'`, `detail 'mailto'` (linked to their latest sent email). Calling it again changes nothing. False = no account (or not an address).
- `email_runs.unsubscribes int default 0`; `email_run_finished()` (copy of 0032) stores `p_stats.unsubscribes`. The function's JSON response adds `unsubscribes` and `unsubscribeUnmatched`.

### Small fixes
- `send_test_email()` (copy of 0004) greets with the first name (`email_first_name(display_name)`, "Hi there" without one), like every other email.
- `send-emails`: tracked links and the open pixel are now added **only to participant emails** (announcement, event_reminder, event_follow-up, wrapped). Staff emails (weekly report, prize alerts, test) and confirmation emails are never tracked (before, their links were rewritten into tracked links too).
- `emailCore.ts`: `EmailKind` includes `'verify_email'`; new `RETENTION`, `SENSITIVE_BODY_KINDS`, `UNSUB_LABEL`, `UNSUB_UNMATCHED_LABEL`, `isUnsubscribeRequest()`, `senderAddress()`, `senderAuthenticated()`.

### Grants
Internal (nobody): `email_keep_log`, `email_keep_sensitive_body`, `email_keep_verify_tokens`, `email_purge_every`, `email_sensitive_kinds`, `email_prize_claim_id`, `email_clear_sensitive_bodies`, `prize_claim_clear_alerts`. Service role only: `purge_email_data`, `unsubscribe_by_email`, `email_run_finished`, `enqueue_weekly_report_if_due`. Authenticated (chair checked inside): `send_test_email`, `retry_email`.

### App
- One setting, one wording (`src/lib/emailWording.ts`): **"Email me YACquest updates"** — "Announcements, event reminders, post-event thank-yous and your yearly Wrapped. You'll still see everything in the app." Used by Sign-up, Me → Settings, `#/unsubscribe` and Admin → Announce (the one-person hint now says it's only emailed with emails on and a confirmed address).
- Privacy page rewritten (email tracking, who sees email stats, prize-alert list, retention, how to opt out); `PRIVACY_UPDATED` = November 19, 2026.
- Mock API mirrors the server: `purgeEmailData()` (from `maybeEnqueueWeekly()`, once a day), `clearSensitiveBodies()` (also on `markFulfilled`), `retryEmail` → `purged`, test email first name.
- Tests: `src/__tests__/emailRetention0037.test.tsx`; DB section "0037" in `supabase/tests/tests.sql`.

## 0038 — Announcement safeguards: weekly all-member email cap, recipient count, cancel window

Additive (no downtime): new nullable/defaulted columns, one wider status check (added `NOT VALID`, then validated without blocking writes), two indexes, new functions, re-created functions with unchanged signatures; nothing dropped. Run AFTER 0037; safe to re-run (0034's status check now lists `skipped_cancelled` too, so re-running 0034 after 0038 stays safe). **No Edge Function re-deploy needed:** the hold is enforced in `claim_email_messages()` (SQL). The `emailCore.ts` copies in `send-emails` / `email-track` only gained the `notBefore` field of `planBatch()` (used by the demo), so re-deploying them is optional.

### Settings (`app_config`, YACquest Chairs change them in Admin → System → Announcement emails)
| Column | Default | Range | Meaning |
|---|---|---|---|
| `announce_all_email_weekly_cap` | 3 | 0–20 | All-member (`audience = 'all'`) announcements that may be sent **with email** per New York week, all senders combined |
| `announce_email_hold_minutes` | 10 | 0–60 | How long an emailed announcement's emails wait (the cancel window); 0 = no window |

SQL alternative: `update public.app_config set announce_all_email_weekly_cap = 4, announce_email_hold_minutes = 10 where id = 1;`

### Weekly cap
- The week is **Monday 00:00 → Sunday 23:59:59 America/New_York**: `announce_week_start(p_now)`, `announce_week_end(p_now)` (computed in New York time, so DST weeks are right).
- `announce_all_emails_used(p_now)` counts announcements with `audience = 'all'`, `send_email`, `email_count > 0`, `cancelled_at is null`, created in that week. **Not counted:** campus and one-person announcements, in-app-only ones, cancelled ones, and ones that emailed nobody.
- `send_announcement()` (copy of 0032): when `p_send_email` and `p_audience = 'all'`, it takes `pg_advisory_xact_lock(hashtext('yacquest_announce_all_email'))`, then counts; at the cap it raises **`email_cap`** with `announce_cap_message(cap)`: *"3 all-member announcement emails have already gone out this week (resets Monday). You can still post it in the app, or send the email to one campus."* Nothing is posted (the app disables the email box first, so this only happens in a race); the in-app message is never capped. The lock is held until commit, so two staff sending at once can't both get the last slot (tested with two real sessions via dblink).
- **`announcement_email_cap(p_now default null) → {cap, used, left, resetsAt, holdMinutes}`** — admins + chairs.
- **`set_announcement_email_settings(p_weekly_cap, p_hold_minutes) → same JSON`** — chairs only; `weekly_cap` / `hold_minutes` errors out of range; logs `announcement_settings_changed` (with the old values) when something changed.

### Recipient count
- **`announcement_audience_count(p_audience, p_campus default null, p_user default null) → {inApp, email, emailReason}`** — admins + chairs; `audience` / `campus` errors like `send_announcement`.
  - `inApp`: everyone in the audience (all profiles, a campus, or 1).
  - `email`: distinct addresses that would really be **queued**: `email_opt_in`, Supabase `email_confirmed_at` set, the app's `email_verified_at` set (0034), not `email_bounced` — the same rules as `send_announcement()` + `email_expand_outbox()`.
  - One person: `emailReason` = `'emails_off'` | `'not_confirmed'` | `'bouncing'` (null when they'd be emailed; `inApp` 0 for an unknown id). Staff already see email status and "Bouncing email" in Players, so this reveals nothing new.
- `send_announcement()`'s `emailed` and `announcements.email_count` are now the number of emails **queued** (status `queued`), i.e. the same number as the count (before: addresses, including ones skipped as unconfirmed or bouncing).

### Cancel window
- `send_announcement()` with email: `announcements.email_hold_until = now() + hold`, and every queued `email_messages` row of `announcement:<id>` gets **`not_before`** = that time (same transaction). The response adds `emailHoldUntil` (null with a 0-minute window) and `holdMinutes`. `send_before` is unchanged (3 days from sending, or the start of an event it names).
- **`claim_email_messages()`** (copy of 0032): rows with `not_before > p_now` are not claimed (both priority groups). Expiry and opt-out/bounce skipping apply as before. Same rule in TS: `planBatch()` skips `notBefore` in the future. Rows queued any other way (reminders, reports, the email test pack) have `not_before` null and are not held.
- **`cancel_announcement(p_id) → {cancelled, emailsCancelled, notificationsRemoved}`** — admins + chairs, but only **the sender or a YACquest Chair** (`forbidden` otherwise). Errors: `not_found`, `already_cancelled`, `not_cancellable` (sent without email: in-app-only announcements have no cancel, and there is no announcement delete), `already_sending` (*"Already sending — can't cancel."*: any of its emails is sending/sent/bounced/failed or was tried; checked after locking its rows, so a sender run that claimed first wins), `window_closed` (`now() >= email_hold_until`). Effects:
  - still-`queued` emails → **`skipped_cancelled`** (new status; label "Cancelled"), `error = 'Cancelled by {name}.'`, contents emptied; its outbox row rolls up (`failed`, nothing left to send);
  - its in-app notifications are **deleted** (`notifications.announcement_id`, new nullable column set by `send_announcement()`; older notifications have none and can't be cancelled anyway);
  - `announcements.cancelled_at`, `cancelled_by` (new columns); the weekly-cap slot is free again;
  - admin log `announcement_cancelled` (target = the person for one-person sends; details: title, audience, campus, announcementId, sentBy, emailsCancelled, notificationsRemoved).
- **`recent_announcements(p_limit default 20) → json[]`** — admins + chairs; replaces `list_announcements` in the app (which stays unchanged for older builds): `id, title, body, audience, campus, targetName, sendEmail, recipientCount, emailCount, senderName, createdAt, emailHoldUntil, cancelledAt, cancelledByName, emailsStarted, canCancel` (`canCancel` = emailed, not cancelled, window open, nothing started, and the caller is the sender or a chair).
- **Stats:** `email_stats()` (copy of 0032) adds `cancelled` to `totals` and to each campaign. Cancelled rows stay inside `skipped` and never count as sent, failed or waiting. `email_log`, `email_campaign_recipients` and `email_history_for` show the status as **Cancelled**.

### Grants
Internal (nobody): `announce_week_start`, `announce_week_end`, `announce_all_emails_used`, `announce_cap_json`, `announce_cap_message`. Authenticated (admin/chair checked inside): `announcement_email_cap`, `set_announcement_email_settings` (chairs), `announcement_audience_count`, `cancel_announcement`, `recent_announcements`, `send_announcement`, `email_stats`. Service role only (unchanged): `claim_email_messages`.

### App
- Admin → Announce: live **"Goes to 262 people in the app · 241 by email"** (one person: "1 person · emailed: yes" / "no (emails off | not confirmed | bouncing)"); with Everyone + email ticked, **"2 of 3 all-member emails left this week (resets Monday)"**; at 0 left the email box is disabled for Everyone with the cap message (campus and one-person stay available). The confirm dialog repeats the count and the window; the toast says *"Sent to the app. Emails go out in 10 minutes — you can cancel until then."* Recently sent shows **"Cancel · 8 min left"** (sender + chairs; ticks every 15 s), "Emails go out in N min" for other staff, "Already sending — can't cancel", and **"Cancelled by {name}"**.
- Admin → System → **Announcement emails** (chairs): the two settings.
- Admin → Stats → Email: campaigns show "N cancelled" (and a "Cancelled" chip when nothing was sent).
- Wording + helpers: `src/lib/announceSafeguards.ts`. Mock API mirrors the server (`announcementAudienceCount`, `announcementEmailCap`, `setAnnouncementEmailSettings`, `cancelAnnouncement`, hold in the demo sender).
- Tests: `src/__tests__/announceSafeguards.test.ts`; DB section "0038" in `supabase/tests/tests.sql`; the email test pack check asserts its rows are not held.

## 0039 — Emails: no winner details in email, cleaner wording, per-type email choices, email health

Additive (no downtime): three new boolean columns with defaults, one new trigger, new functions, re-created functions with the same names and inputs. One signature grows an optional argument: `unsubscribe_by_token(p_token, p_kind default null)` replaces `unsubscribe_by_token(p_token)` (drop + create inside one `begin … commit`, so a call with only `p_token` works before, during and after). Run AFTER 0038; safe to re-run. **Backward compatible:** the deployed `send-emails` and `email-track` keep working unchanged after 0039 runs (same RPCs, same arguments, `email_opt_in` still kept). Re-deploying both (either order) adds typed one-click unsubscribes from Gmail's button; see SETUP.md.

### Winner email without personal details
- **`prize_info_email(p_name, p_campus, p_spot, p_reference) → {subject, text, html}`** (internal). Subject **"YACquest winner info received: {display name} (spot #{n})"**. Body: *"{Name} ({campus}) sent their delivery details for prize spot #{n}. Open YACquest → Admin → Prizes to see them and send the $75 gift card by {deadline}. For privacy, delivery details are only shown in the app."* + *"A YACquest chair can see them in Admin → Prizes (only chairs can open it). If you're not a chair, please pass this on to one."* (`list_claims()` is chair-only) + a button to `<app_url>/#/admin/prizes` + **Reference**. Never the full name, email, phone, address, gift card preference or notes.
- `on_prize_claim_alert()` (copy of 0015) uses it; the dedupe key is unchanged (`prize_info:<claim>:<md5(contact)>`). The "won" alert's subject is **"YACquest: {name} won prize spot #{n}"** (body + Yak of the week unchanged).
- **`email_scrub_prize_info() → int`** (internal, run once by the migration, re-run safe): every `prize_info` outbox row and per-person copy that still has contents (not emptied by 0037) and isn't in the new format is rewritten to the new version (subject too); unsent copies stay queued and go out without details. Emptied rows stay empty.
- The 0037 clearing (30 days / when delivered) is unchanged.

### Wording
- **Subjects:** no emoji, no "URGENT": `test` **"YACquest test email"**, `wrapped` **"Your YACquest Wrapped is here"** (the in-app title keeps "! 🎁"), the two prize alerts above. Others were already plain (`Confirm your YACquest email`, `YACquest: {title}`, `Reminder: {event} starts at 7:00 PM ET`, `Thanks for coming to {event}!`, `Sorry we missed you at {event}`, `YACquest weekly report · …`).
- **Times in emails say ET:** `email_event_time(ts)` → "7:00 PM ET", `email_event_when(ts)` → "Thu, Nov 19 at 7:00 PM ET". Reminders (subject + body), the "missed you" follow-up (its plain text now has the same words as the HTML: "We missed you at … / Next up / When / Where / RSVP in YACquest → Quests.") and the weekly report's "Next 7 days" line. In-app notifications are unchanged.
- **Campus lines** (`campus_puns()`, same as `src/lib/campusPuns.ts`): Duke "Go Blue Devils — see you soon!", "From the Gothic Wonderland to YAC: welcome back!", "Duke's got spirit — bring it to the next event!", "Forever Duke, forever NCSSM."; UNC "Go Heels!", "Carolina blue skies ahead 💙", "Heel yeah, see you there!", "Ram-arkable things happen when Tar Heels show up."; NC State "Go Pack!", "Howl about joining us?", "Wolfpack, roll call! 🐾", "Think and Do — and come hang with YAC!". `{campus_pun}` works as before.
- **Confirmation email:** "Confirming lets you hold a prize spot and get YACquest emails." (`queue_verification_email()` copy of 0034.)
- **Staff footer:** "You get this because you're on the YACquest staff email list. Manage these in Admin → System." in the HTML (`email_layout()`) and the plain text (`email_staff_footer_text()`).
- **Member footer** names the type: "You're getting this because you have YACquest {announcement | event reminder and thank-you | yearly Wrapped} emails on. Unsubscribe from these in one click · Manage all email choices in the app (Me → Settings)" (`email_footer_html_for()` / `email_footer_text_for()`).
- **Yak of the week:** `yak_pun()` (copy of 0015) without "Big yak energy." and "Yak in business, baby!" (38 lines; same as `src/lib/yakPuns.ts`).

### Per-type email choices
- `profiles.email_announcements`, `email_events` (event reminders + follow-ups), `email_wrapped`: `boolean not null default true`. **Back-fill:** `email_prefs_backfill()` turns all three off for anyone with `email_opt_in = false` (re-run safe).
- **`profiles.email_opt_in` stays** and means "any of the three on". Trigger `profiles_email_prefs_sync` (before insert/update of those four columns): changing a type sets `email_opt_in`; changing only `email_opt_in` (old app, sign-up metadata, `unsubscribe_by_email` mailto, old `update_profile`) sets all three to match.
- Kind → type: `email_kind_type(kind)` (`announcement` → `announcement`; `event_reminder`, `event_followup` → `events`; `wrapped` → `wrapped`; staff/account kinds → null). `email_type_on(kind, a, e, w)`, labels `email_type_label()` ("Announcements", "Event reminders and thank-yous", "Yearly Wrapped"), `email_type_phrase()`, `email_type_off_error()` ("Announcement emails are off for this person.").
- Checked everywhere `email_opt_in` was: `send_announcement()` + `announcement_audience_count()` (Announcements; one person also returns **`emailTypes {announcements, events, wrapped}`**), `queue_event_reminders()` + `send_followup_for_event()` (events), `queue_wrapped_notifications()` (Wrapped), `email_expand_outbox()` and `claim_email_messages()` (`skipped_opted_out` by the email's own type). Copies of 0024 / 0030 / 0028 / 0034 / 0038.
- **`set_my_email_prefs(p_announcements default null, p_events default null, p_wrapped default null) → {announcements, events, wrapped, optIn}`** — the signed-in person; null leaves that one as it is. **`my_email_status()`** adds `announcements`, `events`, `wrapped`.
- **`unsubscribe_by_token(p_token, p_kind default null) → {unsubscribed, alreadyOff, type, label, othersOn}`** (anon OK): with a member kind (or type name) only that type goes off, `email_events.detail = 'one-click:<type>'`; without one (links in older emails, Gmail's button before the re-deploy) or with an unknown kind, everything goes off (`'one-click'`), as before. One event per actual change. `unsubscribe_by_email()` (mailto) still turns everything off.
- One-click links in member emails: `email_unsub_url_for(token, kind)` → `<app>/#/unsubscribe?t=<token>&k=<kind>`. `claim_email_messages()` already returns `kind`, so the new `send-emails` puts `?k=<kind>` on the List-Unsubscribe URL (`unsubscribePostUrl(base, token, kind)` in emailCore.ts) and the new `email-track` passes it on (falls back to "everything" on a database without 0039).
- Staff see per-type status: Players (profile columns through RLS) and Announce → one person (`emailTypes`). Email stats' "unsubscribed" stays one count.

### Email health
- **`email_health(p_now default null) → {status: 'green'|'amber'|'red', reasons[{code, level, title, todo, detail?}], lastRunAt, minutesSinceRun, sent24h, budget, checkedAt}`** — admins + chairs (`forbidden` otherwise; anon denied). Internal twin `email_health_data(p_now)`.

| code | level | when | title (short) |
|---|---|---|---|
| `not_running` | red | no `email_runs` row in the last 60 minutes | "Email sender hasn't run in {X} — check Supabase → Integrations → Cron" |
| `gmail_login` | red | a failed email (last 3 h) or one of the last 3 runs' Gmail errors looks like a login error (535, "Invalid login", "Username and Password not accepted", AUTHENTICATIONFAILED, missing SMTP_USER/SMTP_PASS) | "Gmail rejected the login — check the app password" |
| `not_sending` | red | the last 3 runs all sent 0 and failed some, or ready emails were waiting from before them (budget allowing) | "Emails aren't going out: the last 3 runs sent nothing while N were waiting" |
| `bounce_check` | amber | `imap_status = 'error'` in the last 3 runs (unless it's the login problem) | "Bounce/unsubscribe check can't reach Gmail" |
| `stuck` | amber | emails ready to go for more than 2 hours while the budget has room (only when no red reason explains it) | "N emails have been waiting more than 2 hours" |
| `tracking` | amber | more than 20 member emails sent in 7 days and not one open or click | "Open/click tracking may be down — check the email-track function" |
| `budget` | amber | more than 90 % of the rolling 24 h budget used | "Today's email budget is N% used (X of Y)" |

Each reason has a one-line `todo` ("What to do"). `email_health_line(json)` → "Email health: all good" / "Email health: warning — … (see the Admin dashboard)": one line in the weekly report (`build_weekly_report()` copy of 0030, which also adds ET to "Next 7 days").

### Grants
Internal (nobody): `profiles_email_prefs_sync`, `email_kind_type`, `email_type_on`, `email_type_label`, `email_type_phrase`, `email_type_off_error`, `email_unsub_url_for`, `email_footer_html_for`, `email_footer_text_for`, `email_staff_footer_text`, `email_event_time`, `email_event_when`, `prize_info_email`, `email_prefs_json`, `email_prefs_backfill`, `email_scrub_prize_info`, `email_ago`, `email_health_data`, `email_health_line` and the re-created internals. Authenticated: `set_my_email_prefs`, `my_email_status`, `email_health` (staff checked inside), `send_announcement`, `announcement_audience_count`, `send_test_email`. Anon + authenticated + service role: `unsubscribe_by_token(text, text)`. Service role (unchanged): `claim_email_messages`, `queue_event_reminders`, `queue_wrapped_notifications`.

### App
- Me → Settings → **Emails**: "Pick what we email you. Everything still shows up in the app." + three switches (Announcements · Event reminders and thank-yous · Yearly Wrapped) → `setEmailPrefs()`. Sign-up keeps one box, "Email me YACquest updates" (sets all three).
- `#/unsubscribe?t=…&k=<kind>`: "You're unsubscribed from {announcement} emails." + "Also turn off all YACquest emails" + (logged in) "Turn {announcement} emails back on" + "Manage all email choices in Me → Settings". Without `k`: everything, as before. Logic: `unsubView()` in `src/lib/emailWording.ts`.
- Admin dashboard: red/amber **email health banner** (hidden when green); Admin → System → Email sending: "Email health: all good · last run 3 min ago". One `email_health()` call, cached 60 s (`src/lib/emailHealth.ts`). Demo: `localStorage['yacquest-demo-email-health'] = 'red' | 'amber'` simulates a problem.
- Players: "Emails: Announcements on · Events off · Wrapped on" chips. Announce → One person: "1 person · emailed: no (announcement emails off) · Announcements off · Events on · Wrapped on".
- Tests: `src/__tests__/email0039.test.ts`; DB section "0039" in `supabase/tests/tests.sql`; the email test pack (subjects, ET, prize_info without details, typed unsubscribe links).

## 0040 — Pre-approved admins

Additive (no downtime): one new table, new functions, one new trigger on `profiles`, and `audit_profiles_role()` re-created (same trigger, one extra branch). The app currently live keeps working unchanged after 0040 runs (it never calls the new RPCs; role changes it makes are logged exactly as before). Run AFTER 0039; safe to re-run. **No Edge Function changes.** No email addresses are in the migration: YACquest Chairs add them in the app.

### Table
- **`admin_preapproved`** (`email citext primary key` — trimmed + lower-case, checked; `added_by uuid`, `added_at`, `used_at`, `used_by`). RLS on with **no policies** and no table grants: only the security-definer RPCs below touch it. Entries are **kept** after use (`used_at` / `used_by` set), never deleted by the promotion.

### RPCs (YACquest Chairs only: `require_chair()`; anon has no execute)
| function | returns | notes |
|---|---|---|
| `list_preapproved_admins()` | `table(email, added_at, added_by_name, status, user_id, display_name, handle, used_at)` | `status`: `waiting` (no account with that email) · `needs_confirm` (account, email not confirmed) · `signed_up` (confirmed participant, not promoted — e.g. a bootstrap role still pending) · `admin` (admin/chair now; `used_at` = joined) · `removed` (was promoted, no longer staff / account gone). Unused first, newest first. |
| `add_preapproved_admins(p_emails text[])` | `{added: [{email, promoted}], skipped: [{email, reason}]}` | 1–200 entries; blanks ignored. Each is trimmed + lower-cased (`preapproved_norm_email`); `reason`: `invalid`, `duplicate` (same email earlier in this call), `already_listed` (used or not), `already_admin` (an account with that email is an admin or chair: never stored). An existing **verified participant** is promoted right away (`promoted: true`). Logs `preapproved_admins_added {count, promoted}` (no emails). |
| `remove_preapproved_admin(p_email text)` | `boolean` | Normalized; true when a row was deleted. **Never demotes** anyone. Logs `preapproved_admin_removed`. |

### Auto-promotion
- **`preapproved_promote(user) → boolean`** (internal; revoked from everyone). Promotes only when: role is `participant` (never touches admins or chairs, never demotes), `email_verified_at` is set (same rule as `set_role` since 0034), no bootstrap role is still held back in `quickstart_pending_roles` (that one is given by `mark_email_verified`), and the person's email (`auth.users.email`, else `profiles.email`, lower-case) is on the list **unused**. Then: `role = 'admin'`; the same in-app notice as `set_role` ("You’re now a YACquest admin" / "You can review submissions, award points and run events. Thanks for helping!"); entry marked used; `refresh_prize_race()` (they leave the participant race, like `set_role`). Staff-reward / hero triggers on role changes run as usual.
- **Hook (one place):** trigger **`profiles_preapproved_admin`** — `after update of email_verified_at on profiles`, when it goes from null to a value and the role is `participant`. Every verification path sets that column: `verify_email_token()` (the app's link) and a later Supabase confirmation (`on_auth_user_email_confirmed` on `auth.users.email_confirmed_at`) both go through `mark_email_verified()`; the 0034 backfill updates the same column. A failure is caught and logged as a warning (verification is never blocked). The quick-start auto-confirm inside sign-up does not verify (0034), so signing up alone never promotes.
- **Already verified when added:** `add_preapproved_admins()` calls `preapproved_promote()` directly.
- **Log:** `audit_profiles_role()` (copy of 0004) — when the change comes from the promotion (transaction-local setting `yacquest.role_reason = 'pre-approved'`), the `role_changed` row has **actor System** (`actor_id` null) and `details {from: 'participant', to: 'admin', reason: 'pre-approved'}`; one row per promotion. Every other role change is logged as before (actor = signed-in caller). Activity log text: "{name} became an admin (pre-approved, email confirmed)".

### App
Admin → **Team** (chair-only page, so admins never see the card): **Pre-approved admins** card — helper line "They become admins automatically as soon as they sign up and confirm their email.", a textarea (one per line, or commas/semicolons/spaces; "Name <email>" and `mailto:` understood: `parseEmailList()` in `src/lib/preapproved.ts`), **Add**, a result line ("3 added (1 already signed up, now an admin) · 1 already on the list · 1 already an admin · 1 invalid"), and the list with a status chip ("Waiting for sign-up" · "Signed up · needs to confirm email" · "Admin ✓ (joined Nov 27, 2026)") and **Remove** per row. API: `listPreapprovedAdmins()`, `addPreapprovedAdmins(emails)`, `removePreapprovedAdmin(email)` (live + mock; the mock promotes inside `verifyEmail`). Tests: `src/__tests__/preapproved0040.test.ts`, DB section "0040" in `supabase/tests/tests.sql`.

### Same release, app only: compact Collection
Wardrobe → ⭐ Collection is grouped by date (`src/lib/collectionBuckets.ts`, tests `src/__tests__/collectionBuckets.test.ts`): **Open now** (open windows + a live limited series, soonest-closing first, cards with a "Closes in N days" chip), **Opening soon** (opens within 30 days, or a teased series; rows with "Opens in N days" + thumbnails), **Coming later this year** and **Past · returns next year** (collapsed header rows with a count and thumbnails; a season runs Jul 1 → Jun 30, New York dates). Rows expand one at a time (items + About). Section/row state lives in `sessionStorage` (`yacquest-collection-ui`). Deep links: `/prize?tab=wardrobe&cat=collection&holiday=<id>` or `&set=<outfit set>` open and expand that group; seasonal notifications and the Home "outfit is here" chip use them; NEW items expand their group. Owned seasonal/limited items also appear in the Hats / Jewelry / Backgrounds tabs (marked "★ Collection"). No database change.

## 0041 — Seasonal items wearable only during their holiday; edition stars

Additive (no downtime): two new tables, new internal functions, and `equip_look`, `claim_seasonal_for`, `claim_seasonal_items`, `enqueue_weekly_report_if_due` re-created with the same signatures. Run AFTER 0040; safe to re-run. **No Edge Function changes.** The app that's live before the new build keeps working: `equip_look` refuses out-of-window seasonal items with a friendly message, and the daily clean-up takes stale ones off.

### Rule
Seasonal holiday items (`cosmetics.rule_type = 'seasonal'`) can be **worn only while their holiday's window is open** on the America/New_York date (`seasonal_active()`, the same windows as claiming). They stay owned (`seasonal_unlocks` and `unlocks_for()` unchanged). Limited event outfits (`rule_type = 'event'`, 0033), regular and staff items: unchanged.

### Functions
| function | access | notes |
|---|---|---|
| `season_of(date) → text` | internal | Jul 1 – Jun 30: `2026-12-10` → `'2026-27'` (same as `seasonOf()` in `src/lib/seasonal.ts`). |
| `seasonal_item_wearable(item, at) → boolean` | internal | false only for a seasonal item whose holiday has no window open on `at`'s New York date. |
| `seasonal_wear_message(item, at) → text` | internal | "Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!" (next window, else the latest). Mirrors `outOfSeasonMessage()`. |
| `equip_look(hat, accessory, background)` | authenticated | Copy of 0028 + after the `locked` check: seasonal item out of its window → error **`out_of_season`** with that message. |
| `claim_seasonal_for(user, at)` | internal | Copy of 0035 + one `seasonal_collections` row per open item for `season_of(at)` (even when already owned; no extra notification). Notification body: "Free in Prize → Wardrobe → Collection while it lasts. Yours to keep in your Collection, wearable every year during the holiday. Tap “About this item” to learn what it celebrates." |
| `claim_seasonal_items() → {claimed, active, seasons}` | authenticated | `seasons`: `{item_id: ['2026-27', …]}` for owned seasonal items (oldest first). Older servers omit it; the app treats that as no stars. |
| `clear_closed_seasonal_looks(at, force) → {cleared} / {skipped: 'ran_today'}` | internal | Once per New York day (`seasonal_cleanup_runs`, kept 90 days): sets `profiles.hat/accessory/background` to null where they hold a closed seasonal item. Never touches other items; notifies nobody. |
| `enqueue_weekly_report_if_due()` | service_role / pg_cron | Copy of 0037 + step **0e**: the clean-up, in its own exception block (a failure is a warning, never blocks emails). |

### Tables
- **`seasonal_collections`** (`user_id` → profiles on delete cascade, `item_id`, `season` `'YYYY-YY'`, `collected_at`; PK `(user_id, item_id, season)`). RLS on, no grants to anon/authenticated. Back-filled from `seasonal_unlocks` (season of `unlocked_at` in New York).
- **`seasonal_cleanup_runs`** (`day date` PK, `ran_at`, `cleared`). RLS on, no grants.

### App
- `wearableNow(itemId, at)` / `wearableLook(look, at)` in `src/lib/seasonal.ts`: `composeLayers()` (every avatar and canvas card) and `Avatar`'s label drop out-of-window seasonal items, so a stale saved outfit never shows them, even between daily clean-ups. `composeLayers(id, look, null)` draws everything (art tests).
- Wardrobe: slot tabs show owned out-of-window seasonal items greyed + "Back Dec 1" (tap → note with the server's sentence); in-window ones "Wear until Dec 31". Collection: closed owned holidays "Yours: wear it again Dec 1 – Dec 31"; Open now "Wear until {date}". The draft never contains out-of-window items.
- **New this year:** optional `newInSeason: '2027-28'` on `CosmeticDef` (client only). `isNewThisYear()` → gold "NEW THIS YEAR" ribbon on tiles + "N new" chip on the holiday row. No current item has it; the browser demo sets the Kwanzaa accessories to 2026–27 via `DEMO_NEW_IN_SEASON` (api/index.ts, demo backend only).
- **Edition stars:** `editionStars()` → "★ 26", "★ 26 ★ 27", max 3 then "★×4" under owned holiday tiles; About sheet: "Collected: 2026–27 · 2027–28" (`collectedText()`).
- Mock mirrors all of it (`seasonalCollections`, `seasonalCleanupDay`, `clearClosedSeasonalLooks` inside the demo's weekly-report tick).
- Tests: `src/__tests__/seasonalWear0041.test.ts`; DB section "0041" in `supabase/tests/tests.sql` (wrap-around windows, equip in/out, clean-up once a day + hook + failure isolation, second-season rows, back-fill by re-running the migration, permissions).
