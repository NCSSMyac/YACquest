/**
 * YACquest API — the real backend (Supabase). Same exports as mock.ts (index.ts checks).
 *
 * The database contract (tables, RLS, RPC names and shapes, error format) is
 * docs/BACKEND.md. Points only ever change through RPCs; this file never writes to
 * tables directly except the `proofs` storage bucket.
 */
import type { Session, User as AuthUser } from '@supabase/supabase-js';
import { CAMPUSES, PRIZE, TIER_POINTS, type CampusId } from '../config';
import { ACTIVITIES, activityById } from '../lib/activities';
import { BADGES, SPECIAL_BADGES } from '../lib/badges';
import { STAFF_BADGES } from '../lib/staffRewards';
import { NAME_NOT_ALLOWED, nameIsClean } from '../lib/nameFilter';
import { getSupabase, siteUrl } from '../lib/supabase';
import { announcementError, claimContactError, cleanSurveyUrl, isEmail, surveyUrlError } from '../lib/validate';
import type {
  PreapprovedAddResult,
  PreapprovedAdmin,
  PreapprovedSkipReason,
  PreapprovedStatus,
  Activity,
  AdminAction,
  AppNotification,
  AvatarId,
  CampusCupRow,
  ClaimContact,
  ClaimStatus,
  Dashboard,
  EmailLogRow,
  EmailStatus,
  EmailCampaignStat,
  EmailHistoryRow,
  EmailQueueStatus,
  EmailRecipientRow,
  EmailStats,
  MyEmailStatus,
  EmailHealth,
  EmailHealthReason,
  EmailPrefs,
  UnsubscribeResult,
  LeaderRow,
  LedgerEntry,
  LedgerSource,
  NotificationKind,
  PrizeClaim,
  PrizeStatus,
  PrizeSuggestion,
  ReportSettings,
  Role,
  Submission,
  SubmissionStatus,
  User,
  WeeklyReport,
  YacEvent,
  Announcement,
  AnnouncementAudience,
  AnnouncementEmailCap,
  AnnouncementInput,
  AnnouncementSendResult,
  AudienceCount,
  AudienceEmailReason,
  FeedbackCategory,
  FeedbackItem,
  BadgeProgress,
  Look,
  Shoutout,
  EventAttendee,
  HeroBoard,
  HeroReign,
  StaffRewardRow,
  StaffRewards,
  CouncilMember,
  AdminEventRsvpCounts,
  EventRsvp,
  EventRsvpInfo,
  QuestRecap,
  Streak,
  AdminStats,
  AnnouncementTemplate,
  BulkReviewResult,
  EventCheckin,
  ParticipantExportRow,
  PlayerNote,
  EventFollowupStatus,
  EventPhoto,
  Friend,
  PaceData,
  WrappedData,
  EoyChecklist,
  EoyItemId,
  SeasonalClaim,
  PointsMix,
  EventSurveyInput,
  EventSurveyResults,
  EventSurveyStatus,
  CheckInReward,
  CoffeePass,
  EventPasses,
  EventReward,
  EventRewardInput,
  MyEventRewards,
  RewardCampaign,
  RewardTeaser,
  RewardScoreboard,
  EventRecap,
} from '../types';
import { cleanSurveyText, surveyError } from '../lib/eventSurvey';
import { parseUnsubKind } from '../../supabase/functions/_shared/emailCore';
import { ApiError, emitChange } from './shared';
import { isNetworkErrorMessage, OFFLINE_MESSAGE, reportNetworkFailure, reportNetworkSuccess } from '../lib/online';
import type { BugContext } from '../lib/bugContext';
import type { AdminOverview, AdminUserRow, EventInput, QueueItem, SignupInput, SignupResult, TeamMember } from './shared';

export { subscribe } from './shared';
export type { AdminOverview, AdminUserRow, EventInput, QueueItem, SignupInput, SignupResult, TeamMember } from './shared';

/** False on the real backend. Screens use it to hide demo hints. */
export const isMock: boolean = false;

const sb = () => getSupabase();
const fail = (code: string, message: string): never => {
  throw new ApiError(code, message);
};

// ───────────────────────────── errors ─────────────────────────────

type AnyRow = Record<string, unknown>;

/** RPCs raise `'<code>: <message>'` (docs/BACKEND.md). Everything else becomes a friendly network error. */
function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = (err ?? {}) as { message?: string; code?: string; status?: number };
  const msg = typeof e.message === 'string' ? e.message : '';
  const m = /^([A-Za-z_]+): ([\s\S]+)$/.exec(msg);
  if (m) return new ApiError(m[1], m[2]);
  if (e.code === 'PGRST301' || /jwt expired|invalid jwt/i.test(msg)) return new ApiError('unauthenticated', 'Your session expired. Please log in again.');
  if (e.code === '42501' || /permission denied|row-level security/i.test(msg)) return new ApiError('forbidden', 'You do not have access to that.');
  console.error('[YACquest] backend error', err);
  // 0027: network failures show the offline banner and one friendly message (central error mapper).
  if (isNetworkErrorMessage(msg) || /network/i.test(msg) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    reportNetworkFailure();
    return new ApiError('network', OFFLINE_MESSAGE);
  }
  return new ApiError('network', 'Something went wrong talking to the server. Please try again.');
}

async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  let res;
  try {
    res = await sb().rpc(fn, args);
  } catch (e) {
    throw toApiError(e);
  }
  if (res.error) throw toApiError(res.error);
  reportNetworkSuccess();
  return res.data as T;
}

/** Unwraps a PostgREST `{ data, error }` result. */
function rows<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw toApiError(res.error);
  reportNetworkSuccess();
  return res.data as T;
}

/** Supabase Auth errors → friendly messages. */
function authError(err: unknown, fallbackCode = 'auth'): ApiError {
  const e = (err ?? {}) as { message?: string; code?: string; status?: number };
  const msg = e.message ?? '';
  const code = e.code ?? '';
  if (e.status === 429 || /rate limit|too many/i.test(msg) || code.startsWith('over_')) return new ApiError('rate_limit', 'Too many attempts — wait a minute and try again.');
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return new ApiError('not_verified', 'Please confirm your email first — check your inbox (and spam).');
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return new ApiError('invalid', 'That email and password don’t match.');
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered|already exists/i.test(msg)) return new ApiError('email', 'An account with that email already exists. Try logging in or resetting your password.');
  if (code === 'weak_password' || /password should be|weak password/i.test(msg)) return new ApiError('password', 'That password is too weak. Use at least 8 characters with a mix of letters and numbers.');
  if (code === 'same_password' || /different from the old/i.test(msg)) return new ApiError('password', 'Choose a password that’s different from your old one.');
  if (code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(msg)) return new ApiError('email', 'Enter a valid email.');
  if (code === 'session_not_found' || code === 'session_expired' || /auth session missing/i.test(msg)) return new ApiError('unauthenticated', 'Your link expired. Please request a new one.');
  if (/database error saving new user/i.test(msg) || code === 'unexpected_failure')
    return new ApiError('form', 'We couldn’t create your account. Check your username and friend code and try again.');
  console.error('[YACquest] auth error', err);
  if (isNetworkErrorMessage(msg)) {
    reportNetworkFailure();
    return new ApiError('network', OFFLINE_MESSAGE);
  }
  return new ApiError(fallbackCode, msg || 'Something went wrong. Please try again.');
}

// ───────────────────────────── mappers (snake_case rows → TS types) ─────────────────────────────

/** Reads `row.snake_key` or `row.camelKey` (RPCs that return json may use either). */
function pick<T = unknown>(row: AnyRow, snake: string): T {
  if (row[snake] !== undefined) return row[snake] as T;
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return row[camel] as T;
}
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const opt = (v: unknown): string | undefined => (v === null || v === undefined || v === '' ? undefined : String(v));
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

const PROFILE_COLS = 'id, handle, display_name, email, campus, role, avatar, friend_code, referred_by, email_opt_in, points, created_at, hat, accessory, background';

/** hat/accessory/background columns → Look (undefined when nothing is equipped). */
function toLook(r: AnyRow): Look | undefined {
  const look: Look = {};
  const hat = opt(pick(r, 'hat'));
  const accessory = opt(pick(r, 'accessory'));
  const background = opt(pick(r, 'background'));
  if (hat) look.hat = hat;
  if (accessory) look.accessory = accessory;
  if (background) look.background = background;
  return hat || accessory || background ? look : undefined;
}

/** 0039: profiles.email_announcements / email_events / email_wrapped (or the same keys in camelCase). */
function toPrefs(r: AnyRow): EmailPrefs {
  return {
    announcements: pick(r, 'email_announcements') !== false && r.announcements !== false,
    events: pick(r, 'email_events') !== false && r.events !== false,
    wrapped: pick(r, 'email_wrapped') !== false && r.wrapped !== false,
  };
}

function toUser(r: AnyRow, authConfirmed?: boolean): User {
  // 0034: the app's own confirmation (profiles.email_verified_at); older servers: Supabase's flag.
  const has0034 = 'email_verified_at' in r;
  const emailVerifiedAt = has0034 ? opt(r.email_verified_at) ?? null : undefined;
  const emailVerified = has0034 ? emailVerifiedAt !== null : authConfirmed;
  return {
    id: str(r.id),
    handle: str(pick(r, 'handle')),
    displayName: str(pick(r, 'display_name')),
    email: str(pick(r, 'email')),
    campus: pick<CampusId>(r, 'campus'),
    role: pick<Role>(r, 'role'),
    avatar: pick<AvatarId>(r, 'avatar'),
    friendCode: str(pick(r, 'friend_code')),
    referredBy: opt(pick(r, 'referred_by')),
    createdAt: str(pick(r, 'created_at')),
    emailOptIn: pick(r, 'email_opt_in') !== false,
    // 0039: the three email choices (only when the row has the columns)
    ...('email_announcements' in r ? { emailPrefs: toPrefs(r) } : {}),
    emailVerified,
    ...(has0034 ? { emailVerifiedAt } : {}),
    look: toLook(r),
    // 0026: only when the row has the columns (undefined = server without 0026 → the app falls back to this device).
    ...('tour_done_at' in r ? { tourDoneAt: opt(r.tour_done_at) ?? null } : {}),
    ...('photo_wall_opt_out' in r ? { photoWallOptOut: r.photo_wall_opt_out === true } : {}),
  };
}

const EVENT_COLS = 'id, title, campus, cross_campus, kind, location, starts_at, ends_at, check_in_grace_minutes, activity_id, attendee_count';

function toEvent(r: AnyRow): YacEvent {
  const password = opt(pick(r, 'password'));
  return {
    id: str(r.id),
    title: str(r.title),
    campus: pick<YacEvent['campus']>(r, 'campus'),
    crossCampus: Boolean(pick(r, 'cross_campus')),
    kind: pick<YacEvent['kind']>(r, 'kind'),
    location: str(r.location),
    startsAt: str(pick(r, 'starts_at')),
    endsAt: str(pick(r, 'ends_at')),
    checkInGraceMinutes: num(pick(r, 'check_in_grace_minutes')),
    activityId: str(pick(r, 'activity_id')),
    attendeeCount: num(pick(r, 'attendee_count')),
    ...(password !== undefined ? { password } : {}),
  };
}

const SUBMISSION_COLS = 'id, user_id, activity_id, event_id, image_path, note, status, reviewer_id, review_reason, created_at, reviewed_at';

function toSubmission(r: AnyRow, imageUrl = ''): Submission {
  return {
    id: str(r.id),
    userId: str(pick(r, 'user_id')),
    activityId: str(pick(r, 'activity_id')),
    eventId: opt(pick(r, 'event_id')),
    imageUrl,
    note: str(r.note),
    status: pick<SubmissionStatus>(r, 'status'),
    reviewerId: opt(pick(r, 'reviewer_id')),
    reviewReason: opt(pick(r, 'review_reason')),
    createdAt: str(pick(r, 'created_at')),
    reviewedAt: opt(pick(r, 'reviewed_at')),
  };
}

const LEDGER_COLS = 'id, user_id, amount, source, activity_id, ref_id, reason, created_by, created_at';

function toLedger(r: AnyRow): LedgerEntry {
  return {
    id: str(r.id),
    userId: str(pick(r, 'user_id')),
    amount: num(r.amount),
    source: pick<LedgerSource>(r, 'source'),
    activityId: opt(pick(r, 'activity_id')),
    refId: opt(pick(r, 'ref_id')),
    reason: str(r.reason),
    createdBy: opt(pick(r, 'created_by')),
    createdAt: str(pick(r, 'created_at')),
  };
}

function toContact(v: unknown): ClaimContact | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const c = v as AnyRow;
  return {
    fullName: str(pick(c, 'full_name')),
    email: str(c.email),
    phone: str(c.phone),
    address: str(c.address),
    preference: opt(c.preference),
    notes: opt(c.notes),
  };
}

function toClaim(r: AnyRow): PrizeClaim {
  const contact = toContact(pick(r, 'contact'));
  return {
    spot: num(r.spot),
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    campus: pick<CampusId>(r, 'campus'),
    qualifiedAt: str(pick(r, 'qualified_at')),
    status: pick<ClaimStatus>(r, 'status'),
    reference: opt(r.reference),
    contact,
    fulfilledAt: opt(pick(r, 'fulfilled_at')),
    revokedAt: opt(pick(r, 'revoked_at')),
    revokeReason: opt(pick(r, 'revoke_reason')),
  };
}

function toNotification(r: AnyRow): AppNotification {
  return {
    id: str(r.id),
    userId: str(pick(r, 'user_id')),
    kind: pick<NotificationKind>(r, 'kind'),
    title: str(r.title),
    body: str(r.body),
    read: Boolean(r.read),
    createdAt: str(pick(r, 'created_at')),
  };
}

function toLeader(r: AnyRow): LeaderRow {
  return {
    rank: num(r.rank),
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    campus: pick<CampusId>(r, 'campus'),
    avatar: pick<AvatarId>(r, 'avatar'),
    points: num(r.points),
    look: toLook(r),
  };
}

function toPrize(r: AnyRow | null): PrizeStatus {
  const p = r ?? {};
  const claims = (pick<AnyRow[] | null>(p, 'claims') ?? []).map(toClaim);
  return { goal: num(p.goal), total: num(p.total), remaining: num(p.remaining), claims };
}

/** RPCs returning one json object may come back as an object or a 1-row array. */
const one = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);

// ───────────────────────────── session + caches ─────────────────────────────

let me: User | null = null;
let unread = 0;
let cycleCache: { id: string; endsAt: string; at: number } | null = null;

function setUnread(n: number) {
  if (n !== unread) {
    unread = n;
    emitChange();
  }
}

async function session(): Promise<Session | null> {
  const { data } = await sb().auth.getSession();
  return data.session;
}

async function uid(): Promise<string> {
  const s = await session();
  if (!s) return fail('unauthenticated', 'Please log in again.');
  return s.user.id;
}

/** 0026 profile columns. Read separately-tolerant: a server without 0026 just doesn't return them. */
const PROFILE_COLS_0026: string = `${PROFILE_COLS}, tour_done_at, photo_wall_opt_out`;
/** 0034: + email_verified_at (the app's own email confirmation). */
const PROFILE_COLS_0034: string = `${PROFILE_COLS_0026}, email_verified_at`;
/** 0039: + the three email choices. */
const PROFILE_COLS_0039: string = `${PROFILE_COLS_0034}, email_announcements, email_events, email_wrapped`;
let has0026Cols = true;
let has0034Cols = true;
let has0039Cols = true;

async function loadProfile(authUser: AuthUser): Promise<User | null> {
  const missing = (e: { code?: string; message: string }) => /tour_done_at|photo_wall_opt_out|email_verified_at|email_announcements|email_events|email_wrapped|42703/.test(`${e.code} ${e.message}`);
  const colsNow = () =>
    has0039Cols && has0034Cols && has0026Cols ? PROFILE_COLS_0039 : has0034Cols && has0026Cols ? PROFILE_COLS_0034 : has0026Cols ? PROFILE_COLS_0026 : PROFILE_COLS;
  let res = await sb().from('profiles').select(colsNow()).eq('id', authUser.id).maybeSingle();
  if (res.error && has0039Cols && missing(res.error as { code?: string; message: string })) {
    has0039Cols = false;
    res = await sb().from('profiles').select(colsNow()).eq('id', authUser.id).maybeSingle();
  }
  if (res.error && has0034Cols && missing(res.error as { code?: string; message: string })) {
    has0034Cols = false;
    res = await sb().from('profiles').select(colsNow()).eq('id', authUser.id).maybeSingle();
  }
  if (res.error && has0026Cols && missing(res.error as { code?: string; message: string })) {
    has0026Cols = false;
    res = await sb().from('profiles').select(PROFILE_COLS).eq('id', authUser.id).maybeSingle();
  }
  const row = rows(res) as unknown as AnyRow | null;
  me = row ? toUser(row, Boolean(authUser.email_confirmed_at)) : null;
  return me;
}

async function requireMe(): Promise<User> {
  if (me) return me;
  const s = await session();
  const u = s ? await loadProfile(s.user) : null;
  if (!u) return fail('unauthenticated', 'Please log in again.');
  return u;
}

async function refreshUnread(): Promise<void> {
  const s = await session();
  if (!s) return setUnread(0);
  const res = await sb().from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', s.user.id).eq('read', false);
  if (!res.error) setUnread(res.count ?? 0);
}

async function activeCycle(): Promise<{ id: string; endsAt: string }> {
  if (cycleCache && Date.now() - cycleCache.at < 5 * 60_000) return cycleCache;
  const row = rows(await sb().from('cycles').select('id, ends_at').eq('is_active', true).maybeSingle()) as AnyRow | null;
  if (!row) return fail('no_cycle', 'There is no active cycle right now.');
  cycleCache = { id: str(row.id), endsAt: str(row.ends_at), at: Date.now() };
  return cycleCache;
}

/** One batch call to sign many proof images (1 hour). Missing paths map to ''. */
async function signedUrls(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (!unique.length) return out;
  const { data, error } = await sb().storage.from('proofs').createSignedUrls(unique, 3600);
  if (error) {
    console.error('[YACquest] signing proof images failed', error);
    return out;
  }
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}

// Keep the badge fresh when someone comes back to the tab (cheaper than realtime for ~300 users).
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && me) void refreshUnread().catch(() => {});
  });
}

// ───────────────────────────── auth ─────────────────────────────

export async function currentUser(): Promise<User | null> {
  try {
    const s = await session();
    if (!s) return (me = null);
    const u = await loadProfile(s.user);
    if (u) void refreshUnread().catch(() => {});
    return u;
  } catch (e) {
    console.error('[YACquest] could not restore session', e);
    return null;
  }
}

const authListeners = new Set<(user: User | null) => void>();
let authSubscribed = false;
let lastAuthUid: string | null | undefined;

function notifyAuth(user: User | null) {
  authListeners.forEach((fn) => fn(user));
}

/** Notifies when someone logs in or out (including via email links). Returns an unsubscribe function. */
export function onAuthChange(cb: (user: User | null) => void): () => void {
  authListeners.add(cb);
  if (!authSubscribed) {
    authSubscribed = true;
    sb().auth.onAuthStateChange((event, s) => {
      const id = s?.user.id ?? null;
      // Token refreshes don't change who is logged in.
      if (event === 'TOKEN_REFRESHED' && id === lastAuthUid) return;
      lastAuthUid = id;
      // Don't call Supabase inside this callback (it can deadlock the auth lock) — defer.
      setTimeout(async () => {
        if (!s) {
          me = null;
          unread = 0;
          notifyAuth(null);
          emitChange();
          return;
        }
        try {
          const u = await loadProfile(s.user);
          notifyAuth(u);
          void refreshUnread().catch(() => {});
          emitChange();
        } catch (e) {
          console.error('[YACquest] could not load profile', e);
        }
      }, 0);
    });
  }
  return () => {
    authListeners.delete(cb);
  };
}

export async function login(handleOrEmail: string, password: string): Promise<User> {
  const email = handleOrEmail.trim();
  if (!email || !password) fail('invalid', 'Enter your email and password.');
  if (!email.includes('@')) fail('invalid', 'Log in with your email address.');
  const { data, error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw authError(error, 'invalid');
  const u = await loadProfile(data.user);
  if (!u) return fail('profile', 'We couldn’t find your player profile. Contact a YACquest Chair.');
  void refreshUnread().catch(() => {});
  emitChange();
  return u;
}

export async function logout(): Promise<void> {
  try {
    await sb().auth.signOut();
  } catch (e) {
    console.error('[YACquest] sign out failed', e);
  }
  me = null;
  unread = 0;
  emitChange();
}

export async function signup(input: SignupInput): Promise<SignupResult> {
  if (!input.acceptedRules) fail('rules', 'Please read and accept the rules.');
  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(input.handle)) fail('handle', 'Username: 3–20 letters, numbers, dots or underscores.');
  if (input.displayName.trim().length < 2 || input.displayName.length > 24) fail('displayName', 'Display name: 2–24 characters.');
  if (!nameIsClean(input.handle)) fail('handle', NAME_NOT_ALLOWED);
  if (!nameIsClean(input.displayName)) fail('displayName', NAME_NOT_ALLOWED);
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) fail('email', 'Enter a valid email.');
  if (input.password.length < 8) fail('password', 'Password must be at least 8 characters.');
  if (!CAMPUSES.some((c) => c.id === input.campus)) fail('campus', 'Pick your campus.');

  const friendCode = input.friendCode?.trim().toUpperCase() || undefined;
  const [handleOk, codeOk] = await Promise.all([
    rpc<boolean>('handle_available', { p_handle: input.handle }),
    friendCode ? rpc<boolean>('friend_code_exists', { p_code: friendCode }) : Promise.resolve(true),
  ]);
  if (!handleOk) fail('handle', 'That username is taken.');
  if (!codeOk) fail('friendCode', 'We couldn’t find that friend code.');

  const { data, error } = await sb().auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      emailRedirectTo: siteUrl() + '?confirmed=1',
      data: { handle: input.handle, display_name: input.displayName.trim(), campus: input.campus, avatar: input.avatar, friend_code: friendCode ?? null, email_opt_in: input.emailOptIn ?? true },
    },
  });
  if (error) throw authError(error, 'form');
  // With "Confirm email" on, an already-registered email comes back as a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
    fail('email', 'An account with that email already exists. Try logging in or resetting your password.');
  if (!data.session || !data.user) return { user: null, needsEmailConfirmation: true };
  const u = await loadProfile(data.user);
  emitChange();
  return { user: u, needsEmailConfirmation: !u };
}

export async function resendConfirmation(email: string): Promise<void> {
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) fail('email', 'Enter a valid email.');
  const { error } = await sb().auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: siteUrl() + '?confirmed=1' } });
  if (error) throw authError(error, 'resend');
}

/** Called after the user follows a password-reset link (which logs them in). */
export async function updatePassword(newPassword: string): Promise<void> {
  if (newPassword.length < 8) fail('password', 'Password must be at least 8 characters.');
  const { error } = await sb().auth.updateUser({ password: newPassword });
  if (error) throw authError(error, 'password');
}

/** Always resolves for unknown emails, so the form never reveals whether an account exists. */
export async function requestPasswordReset(email: string): Promise<void> {
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) fail('email', 'Enter a valid email.');
  const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl() + '?reset=1' });
  if (error) {
    const e = authError(error);
    if (e.code === 'rate_limit' || e.code === 'network') throw e;
    // anything else (e.g. user not found) is swallowed on purpose
  }
}

export async function updateProfile(patch: Partial<Pick<User, 'displayName' | 'avatar' | 'emailOptIn'>>): Promise<User> {
  if (patch.displayName !== undefined && (patch.displayName.trim().length < 2 || patch.displayName.length > 24))
    fail('displayName', 'Display name: 2–24 characters.');
  if (patch.displayName !== undefined && !nameIsClean(patch.displayName)) fail('displayName', NAME_NOT_ALLOWED);
  const s = await session();
  const row = one(
    await rpc<AnyRow | AnyRow[]>('update_profile', {
      p_display_name: patch.displayName?.trim() ?? null,
      p_avatar: patch.avatar ?? null,
      p_email_opt_in: patch.emailOptIn ?? null,
    }),
  );
  const prev = me;
  me = row ? toUser(row, Boolean(s?.user.email_confirmed_at)) : await requireMe();
  // Older update_profile versions don't return the look columns: keep what we had.
  if (row && !('hat' in row) && !('accessory' in row) && !('background' in row)) me = { ...me, look: prev?.look };
  // update_profile doesn't return the 0026 columns: keep what we had.
  if (prev && prev.id === me.id) me = { ...me, tourDoneAt: me.tourDoneAt === undefined ? prev.tourDoneAt : me.tourDoneAt, photoWallOptOut: me.photoWallOptOut ?? prev.photoWallOptOut };
  // 0039: the single switch sets all three choices (the database keeps them in step); other edits keep them.
  if (prev && prev.id === me.id && !me.emailPrefs && prev.emailPrefs)
    me = { ...me, emailPrefs: patch.emailOptIn !== undefined ? { announcements: me.emailOptIn, events: me.emailOptIn, wrapped: me.emailOptIn } : prev.emailPrefs };
  notifyAuth(me);
  emitChange();
  return me;
}

/** 0039 set_my_email_prefs: the person's own email choices (Me → Settings). Omitted keys stay as they are. */
export async function setEmailPrefs(patch: Partial<EmailPrefs>): Promise<User> {
  const r = (one(await rpc<AnyRow | AnyRow[]>('set_my_email_prefs', {
    p_announcements: patch.announcements ?? null,
    p_events: patch.events ?? null,
    p_wrapped: patch.wrapped ?? null,
  })) ?? {}) as AnyRow;
  const cur = await requireMe();
  const prefs = toPrefs(r);
  me = { ...cur, emailPrefs: prefs, emailOptIn: pick(r, 'optIn') !== false };
  notifyAuth(me);
  emitChange();
  return me;
}

// ───────────────────────────── participant ─────────────────────────────

export async function getDashboard(): Promise<Dashboard> {
  const s = await session();
  if (!s) return fail('unauthenticated', 'Please log in again.');
  const userId = s.user.id;
  const cycle = await activeCycle();
  const [user, stats, prize, claimRows, subRows, ledgerRows, msgRows, streak] = await Promise.all([
    loadProfile(s.user),
    rpc<AnyRow | AnyRow[]>('dashboard_stats').then(one),
    rpc<AnyRow | AnyRow[]>('prize_status').then(one),
    sb().from('prize_claims').select('*').eq('user_id', userId).eq('cycle_id', cycle.id).neq('status', 'revoked').limit(1).then(rows),
    sb().from('submissions').select(SUBMISSION_COLS).eq('user_id', userId).order('created_at', { ascending: false }).limit(5).then(rows),
    sb().from('ledger').select(LEDGER_COLS).eq('user_id', userId).eq('cycle_id', cycle.id).order('created_at', { ascending: false }).limit(8).then(rows),
    sb().from('notifications').select('id, user_id, kind, title, body, read, created_at').eq('user_id', userId).eq('kind', 'announcement').order('created_at', { ascending: false }).limit(3).then(rows),
    myStreak(),
  ]);
  if (!user) return fail('unauthenticated', 'Please log in again.');
  const st = stats ?? {};
  const unreadCount = num(pick(st, 'unread_count'));
  setUnread(unreadCount);
  const claim = (claimRows as AnyRow[] | null)?.[0];
  return {
    user,
    points: num(st.points),
    rankOverall: num(pick(st, 'rank_overall')),
    rankCampus: num(pick(st, 'rank_campus')),
    participants: num(st.participants),
    prize: toPrize(prize),
    myClaim: claim ? toClaim(claim) : undefined,
    // The home screen doesn't show proof images, so we skip signing them here.
    recentSubmissions: ((subRows as AnyRow[]) ?? []).map((r) => toSubmission(r)),
    recentLedger: ((ledgerRows as AnyRow[]) ?? []).map(toLedger),
    unreadCount,
    messages: ((msgRows as AnyRow[]) ?? []).map(toNotification),
    daysLeft: Math.max(0, Math.ceil((new Date(cycle.endsAt).getTime() - Date.now()) / 86_400_000)),
    referralsUsed: num(pick(st, 'referrals_used')),
    streak,
  };
}

export async function listActivities(): Promise<Activity[]> {
  return ACTIVITIES;
}

export async function listEvents(scope: 'upcoming' | 'past' | 'all' = 'all'): Promise<(YacEvent & { checkedIn: boolean; surveyDone?: boolean } & EventRsvpInfo)[]> {
  const user = await requireMe();
  const cycle = await activeCycle();
  const evRows = rows(await sb().from('events').select(EVENT_COLS).eq('cycle_id', cycle.id).order('starts_at', { ascending: true }).limit(500)) as AnyRow[];
  const t = Date.now();
  const events = (evRows ?? [])
    .map(toEvent)
    .filter((e) => {
      const closes = new Date(e.endsAt).getTime() + e.checkInGraceMinutes * 60_000;
      if (scope === 'upcoming') return closes >= t;
      if (scope === 'past') return closes < t;
      return true;
    });
  if (scope === 'past') events.reverse();
  if (!events.length) return [];
  const ids = events.map((e) => e.id);
  const isAdmin = user.role === 'admin' || user.role === 'chair';
  const [checkins, secrets, rsvps, surveyed, rewards] = await Promise.all([
    sb().from('ledger').select('ref_id').eq('user_id', user.id).eq('source', 'checkin').in('ref_id', ids).then(rows),
    isAdmin ? sb().from('event_secrets').select('event_id, password').in('event_id', ids).then(rows) : Promise.resolve([] as AnyRow[]),
    rsvpSummary(),
    // 0030: my in-app survey answers (RLS: own rows only). null = server without 0030 → no Rate buttons.
    scope === 'upcoming'
      ? Promise.resolve(null)
      : sb().from('event_surveys').select('event_id').eq('user_id', user.id).in('event_id', ids)
          .then((r) => (r.error ? null : new Set(((r.data as AnyRow[] | null) ?? []).map((x) => str(x.event_id)))), () => null),
    // 0033: special reward events (public part only). Nothing if the server doesn't have 0033 yet.
    rpc<AnyRow[] | null>('event_rewards_public').catch(() => null),
  ]);
  // 0034: campaign labels (emoji, pass name) for the special events. None on a server without 0034.
  const campaigns = rewards?.length ? await listRewardCampaigns().catch(() => []) : [];
  const rewardOf = new Map((rewards ?? []).map((r) => [str(pick(r, 'event_id')), toReward(r, campaigns)]));
  const attended = new Set(((checkins as AnyRow[]) ?? []).map((r) => str(r.ref_id)));
  const pw = new Map(((secrets as AnyRow[]) ?? []).map((r) => [str(r.event_id), str(r.password)]));
  // Participants never receive passwords (RLS on event_secrets enforces this too).
  return events.map((e) => ({
    ...e,
    ...(isAdmin && pw.has(e.id) ? { password: pw.get(e.id) } : {}),
    checkedIn: attended.has(e.id),
    goingCount: rsvps.get(e.id)?.goingCount ?? 0,
    myRsvp: rsvps.get(e.id)?.myRsvp ?? false,
    ...(surveyed ? { surveyDone: surveyed.has(e.id) } : {}),
    ...(rewardOf.has(e.id) ? { reward: rewardOf.get(e.id) } : {}),
  }));
}

// ───────────────────────────── 0022: RSVPs + streaks + quest card ─────────────────────────────

/** event_rsvp_summary() → json [{eventId, goingCount, myRsvp}]. Empty (no RSVP info) if the server doesn't have 0022 yet. */
async function rsvpSummary(): Promise<Map<string, EventRsvpInfo>> {
  try {
    const list = (await rpc<AnyRow[] | null>('event_rsvp_summary')) ?? [];
    return new Map(list.map((r) => [str(pick(r, 'event_id')), { goingCount: num(pick(r, 'going_count')), myRsvp: Boolean(pick(r, 'my_rsvp')) }]));
  } catch {
    return new Map();
  }
}

/** set_rsvp(p_event_id, p_going) → {eventId, going, goingCount}. Errors: `closed` (event started), `not_found`. No points. */
export async function setRsvp(eventId: string, going: boolean): Promise<{ going: boolean; goingCount: number }> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('set_rsvp', { p_event_id: eventId, p_going: going })) ?? {};
  emitChange();
  return { going: Boolean(r.going), goingCount: num(pick(r, 'going_count')) };
}

/** admin_event_rsvps (0022) → who's going, oldest RSVP first. Admins + chairs (participants get `forbidden`). */
export async function adminEventRsvps(eventId: string): Promise<EventRsvp[]> {
  return ((await rpc<AnyRow[]>('admin_event_rsvps', { p_event_id: eventId })) ?? []).map((r) => ({
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    campus: str(r.campus) as CampusId,
    email: str(r.email),
    rsvpAt: str(pick(r, 'rsvp_at')),
    checkedIn: Boolean(pick(r, 'checked_in')),
  }));
}

/** my_streak() (0022) → {current, best, checkedInThisMonth}. Zeros if the server doesn't have 0022 yet. */
export async function myStreak(): Promise<Streak> {
  try {
    const r = one(await rpc<AnyRow | AnyRow[] | null>('my_streak')) ?? {};
    return { current: num(r.current), best: num(r.best), checkedInThisMonth: Boolean(pick(r, 'checked_in_this_month')) };
  } catch {
    return { current: 0, best: 0, checkedInThisMonth: false };
  }
}

/** my_recap() (0022) → the caller's own quest-card stats (ranks for participants, Council badge count for staff). */
export async function myRecap(): Promise<QuestRecap> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('my_recap')) ?? {};
  const optNum = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
  const order = new Map(BADGES.map((b, i) => [b.id, i]));
  const ids = strList(pick(r, 'earned_badge_ids')).filter((id) => order.has(id));
  return {
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    campus: pick<CampusId>(r, 'campus'),
    role: (str(r.role) || 'participant') as Role,
    avatar: (str(r.avatar) || 'yak') as AvatarId,
    look: toLook(r),
    points: num(r.points),
    badgesEarned: ids.length,
    badgeTotal: BADGES.length,
    earnedBadgeIds: ids,
    eventsAttended: num(pick(r, 'events_attended')),
    currentStreak: num(pick(r, 'current_streak')),
    bestStreak: num(pick(r, 'best_streak')),
    monthWins: num(pick(r, 'month_wins')),
    rankOverall: optNum(pick(r, 'rank_overall')),
    rankCampus: optNum(pick(r, 'rank_campus')),
    participants: optNum(r.participants),
    campusParticipants: optNum(pick(r, 'campus_participants')),
    councilBadges: optNum(pick(r, 'council_badges')),
    cycleName: str(pick(r, 'cycle_name')),
    cycleEndsAt: str(pick(r, 'cycle_ends_at')),
  };
}

export async function checkIn(eventId: string, password: string): Promise<{ points: number; activity: Activity; reward?: CheckInReward }> {
  if (!password.trim()) fail('wrong_password', 'Enter the event password.');
  const res = one(await rpc<AnyRow | AnyRow[]>('check_in', { p_event_id: eventId, p_password: password.trim() })) ?? {};
  emitChange();
  const activity = activityById(str(pick(res, 'activity_id'))) ?? activityById('home_event')!;
  // 0033: special reward events add {outfitSet, items, badge?, pass?}; `pass` only for the person who got one.
  const rw = res.reward as AnyRow | null | undefined;
  if (!rw) return { points: num(res.points), activity };
  const pass = pick<AnyRow | null>(rw, 'pass');
  const reward: CheckInReward = {
    outfitSet: str(pick(rw, 'outfit_set')),
    items: strList(rw.items),
    ...(pick(rw, 'already_owned') === true ? { alreadyOwned: true } : {}),
    ...(rw.badge === 'early_bird' ? { badge: 'early_bird' as const } : {}),
    ...(pass ? { pass: toPass(pass) } : {}),
  };
  return { points: num(res.points), activity, reward };
}

// ───────────────────────────── 0033: Brew & Quest (limited reward events) ─────────────────────────────

function toReward(r: AnyRow, campaigns?: RewardCampaign[] | null): EventReward {
  const outfitSet = str(pick(r, 'outfit_set'));
  const c = campaigns?.find((x) => x.outfitSet === outfitSet);
  return {
    itemLabel: str(pick(r, 'item_label')),
    limit: num(pick(r, 'limit_count') ?? r.limit),
    venue: str(r.venue),
    outfitSet,
    message: str(r.message),
    ...(c ? { emoji: c.emoji, passName: c.passName, campaignName: c.name } : {}),
  };
}

function toRewardCampaign(r: AnyRow): RewardCampaign {
  return {
    id: str(r.id),
    name: str(r.name),
    itemLabel: str(pick(r, 'item_label')),
    passName: str(pick(r, 'pass_name')),
    emoji: str(r.emoji),
    outfitSet: str(pick(r, 'outfit_set')),
    message: str(r.message),
    ...(opt(pick(r, 'updated_at')) ? { updatedAt: str(pick(r, 'updated_at')) } : {}),
  };
}

/** 0034 reward_campaigns_list(). Empty on a server without 0034 (the app falls back to Brew & Quest labels). */
export async function listRewardCampaigns(): Promise<RewardCampaign[]> {
  try {
    return ((await rpc<AnyRow[] | null>('reward_campaigns_list')) ?? []).map(toRewardCampaign);
  } catch (e) {
    if (e instanceof ApiError && /reward_campaigns_list|function|PGRST202/i.test(e.message)) return [];
    throw e;
  }
}

export async function saveRewardCampaign(input: Omit<RewardCampaign, 'id' | 'updatedAt'> & { id?: string }): Promise<RewardCampaign> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('save_reward_campaign', { p: { ...input } }));
  emitChange();
  return toRewardCampaign(r ?? {});
}

export async function deleteRewardCampaign(id: string): Promise<void> {
  await rpc('delete_reward_campaign', { p_id: id });
  emitChange();
}

function toPass(p: AnyRow): CoffeePass {
  const usedBy = opt(pick(p, 'used_by'));
  return {
    eventId: str(pick(p, 'event_id')),
    eventTitle: str(pick(p, 'event_title')),
    campus: (str(p.campus) || 'all') as CoffeePass['campus'],
    passNo: num(pick(p, 'pass_no')),
    limit: num(p.limit),
    venue: str(p.venue),
    item: str(p.item),
    ...(opt(pick(p, 'secret_word')) ? { secretWord: str(pick(p, 'secret_word')) } : {}),
    checkedInAt: str(pick(p, 'checked_in_at')),
    validUntil: str(pick(p, 'valid_until')),
    ...(opt(pick(p, 'used_at')) ? { usedAt: str(pick(p, 'used_at')) } : {}),
    ...(usedBy === 'self' || usedBy === 'staff' ? { usedBy } : {}),
    // 0034: campaign labels
    ...(opt(pick(p, 'outfit_set')) ? { outfitSet: str(pick(p, 'outfit_set')) } : {}),
    ...(opt(pick(p, 'pass_name')) ? { passName: str(pick(p, 'pass_name')) } : {}),
    ...(opt(p.emoji) ? { emoji: str(p.emoji) } : {}),
  };
}

/** my_event_rewards(): unseen outfit items + my passes. Empty on a server without 0033. */
export async function myEventRewards(): Promise<MyEventRewards> {
  let r: AnyRow | null;
  try {
    r = one(await rpc<AnyRow | AnyRow[] | null>('my_event_rewards'));
  } catch (e) {
    if (e instanceof ApiError && /function|schema cache|does not exist/i.test(e.message)) return { unseen: [], passes: [] };
    throw e;
  }
  return { unseen: strList(r?.unseen), passes: ((r?.passes as AnyRow[] | null) ?? []).map(toPass) };
}

export async function markEventUnlocksSeen(): Promise<number> {
  const n = await rpc<number | null>('mark_event_unlocks_seen');
  emitChange();
  return num(n);
}

export async function markPassUsed(eventId: string): Promise<{ usedAt: string; usedBy: 'self' | 'staff' }> {
  const r = one(await rpc<AnyRow | AnyRow[]>('mark_my_pass_used', { p_event_id: eventId })) ?? {};
  emitChange();
  return { usedAt: str(pick(r, 'used_at')), usedBy: str(pick(r, 'used_by')) === 'staff' ? 'staff' : 'self' };
}

export async function adminEventPasses(eventId: string): Promise<EventPasses> {
  const r = one(await rpc<AnyRow | AnyRow[]>('admin_event_passes', { p_event_id: eventId })) ?? {};
  return {
    eventId: str(pick(r, 'event_id')),
    limit: num(r.limit),
    issued: num(r.issued),
    used: num(r.used),
    itemLabel: str(pick(r, 'item_label')),
    venue: str(r.venue),
    secretWord: str(pick(r, 'secret_word')),
    outfitSet: str(pick(r, 'outfit_set')),
    passes: ((r.passes as AnyRow[] | null) ?? []).map((p) => {
      const usedBy = opt(pick(p, 'used_by'));
      return {
        passNo: num(pick(p, 'pass_no')),
        userId: str(pick(p, 'user_id')),
        displayName: str(pick(p, 'display_name')),
        handle: str(p.handle),
        campus: str(p.campus) as CampusId,
        createdAt: str(pick(p, 'created_at')),
        validUntil: str(pick(p, 'valid_until')),
        ...(opt(pick(p, 'used_at')) ? { usedAt: str(pick(p, 'used_at')) } : {}),
        ...(usedBy === 'self' || usedBy === 'staff' ? { usedBy } : {}),
      };
    }),
  };
}

export async function adminMarkPassUsed(eventId: string, userId: string, used = true): Promise<void> {
  await rpc('admin_mark_pass_used', { p_event_id: eventId, p_user_id: userId, p_used: used });
  emitChange();
}

/** set_event_reward: object = set, null = remove (refused once passes went out), undefined = leave as is. */
async function saveReward(eventId: string, reward: EventRewardInput | null | undefined) {
  if (reward === undefined) return;
  await rpc('set_event_reward', {
    p_event_id: eventId,
    p_reward: reward
      ? { itemLabel: reward.itemLabel, limit: reward.limit, venue: reward.venue, secretWord: reward.secretWord ?? '', outfitSet: reward.outfitSet, message: reward.message }
      : null,
  });
}

export async function canSubmit(activityId: string, eventId?: string): Promise<string | null> {
  const reason = await rpc<string | null>('can_submit', { p_activity_id: activityId, p_event_id: eventId ?? null });
  return reason || null;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const mime = /^data:([^;,]+)/.exec(header)?.[1] ?? 'image/jpeg';
  const payload = dataUrl.slice(comma + 1);
  if (header.includes(';base64')) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(payload)], { type: mime });
}

export async function submitProof(input: { activityId: string; eventId?: string; imageDataUrl: string; note: string; shareOnWall?: boolean }): Promise<Submission> {
  if (!input.imageDataUrl.startsWith('data:image/')) fail('file_type', 'Unsupported file. Please upload a JPG, PNG or WebP image.');
  if (input.note.length > 280) fail('note', 'Keep the note under 280 characters.');
  const userId = await uid();
  const blocked = await canSubmit(input.activityId, input.eventId);
  if (blocked) fail('limit', blocked);

  const blob = dataUrlToBlob(input.imageDataUrl);
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const up = await sb().storage.from('proofs').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (up.error) {
    console.error('[YACquest] upload failed', up.error);
    if (/size|too large|payload/i.test(up.error.message)) fail('file_size', 'That image is too big (max 5 MB).');
    if (/mime|type/i.test(up.error.message)) fail('file_type', 'Unsupported file. Please upload a JPG, PNG or WebP image.');
    fail('upload', 'The upload didn’t go through. Check your connection and try again.');
  }
  try {
    const row = one(
      await rpc<AnyRow | AnyRow[]>('submit_proof', {
        p_activity_id: input.activityId,
        p_event_id: input.eventId ?? null,
        p_image_path: path,
        p_note: input.note.trim(),
      }),
    );
    const sub = toSubmission(row ?? {}, input.imageDataUrl);
    // 0026: "Show my photo on the event photo wall" (default off). If this fails (e.g. no 0026 yet) the photo
    // simply stays off the wall — the safe default — and the submission itself still went through.
    if (input.shareOnWall && input.activityId === 'event_photos' && sub.id) {
      try {
        await rpc('set_submission_wall_share', { p_id: sub.id, p_share: true });
        sub.shareOnWall = true;
      } catch (e) {
        console.error('[YACquest] could not share the photo on the wall', e);
      }
    }
    emitChange();
    return sub;
  } catch (e) {
    void sb().storage.from('proofs').remove([path]).catch(() => {});
    throw e;
  }
}

export async function mySubmissions(): Promise<Submission[]> {
  const userId = await uid();
  const subRows = (rows(await sb().from('submissions').select(SUBMISSION_COLS).eq('user_id', userId).order('created_at', { ascending: false }).limit(100)) as AnyRow[]) ?? [];
  const urls = await signedUrls(subRows.map((r) => opt(r.image_path)));
  return subRows.map((r) => toSubmission(r, urls.get(str(r.image_path)) ?? ''));
}

export async function myLedger(): Promise<LedgerEntry[]> {
  const userId = await uid();
  const cycle = await activeCycle();
  const res = rows(await sb().from('ledger').select(LEDGER_COLS).eq('user_id', userId).eq('cycle_id', cycle.id).order('created_at', { ascending: false }).limit(200)) as AnyRow[];
  return (res ?? []).map(toLedger);
}

// ───────────────────────────── leaderboards ─────────────────────────────

export async function leaderboard(limit = 10): Promise<LeaderRow[]> {
  return ((await rpc<AnyRow[]>('leaderboard', { p_limit: limit, p_campus: null })) ?? []).map(toLeader);
}

export async function campusLeaders(perCampus = 3): Promise<Record<CampusId, LeaderRow[]>> {
  const lists = await Promise.all(CAMPUSES.map((c) => rpc<AnyRow[]>('leaderboard', { p_limit: perCampus, p_campus: c.id })));
  return Object.fromEntries(CAMPUSES.map((c, i) => [c.id, (lists[i] ?? []).map(toLeader)])) as Record<CampusId, LeaderRow[]>;
}

export async function campusCup(): Promise<CampusCupRow[]> {
  return ((await rpc<AnyRow[]>('campus_cup')) ?? []).map((r) => ({
    campus: r.campus as CampusId,
    members: num(r.members),
    totalPoints: num(pick(r, 'total_points')),
    perCapita: Math.round(num(pick(r, 'per_capita')) * 10) / 10,
  }));
}

export async function myRank(): Promise<LeaderRow | null> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('my_rank'));
  return r && pick(r, 'user_id') ? toLeader(r) : null;
}

// ───────────────────────────── prize race ─────────────────────────────

/**
 * Ask the send-emails Edge Function to send queued emails right away instead of waiting
 * for the 10-minute cron. Fire-and-forget: if it fails, the cron still sends them.
 */
function sendQueuedEmailsNow() {
  void sb()
    .functions.invoke('send-emails', { method: 'POST', body: {} })
    .then(() => setTimeout(emitChange, 500))
    .catch((e: unknown) => console.warn('[YACquest] instant email send skipped; cron will send it', e));
}

export async function prizeStatus(): Promise<PrizeStatus> {
  return toPrize(one(await rpc<AnyRow | AnyRow[]>('prize_status')));
}

export async function submitClaimInfo(contact: ClaimContact): Promise<PrizeClaim> {
  const problem = claimContactError(contact);
  if (problem) fail(problem.code, problem.message);
  const row = one(
    await rpc<AnyRow | AnyRow[]>('submit_claim_info', {
      p_full_name: contact.fullName.trim(),
      p_email: contact.email.trim(),
      p_phone: contact.phone.trim(),
      p_address: contact.address.trim(),
      p_preference: contact.preference?.trim() || null,
      p_notes: contact.notes?.trim() || null,
    }),
  );
  emitChange();
  sendQueuedEmailsNow(); // the "winner info received" alert goes out immediately
  return toClaim(row ?? {});
}

export async function suggestPrize(idea: string): Promise<void> {
  if (idea.trim().length < 3) fail('idea', 'Tell us a bit more about your idea.');
  if (idea.length > 300) fail('idea', 'Keep it under 300 characters.');
  await rpc('suggest_prize', { p_idea: idea.trim() });
  emitChange();
}

// ───────────────────────────── notifications ─────────────────────────────

const NOTIFICATION_LIMIT = 50;

export async function notifications(): Promise<AppNotification[]> {
  const userId = await uid();
  const res = ((rows(
    await sb().from('notifications').select('id, user_id, kind, title, body, read, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(NOTIFICATION_LIMIT),
  ) as AnyRow[]) ?? []).map(toNotification);
  if (res.length < NOTIFICATION_LIMIT) setUnread(res.filter((n) => !n.read).length);
  else void refreshUnread().catch(() => {});
  return res;
}

export function unreadCountSync(): number {
  return me ? unread : 0;
}

export async function markNotificationsRead(ids?: string[]): Promise<void> {
  await rpc('mark_notifications_read', { p_ids: ids && ids.length ? ids : null });
  if (!ids) setUnread(0);
  else await refreshUnread().catch(() => {});
  emitChange();
}

// ───────────────────────────── admin (admins + chairs) ─────────────────────────────

async function profilesById(ids: string[], cols = 'id, handle, display_name, campus'): Promise<Map<string, AnyRow>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, AnyRow>();
  // Chunk so the `in (...)` list keeps the URL short.
  for (let i = 0; i < unique.length; i += 100) {
    const res = rows(await sb().from('profiles').select(cols).in('id', unique.slice(i, i + 100))) as unknown as AnyRow[];
    for (const r of res ?? []) out.set(str(r.id), r);
  }
  return out;
}

export async function reviewQueue(filters: { status?: SubmissionStatus; campus?: CampusId; activityId?: string } = {}): Promise<QueueItem[]> {
  const status = filters.status ?? 'pending';
  let q = sb().from('submissions').select(SUBMISSION_COLS).eq('status', status);
  if (filters.activityId) q = q.eq('activity_id', filters.activityId);
  q = q.order('created_at', { ascending: status === 'pending' }).limit(200);
  const subRows = (rows(await q) as AnyRow[]) ?? [];
  if (!subRows.length) return [];
  const eventIds = [...new Set(subRows.map((r) => opt(r.event_id)).filter((x): x is string => !!x))];
  const [people, urls, evRows] = await Promise.all([
    profilesById(subRows.map((r) => str(r.user_id))),
    signedUrls(subRows.map((r) => opt(r.image_path))),
    eventIds.length ? sb().from('events').select('id, title').in('id', eventIds).then(rows) : Promise.resolve([] as AnyRow[]),
  ]);
  const titles = new Map(((evRows as AnyRow[]) ?? []).map((e) => [str(e.id), str(e.title)]));
  return subRows
    .map((r): QueueItem => {
      const s = toSubmission(r, urls.get(str(r.image_path)) ?? '');
      const p = people.get(s.userId) ?? {};
      return {
        ...s,
        user: { id: s.userId, handle: str(p.handle), displayName: str(p.display_name) || 'Unknown', campus: p.campus as CampusId },
        activity: activityById(s.activityId) ?? { id: s.activityId, tier: 3, title: s.activityId, description: '', method: 'screenshot' },
        eventTitle: s.eventId ? titles.get(s.eventId) : undefined,
      };
    })
    .filter((q2) => !filters.campus || q2.user.campus === filters.campus);
}

export async function reviewSubmission(id: string, decision: 'approved' | 'rejected', reason?: string): Promise<void> {
  if (decision === 'rejected' && !reason?.trim()) fail('reason', 'Add a reason so the participant knows what to fix.');
  await rpc('review_submission', { p_id: id, p_decision: decision, p_reason: reason?.trim() || null });
  emitChange();
}

export async function searchUsers(query: string, limit = 20): Promise<AdminUserRow[]> {
  const list = ((await rpc<AnyRow[]>('search_users', { p_query: query.trim(), p_limit: limit })) ?? []).map((r) => ({
    id: str(r.id),
    handle: str(r.handle),
    displayName: str(pick(r, 'display_name')),
    email: str(r.email),
    campus: r.campus as CampusId,
    role: r.role as Role,
    points: num(r.points),
  }));
  // 0034: "Unverified" chip (staff read profiles through RLS). Nothing on a server without 0034.
  if (!list.length) return list;
  const ids = list.map((u) => u.id);
  const read = (cols: string) => sb().from('profiles').select(cols).in('id', ids)
    .then((r) => (r.error ? null : new Map(((r.data as unknown as AnyRow[] | null) ?? []).map((x) => [str(x.id), x]))), () => null);
  // 0039: + the three email choices (falls back when the columns aren't there yet)
  const v = (await read('id, email_verified_at, email_opt_in, email_announcements, email_events, email_wrapped')) ?? (await read('id, email_verified_at'));
  return v
    ? list.map((u) => {
        const x = v.get(u.id);
        return { ...u, emailVerified: x ? x.email_verified_at != null : true, ...(x && 'email_announcements' in x ? { emailPrefs: toPrefs(x) } : {}) };
      })
    : list;
}

export async function userLedger(userId: string): Promise<LedgerEntry[]> {
  const cycle = await activeCycle();
  const res = rows(await sb().from('ledger').select(LEDGER_COLS).eq('user_id', userId).eq('cycle_id', cycle.id).order('created_at', { ascending: false }).limit(200)) as AnyRow[];
  return (res ?? []).map(toLedger);
}

export async function adjustPoints(userId: string, amount: number, reason: string): Promise<void> {
  if (!Number.isInteger(amount) || amount === 0 || amount > TIER_POINTS[1] || amount < -PRIZE.goal)
    fail('amount', `Add at most ${TIER_POINTS[1]} points at a time (one High-Impact action), or remove up to ${PRIZE.goal}. Not 0.`);
  if (reason.trim().length < 3) fail('reason', 'A reason is required.');
  await rpc('adjust_points', { p_user_id: userId, p_amount: amount, p_reason: reason.trim() });
  emitChange();
}

export async function awardActivity(userId: string, activityId: string, note: string): Promise<void> {
  if (!activityById(activityId)) fail('activity', 'Unknown activity.');
  await rpc('award_activity', { p_user_id: userId, p_activity_id: activityId, p_note: note.trim() });
  emitChange();
}

export async function adminListEvents(): Promise<(YacEvent & AdminEventRsvpCounts & { followup?: EventFollowupStatus; olderCycle?: boolean; surveyCount?: number; surveyAverage?: number })[]> {
  const [list, counts, surveys, followups, cycle, answers, rewards] = await Promise.all([
    // Every cycle's events (admin_list_events has no cycle filter); olderCycle marks archived-cycle ones.
    rpc<AnyRow[]>('admin_list_events'),
    // 0022 (admins + chairs): RSVP counts per event. Zeros if the server doesn't have 0022 yet.
    rpc<AnyRow[] | null>('admin_event_rsvp_counts').catch(() => [] as AnyRow[]),
    // 0026: survey links + follow-up status. Nothing if the server doesn't have 0026 yet.
    sb().from('events').select('id, survey_url').not('survey_url', 'is', null).limit(1000).then((r) => (r.error ? [] : ((r.data as AnyRow[] | null) ?? [])), () => [] as AnyRow[]),
    rpc<AnyRow[] | null>('admin_event_followups').catch(() => [] as AnyRow[]),
    activeCycle().catch(() => null),
    // 0030: in-app survey answers per event. null if the server doesn't have 0030 yet (no Survey button).
    rpc<AnyRow[] | null>('admin_event_survey_counts').catch(() => null),
    // 0033: special reward events with the secret word + pass counts (staff). Nothing without 0033.
    rpc<AnyRow[] | null>('admin_event_rewards').catch(() => null),
  ]);
  const rewardOf = new Map((rewards ?? []).map((r) => [str(pick(r, 'event_id')), { ...toReward(r), secretWord: str(pick(r, 'secret_word')), issued: num(r.issued), used: num(r.used) }]));
  const answered = answers ? new Map(answers.map((r) => [str(pick(r, 'event_id')), r])) : null;
  const older = new Set(cycle ? (list ?? []).filter((r) => { const c = pick(r, 'cycle_id'); return c != null && str(c) !== cycle.id; }).map((r) => str(r.id)) : []);
  const byId = new Map((counts ?? []).map((r) => [str(pick(r, 'event_id')), r]));
  const survey = new Map(surveys.map((r) => [str(r.id), str(r.survey_url)]));
  const sent = new Map((followups ?? []).map((r) => [str(pick(r, 'event_id')), toFollowup(r)]));
  return (list ?? []).map(toEvent).map((e) => {
    const c = byId.get(e.id);
    const f = sent.get(e.id);
    return {
      ...e,
      ...(survey.get(e.id) ? { surveyUrl: survey.get(e.id) } : {}),
      goingCount: c ? num(c.going) : 0,
      rsvpCame: c ? num(pick(c, 'going_came')) : 0,
      ...(f ? { followup: f } : {}),
      ...(older.has(e.id) ? { olderCycle: true } : {}),
      ...(answered ? { surveyCount: num(answered.get(e.id)?.responses) } : {}),
      ...(answered?.get(e.id) && pick(answered.get(e.id)!, 'average') != null ? { surveyAverage: num(pick(answered.get(e.id)!, 'average')) } : {}),
      ...(rewardOf.has(e.id) ? { reward: rewardOf.get(e.id) } : {}),
    };
  });
}

function toFollowup(r: AnyRow): EventFollowupStatus {
  return {
    sentAt: str(pick(r, 'sent_at')),
    automatic: pick(r, 'automatic') === true,
    sentByName: opt(pick(r, 'sent_by_name')),
    attended: num(r.attended),
    missed: num(r.missed),
    emailed: num(r.emailed),
  };
}

/** admin_event_attendees (0013) → who checked in, oldest first. Admins + chairs. */
export async function adminEventAttendees(eventId: string): Promise<EventAttendee[]> {
  return ((await rpc<AnyRow[]>('admin_event_attendees', { p_event_id: eventId })) ?? []).map((r) => ({
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    campus: str(r.campus) as CampusId,
    checkedInAt: str(pick(r, 'checked_in_at')),
    points: num(r.points),
  }));
}

function validateEvent(input: EventInput) {
  if (input.title.trim().length < 3) fail('title', 'Give the event a title.');
  const surveyErr = surveyUrlError(input.surveyUrl);
  if (surveyErr) fail('surveyUrl', surveyErr);
  if (input.password.trim().length < 4) fail('password', 'Event password: at least 4 characters.');
  if (new Date(input.endsAt) <= new Date(input.startsAt)) fail('endsAt', 'End time must be after the start.');
}

const eventJson = (input: EventInput) => ({
  title: input.title.trim(),
  campus: input.campus,
  crossCampus: input.crossCampus,
  kind: input.kind,
  location: input.location,
  startsAt: input.startsAt,
  endsAt: input.endsAt,
  checkInGraceMinutes: input.checkInGraceMinutes,
  password: input.password.trim(),
  // 0026 (ignored by a server without 0026)
  surveyUrl: cleanSurveyUrl(input.surveyUrl) ?? '',
});

export async function createEvent(input: EventInput): Promise<YacEvent> {
  validateEvent(input);
  const row = one(await rpc<AnyRow | AnyRow[]>('create_event', { p_event: eventJson(input) }));
  const ev = toEvent(row ?? {});
  if (input.reward && ev.id) await saveReward(ev.id, input.reward);
  emitChange();
  return ev;
}

export async function updateEvent(id: string, input: EventInput): Promise<YacEvent> {
  validateEvent(input);
  const row = one(await rpc<AnyRow | AnyRow[]>('update_event', { p_id: id, p_event: eventJson(input) }));
  await saveReward(id, input.reward);
  emitChange();
  return toEvent(row ?? {});
}

export async function deleteEvent(id: string): Promise<void> {
  await rpc('delete_event', { p_id: id });
  emitChange();
}

export async function listSuggestions(): Promise<(PrizeSuggestion & { displayName: string })[]> {
  const res = (rows(await sb().from('prize_suggestions').select('id, user_id, idea, created_at').order('created_at', { ascending: false }).limit(200)) as AnyRow[]) ?? [];
  const people = await profilesById(res.map((r) => str(r.user_id)), 'id, display_name');
  return res.map((r) => ({
    id: str(r.id),
    userId: str(r.user_id),
    idea: str(r.idea),
    createdAt: str(r.created_at),
    displayName: str(people.get(str(r.user_id))?.display_name) || 'Unknown',
  }));
}

export async function adminOverview(): Promise<AdminOverview> {
  const o = one(await rpc<AnyRow | AnyRow[]>('admin_overview')) ?? {};
  return {
    participants: num(o.participants),
    activeThisWeek: num(pick(o, 'active_this_week')),
    pointsThisWeek: num(pick(o, 'points_this_week')),
    pendingReviews: num(pick(o, 'pending_reviews')),
    newSignupsThisWeek: num(pick(o, 'new_signups_this_week')),
    prize: toPrize((o.prize as AnyRow) ?? null),
    nearGoal: ((pick<AnyRow[] | null>(o, 'near_goal')) ?? []).map(toLeader),
  };
}

export async function weeklyReportPreview(): Promise<WeeklyReport> {
  const r = one(await rpc<AnyRow | AnyRow[]>('weekly_report_preview')) ?? {};
  return { subject: str(r.subject), text: str(r.text), html: str(r.html), recipients: ((r.recipients as string[] | null) ?? []).map(String) };
}

// ───────────────────────────── chair ─────────────────────────────

export async function listTeam(): Promise<TeamMember[]> {
  return ((await rpc<AnyRow[]>('list_team')) ?? []).map((r) => ({
    id: str(r.id),
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    email: str(r.email),
    role: r.role as Role,
    emailVerified: Boolean(pick(r, 'email_verified')),
  }));
}

export async function setRole(userId: string, role: 'participant' | 'admin' | 'chair'): Promise<void> {
  await rpc('set_role', { p_user_id: userId, p_role: role });
  emitChange();
}

/** Admin/chair fixes someone's display name (server re-checks the name filter). */
export async function adminRenameUser(userId: string, displayName: string): Promise<void> {
  const name = displayName.trim();
  if (name.length < 2 || name.length > 24) fail('displayName', 'Display name: 2–24 characters.');
  if (!nameIsClean(name)) fail('displayName', NAME_NOT_ALLOWED);
  await rpc('admin_rename_user', { p_user_id: userId, p_display_name: displayName.trim() });
  emitChange();
}

/** Hands the caller's chair seat to someone else; the caller becomes an admin. */
/** Caller (a chair) becomes an admin. Refused for the last chair (`last_chair`). */
export async function stepDownChair(): Promise<void> {
  await rpc('step_down_chair');
  // Our own role changed — refresh the profile so the UI drops chair-only screens.
  const s = await session();
  if (s) notifyAuth(await loadProfile(s.user));
  emitChange();
}

export async function transferChair(userId: string): Promise<void> {
  await rpc('transfer_chair', { p_user_id: userId });
  // Our own role changed — refresh the profile so the UI drops chair-only screens.
  const s = await session();
  if (s) notifyAuth(await loadProfile(s.user));
  emitChange();
}

// ───────────── 0040 pre-approved admins (YACquest Chairs only) ─────────────

export async function listPreapprovedAdmins(): Promise<PreapprovedAdmin[]> {
  return ((await rpc<AnyRow[]>('list_preapproved_admins')) ?? []).map((r) => ({
    email: str(r.email),
    addedAt: str(pick(r, 'added_at')),
    addedByName: opt(pick(r, 'added_by_name')),
    status: (str(r.status) || 'waiting') as PreapprovedStatus,
    userId: opt(pick(r, 'user_id')),
    displayName: opt(pick(r, 'display_name')),
    handle: opt(r.handle),
    usedAt: opt(pick(r, 'used_at')),
  }));
}

/** Adds emails (the server trims, lower-cases, skips duplicates / staff / invalid and promotes anyone already verified). */
export async function addPreapprovedAdmins(emails: string[]): Promise<PreapprovedAddResult> {
  const r = ((await rpc<AnyRow>('add_preapproved_admins', { p_emails: emails })) ?? {}) as AnyRow;
  const list = (v: unknown): AnyRow[] => (Array.isArray(v) ? (v as AnyRow[]) : []);
  const out: PreapprovedAddResult = {
    added: list(r.added).map((a) => ({ email: str(a.email), promoted: a.promoted === true || a.promoted === 'true' })),
    skipped: list(r.skipped).map((a) => ({ email: str(a.email), reason: str(a.reason) as PreapprovedSkipReason })),
  };
  if (out.added.length) emitChange();
  return out;
}

export async function removePreapprovedAdmin(email: string): Promise<void> {
  await rpc('remove_preapproved_admin', { p_email: email });
  emitChange();
}

export async function listClaims(): Promise<PrizeClaim[]> {
  return ((await rpc<AnyRow[]>('list_claims')) ?? []).map(toClaim);
}

export async function markFulfilled(spot: number): Promise<void> {
  await rpc('mark_fulfilled', { p_spot: spot });
  emitChange();
}

/** CSV of the active cycle's ledger — for audits and the year-end archive. */
export async function exportLedgerCsv(): Promise<string> {
  const cycle = await activeCycle();
  const PAGE = 1000;
  const ledgerRows: AnyRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = (rows(await sb().from('ledger').select(LEDGER_COLS).eq('cycle_id', cycle.id).order('id', { ascending: true }).range(from, from + PAGE - 1)) as AnyRow[]) ?? [];
    ledgerRows.push(...page);
    if (page.length < PAGE) break;
  }
  const people = new Map<string, AnyRow>();
  for (let from = 0; ; from += PAGE) {
    const page = (rows(await sb().from('profiles').select('id, handle, display_name, campus').order('id').range(from, from + PAGE - 1)) as AnyRow[]) ?? [];
    for (const p of page) people.set(str(p.id), p);
    if (page.length < PAGE) break;
  }
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['entry_id', 'created_at', 'user_id', 'handle', 'display_name', 'campus', 'amount', 'source', 'activity_id', 'ref_id', 'reason', 'created_by'];
  const lines = ledgerRows.map((r) => {
    const l = toLedger(r);
    const u = people.get(l.userId);
    return [l.id, l.createdAt, l.userId, u?.handle, u?.display_name, u?.campus, l.amount, l.source, l.activityId, l.refId, l.reason, l.createdBy].map(esc).join(',');
  });
  return [header.join(','), ...lines].join('\n');
}

/** Default name/end for the next cycle: "2027–28", ending May 1 at 23:59:59 Eastern. */
function nextCycleDefaults() {
  const d = new Date();
  const y = d.getMonth() >= 4 ? d.getFullYear() : d.getFullYear() - 1;
  return { name: `${y}–${String((y + 1) % 100).padStart(2, '0')}`, endsAt: `${y + 1}-05-01T23:59:59-04:00` };
}

/** End-of-cycle reset: archive, start a new cycle, zero everyone. Chair only. */
export async function resetCycle(confirmText: string, opts: { name?: string; endsAt?: string } = {}): Promise<void> {
  if (confirmText !== 'RESET') fail('confirm', 'Type RESET to confirm.');
  const def = nextCycleDefaults();
  await rpc('reset_cycle', { p_confirm: confirmText, p_name: opts.name ?? def.name, p_ends_at: opts.endsAt ?? def.endsAt });
  cycleCache = null;
  emitChange();
}

export async function archives(): Promise<{ cycle: string; archivedAt: string; ledgerRows: number; winners: PrizeClaim[] }[]> {
  return ((await rpc<AnyRow[]>('archives')) ?? []).map((r) => ({
    cycle: str(r.cycle),
    archivedAt: str(pick(r, 'archived_at')),
    ledgerRows: num(pick(r, 'ledger_rows')),
    winners: ((r.winners as AnyRow[] | null) ?? []).map(toClaim),
  }));
}

// ───────────────────────────── emails + action log (chair; 0004) ─────────────────────────────

function toReportSettings(r: AnyRow | null): ReportSettings {
  const s = r ?? {};
  return {
    weeklyEnabled: pick(s, 'weekly_enabled') !== false,
    weeklyDay: num(pick(s, 'weekly_day')),
    weeklyHour: num(pick(s, 'weekly_hour')),
    nearGoalPoints: num(pick(s, 'near_goal_points')),
    recipients: ((pick<string[] | null>(s, 'recipients')) ?? []).map(String),
    includeChairs: pick(s, 'include_chairs') !== false,
    includeAdmins: pick(s, 'include_admins') !== false,
    prizeAlertsEnabled: pick(s, 'prize_alerts_enabled') !== false,
    updatedAt: opt(pick(s, 'updated_at')),
  };
}

export async function getReportSettings(): Promise<ReportSettings> {
  return toReportSettings(one(await rpc<AnyRow | AnyRow[]>('get_report_settings')));
}

export async function updateReportSettings(patch: Partial<ReportSettings>): Promise<ReportSettings> {
  const body: Record<string, unknown> = {};
  for (const k of ['weeklyEnabled', 'weeklyDay', 'weeklyHour', 'nearGoalPoints', 'recipients', 'includeChairs', 'includeAdmins', 'prizeAlertsEnabled'] as const)
    if (patch[k] !== undefined) body[k] = patch[k];
  if (body.recipients) {
    const list = [...new Set((body.recipients as string[]).map((e) => e.trim().toLowerCase()).filter(Boolean))];
    const bad = list.find((e) => !isEmail(e));
    if (bad) fail('recipients', `“${bad}” isn’t a valid email.`);
    body.recipients = list;
  }
  const row = one(await rpc<AnyRow | AnyRow[]>('update_report_settings', { p_settings: body }));
  emitChange();
  return toReportSettings(row);
}

export async function sendWeeklyReportNow(): Promise<void> {
  await rpc('send_weekly_report_now');
  emitChange();
  sendQueuedEmailsNow();
}

export async function sendTestEmail(): Promise<void> {
  await rpc('send_test_email');
  emitChange();
  sendQueuedEmailsNow();
}

export async function emailLog(limit = 50): Promise<EmailLogRow[]> {
  return ((await rpc<AnyRow[]>('email_log', { p_limit: limit })) ?? []).map((r) => ({
    id: str(r.id),
    kind: str(r.kind),
    toEmails: ((pick<string[] | null>(r, 'to_emails')) ?? []).map(String),
    subject: str(r.subject),
    status: (str(r.status) || 'pending') as EmailStatus,
    attempts: num(r.attempts),
    lastError: opt(pick(r, 'last_error')),
    createdAt: str(pick(r, 'created_at')),
    sentAt: opt(pick(r, 'sent_at')),
  }));
}

export async function retryEmail(id: string): Promise<void> {
  await rpc('retry_email', { p_id: id });
  emitChange();
  sendQueuedEmailsNow();
}

// ───────────────────────────── 0032: email stats, tracking, unsubscribe, bounces ─────────────────────────────

const bool = (v: unknown) => v === true || v === 'true';

function toCampaign(r: AnyRow): EmailCampaignStat {
  return {
    id: str(r.id), label: str(r.label), kind: str(r.kind), firstAt: str(pick(r, 'firstAt')),
    recipients: num(r.recipients), sent: num(r.sent), opened: num(r.opened), clicked: num(r.clicked), bounced: num(r.bounced),
    unsubscribed: num(r.unsubscribed), skipped: num(r.skipped), waiting: num(r.waiting), failed: num(r.failed),
    cancelled: num(r.cancelled),
  };
}

/** email_stats (0032): staff only. */
export async function emailStats(days = 30): Promise<EmailStats> {
  const r = ((await rpc<AnyRow>('email_stats', { p_days: days })) ?? {}) as AnyRow;
  const t = (r.totals ?? {}) as AnyRow;
  return {
    days: num(r.days),
    totals: {
      sent: num(t.sent), delivered: num(t.delivered), opened: num(t.opened), clicked: num(t.clicked),
      openRate: num(pick(t, 'openRate')), ctr: num(t.ctr), bounced: num(t.bounced), unsubscribed: num(t.unsubscribed),
      skipped: num(t.skipped), expired: num(t.expired), failed: num(t.failed), cancelled: num(t.cancelled),
    },
    daily: ((r.daily as AnyRow[] | null) ?? []).map((x) => ({ day: str(x.day), sent: num(x.sent), opened: num(x.opened), clicked: num(x.clicked) })),
    campaigns: ((r.campaigns as AnyRow[] | null) ?? []).map(toCampaign),
  };
}

/** email_campaign_recipients (0032): staff only. */
export async function emailCampaignRecipients(campaignId: string): Promise<EmailRecipientRow[]> {
  return ((await rpc<AnyRow[]>('email_campaign_recipients', { p_campaign: campaignId })) ?? []).map((r) => ({
    messageId: str(pick(r, 'message_id')),
    userId: opt(pick(r, 'user_id')),
    name: str(r.name),
    campus: (opt(r.campus) as CampusId | undefined) ?? undefined,
    email: str(r.email),
    status: str(r.status) as EmailRecipientRow['status'],
    sentAt: opt(pick(r, 'sent_at')),
    opened: bool(r.opened),
    openedAt: opt(pick(r, 'opened_at')),
    clickedUrls: strList(pick(r, 'clicked_urls')),
    bounced: bool(r.bounced),
    unsubscribed: bool(r.unsubscribed),
    error: opt(r.error),
  }));
}

/** email_history_for (0032): staff only. */
export async function emailHistoryFor(userId: string): Promise<EmailHistoryRow[]> {
  return ((await rpc<AnyRow[]>('email_history_for', { p_user: userId })) ?? []).map((r) => ({
    id: str(r.id), kind: str(r.kind), label: str(r.label), subject: str(r.subject),
    status: str(r.status) as EmailHistoryRow['status'], createdAt: str(pick(r, 'created_at')), sentAt: opt(pick(r, 'sent_at')),
    opened: bool(r.opened), clicked: bool(r.clicked), error: opt(r.error),
  }));
}

/** email_queue_status (0032): staff only. */
export async function emailQueueStatus(): Promise<EmailQueueStatus> {
  const r = ((await rpc<AnyRow>('email_queue_status')) ?? {}) as AnyRow;
  return {
    budget: num(r.budget), reserve: num(r.reserve), sent24h: num(pick(r, 'sent24h')), waiting: num(r.waiting),
    waitingHigh: num(pick(r, 'waitingHigh')), skippedToday: num(pick(r, 'skippedToday')),
    lastRunAt: opt(pick(r, 'lastRunAt')), nextRunAt: opt(pick(r, 'nextRunAt')),
    bounceCheck: (str(pick(r, 'bounceCheck')) || 'never') as EmailQueueStatus['bounceCheck'],
    bounceError: opt(pick(r, 'bounceError')), lastBounceCheckAt: opt(pick(r, 'lastBounceCheckAt')),
  };
}

/** email_health (0039): admins + chairs. The dashboard banner and the Admin → System line (cached 60 s by the caller). */
export async function emailHealth(): Promise<EmailHealth> {
  const r = ((await rpc<AnyRow>('email_health')) ?? {}) as AnyRow;
  const reasons = (Array.isArray(r.reasons) ? (r.reasons as AnyRow[]) : []).map((x): EmailHealthReason => ({
    code: str(x.code), level: str(x.level) === 'red' ? 'red' : 'amber', title: str(x.title), todo: str(x.todo), ...(opt(x.detail) ? { detail: str(x.detail) } : {}),
  }));
  const status = str(r.status);
  return {
    status: status === 'red' || status === 'amber' ? status : 'green',
    reasons,
    lastRunAt: opt(pick(r, 'lastRunAt')),
    minutesSinceRun: pick(r, 'minutesSinceRun') == null ? undefined : num(pick(r, 'minutesSinceRun')),
    sent24h: num(pick(r, 'sent24h')),
    budget: num(r.budget),
    checkedAt: str(pick(r, 'checkedAt')) || new Date().toISOString(),
  };
}

/** email_bouncing_users (0032): staff only → user ids. Empty before 0032 is run. */
export async function emailBouncingUsers(): Promise<string[]> {
  try {
    return ((await rpc<AnyRow[]>('email_bouncing_users')) ?? []).map((r) => str(pick(r, 'user_id')));
  } catch (e) {
    if (e instanceof ApiError && e.code === 'forbidden') throw e;
    return [];
  }
}

export async function adminClearEmailBounce(userId: string): Promise<void> {
  await rpc('admin_clear_email_bounce', { p_user: userId });
  emitChange();
}

/** my_email_status (0032). null when the database doesn't have it yet (so Me never breaks). */
export async function myEmailStatus(): Promise<MyEmailStatus | null> {
  try {
    const r = ((await rpc<AnyRow>('my_email_status')) ?? {}) as AnyRow;
    return {
      optIn: pick(r, 'optIn') !== false, bounced: bool(r.bounced), bouncedAt: opt(pick(r, 'bouncedAt')),
      ...('announcements' in r ? { prefs: toPrefs(r) } : {}),
    };
  } catch {
    return null;
  }
}

export async function clearMyEmailBounce(): Promise<void> {
  await rpc('clear_my_email_bounce');
  emitChange();
}

/**
 * unsubscribe_by_token (0032): works without logging in. 0039: with `kind` (the email's kind from the link's ?k=)
 * only that type is turned off; without it everything is (links in older emails).
 */
export async function unsubscribeByToken(token: string, kind?: string | null): Promise<UnsubscribeResult> {
  const k = parseUnsubKind(kind);
  let r: AnyRow;
  try {
    r = ((await rpc<AnyRow>('unsubscribe_by_token', k ? { p_token: token.trim(), p_kind: k } : { p_token: token.trim() })) ?? {}) as AnyRow;
  } catch (e) {
    // a database without 0039 doesn't know p_kind: turn everything off (never leave someone subscribed)
    if (!k || (e instanceof ApiError && e.code === 'invalid_token')) throw e;
    r = ((await rpc<AnyRow>('unsubscribe_by_token', { p_token: token.trim() })) ?? {}) as AnyRow;
  }
  const type = (opt(pick(r, 'type')) ?? 'all') as NonNullable<UnsubscribeResult['type']>;
  if (me) {
    const p = me.emailPrefs ?? { announcements: me.emailOptIn, events: me.emailOptIn, wrapped: me.emailOptIn };
    const next = type === 'all' ? { announcements: false, events: false, wrapped: false }
      : { ...p, [type === 'announcement' ? 'announcements' : type]: false };
    me = { ...me, emailPrefs: next, emailOptIn: next.announcements || next.events || next.wrapped };
  }
  emitChange();
  return { alreadyOff: bool(pick(r, 'alreadyOff')), type, ...('othersOn' in r ? { othersOn: bool(pick(r, 'othersOn')) } : {}) };
}

export async function adminActionLog(opts: { before?: number; limit?: number } = {}): Promise<AdminAction[]> {
  return ((await rpc<AnyRow[]>('admin_action_log', { p_limit: opts.limit ?? 50, p_before: opts.before ?? null })) ?? []).map((r) => {
    const details = pick<unknown>(r, 'details');
    return {
      id: num(r.id),
      actorName: str(pick(r, 'actor_name')),
      action: str(r.action),
      targetName: opt(pick(r, 'target_name')),
      details: details && typeof details === 'object' ? (details as Record<string, unknown>) : {},
      createdAt: str(pick(r, 'created_at')),
    };
  });
}

export async function resetDemoData(): Promise<void> {
  return fail('forbidden', 'Not available on the live app.');
}

// ───────────────────────────── announcements (admins) ─────────────────────────────

export async function sendAnnouncement(input: AnnouncementInput): Promise<AnnouncementSendResult> {
  const problem = announcementError(input);
  if (problem) fail(problem.code, problem.message);
  const r = one(
    await rpc<AnyRow | AnyRow[]>('send_announcement', {
      p_title: input.title.trim(),
      p_body: input.body.trim(),
      p_audience: input.audience,
      p_campus: input.audience === 'campus' ? input.campus ?? null : null,
      p_user_id: input.audience === 'user' ? input.userId ?? null : null,
      p_send_email: input.sendEmail,
    }),
  ) ?? {};
  emitChange();
  void refreshUnread().catch(() => {});
  // 0038: emails held for the cancel window wait for the 10-minute cron; with no window, send now
  const hold = opt(pick(r, 'emailHoldUntil'));
  if (num(r.emailed) > 0 && !hold) sendQueuedEmailsNow();
  return {
    recipients: num(r.recipients),
    emailed: num(r.emailed),
    ...(hold ? { emailHoldUntil: hold } : {}),
    ...(r.holdMinutes != null ? { holdMinutes: num(r.holdMinutes) } : {}),
  };
}

/** recent_announcements (0038): list_announcements + the cancel window state for the caller. */
export async function listAnnouncements(limit = 20): Promise<Announcement[]> {
  const rows = ((await rpc<AnyRow[] | null>('recent_announcements', { p_limit: limit })) ?? []) as AnyRow[];
  return rows.map((r) => ({
    id: str(r.id),
    title: str(r.title),
    body: str(r.body),
    audience: str(r.audience) as AnnouncementAudience,
    campus: (opt(r.campus) as CampusId | undefined) ?? undefined,
    targetName: opt(pick(r, 'targetName')),
    sendEmail: Boolean(pick(r, 'sendEmail')),
    recipientCount: num(pick(r, 'recipientCount')),
    emailCount: num(pick(r, 'emailCount')),
    senderName: str(pick(r, 'senderName')),
    createdAt: str(pick(r, 'createdAt')),
    emailHoldUntil: opt(pick(r, 'emailHoldUntil')),
    cancelledAt: opt(pick(r, 'cancelledAt')),
    cancelledByName: opt(pick(r, 'cancelledByName')),
    emailsStarted: bool(pick(r, 'emailsStarted')),
    canCancel: bool(pick(r, 'canCancel')),
  }));
}

/** announcement_audience_count (0038): admins + chairs. */
export async function announcementAudienceCount(audience: AnnouncementAudience, campus?: CampusId, userId?: string): Promise<AudienceCount> {
  const r = (one(await rpc<AnyRow | AnyRow[]>('announcement_audience_count', {
    p_audience: audience,
    p_campus: audience === 'campus' ? campus ?? null : null,
    p_user: audience === 'user' ? userId ?? null : null,
  })) ?? {}) as AnyRow;
  const why = opt(pick(r, 'emailReason')) as AudienceEmailReason | undefined;
  const types = pick<AnyRow | undefined>(r, 'emailTypes');
  return { inApp: num(pick(r, 'inApp')), email: num(r.email), ...(why ? { emailReason: why } : {}), ...(types ? { emailTypes: toPrefs(types) } : {}) };
}

function toCap(r: AnyRow): AnnouncementEmailCap {
  return { cap: num(r.cap), used: num(r.used), left: num(r.left), resetsAt: str(pick(r, 'resetsAt')), holdMinutes: num(pick(r, 'holdMinutes')) };
}

/** announcement_email_cap (0038): admins + chairs. */
export async function announcementEmailCap(): Promise<AnnouncementEmailCap> {
  return toCap((one(await rpc<AnyRow | AnyRow[]>('announcement_email_cap')) ?? {}) as AnyRow);
}

/** set_announcement_email_settings (0038): YACquest Chairs only. */
export async function setAnnouncementEmailSettings(s: { weeklyCap: number; holdMinutes: number }): Promise<AnnouncementEmailCap> {
  const r = toCap((one(await rpc<AnyRow | AnyRow[]>('set_announcement_email_settings', { p_weekly_cap: s.weeklyCap, p_hold_minutes: s.holdMinutes })) ?? {}) as AnyRow);
  emitChange();
  return r;
}

/** cancel_announcement (0038): the sender or a YACquest Chair, inside the window. */
export async function cancelAnnouncement(id: string): Promise<{ emailsCancelled: number; notificationsRemoved: number }> {
  const r = (one(await rpc<AnyRow | AnyRow[]>('cancel_announcement', { p_id: id })) ?? {}) as AnyRow;
  emitChange();
  void refreshUnread().catch(() => {});
  return { emailsCancelled: num(pick(r, 'emailsCancelled')), notificationsRemoved: num(pick(r, 'notificationsRemoved')) };
}

// ───────────────────────────── feedback ─────────────────────────────

export async function submitFeedback(category: FeedbackCategory, message: string, anonymous = false): Promise<void> {
  if (message.trim().length < 3) fail('message', 'Tell us a bit more (at least 3 characters).');
  if (message.length > 1000) fail('message', 'Keep it under 1000 characters.');
  // p_anonymous only when set, so plain feedback keeps working on a database without 0013.
  await rpc('submit_feedback', { p_category: category, p_message: message.trim(), ...(anonymous ? { p_anonymous: true } : {}) });
  emitChange();
}

export async function listFeedback(status?: 'new' | 'reviewed', limit = 50): Promise<FeedbackItem[]> {
  const items: FeedbackItem[] = ((await rpc<AnyRow[]>('list_feedback', { p_status: status ?? null, p_limit: limit })) ?? []).map((r) => ({
    id: str(r.id),
    kind: str(r.kind) as FeedbackItem['kind'],
    category: str(r.category) as FeedbackItem['category'],
    message: str(r.message),
    status: str(r.status) as FeedbackItem['status'],
    anonymous: r.anonymous === true,
    displayName: r.anonymous === true ? 'Anonymous' : str(pick(r, 'display_name')),
    handle: r.anonymous === true ? '' : str(r.handle),
    campus: r.anonymous === true ? undefined : (opt(r.campus) as CampusId | undefined),
    reviewedByName: opt(pick(r, 'reviewed_by_name')),
    reviewedAt: opt(pick(r, 'reviewed_at')),
    createdAt: str(pick(r, 'created_at')),
  }));
  // 0027: technical details of bug reports (staff only). Older databases without 0027 just show none.
  const bugIds = items.filter((i) => i.kind === 'feedback' && i.category === 'bug').map((i) => i.id);
  if (bugIds.length) {
    try {
      const det = (await rpc<AnyRow[] | null>('feedback_details', { p_ids: bugIds })) ?? [];
      const byId = new Map(det.map((d) => [str(d.id), d.context as BugContext]));
      for (const i of items) if (byId.has(i.id)) i.context = byId.get(i.id);
    } catch (e) {
      console.warn('[YACquest] feedback_details unavailable (run migration 0027)', e);
    }
  }
  return items;
}

/** 0027 "🐞 Report a problem": a Bug / problem feedback row with technical details (scrubbed again by the database). */
export async function submitBugReport(message: string, context: BugContext): Promise<void> {
  if (message.trim().length < 3) fail('message', 'Tell us what happened (at least 3 characters).');
  if (message.length > 1000) fail('message', 'Keep it under 1000 characters.');
  await rpc('submit_bug_report', { p_message: message.trim(), p_context: context });
  emitChange();
}

/**
 * 0027: delete my account. The database checks the typed username, the last YACquest Chair and
 * prizes on their way, then deletes everything (see docs/BACKEND.md). Signs out afterwards.
 */
export async function deleteMyAccount(confirmUsername: string): Promise<void> {
  await rpc('delete_my_account', { p_confirm: confirmUsername });
  try {
    // The login no longer exists; clear the local session without asking the server.
    await sb().auth.signOut({ scope: 'local' });
  } catch (e) {
    console.error('[YACquest] local sign out failed', e);
  }
  me = null;
  unread = 0;
  emitChange();
}

export async function markFeedbackReviewed(kind: FeedbackItem['kind'], id: string): Promise<void> {
  await rpc('mark_feedback_reviewed', { p_kind: kind, p_id: id });
  emitChange();
}

// ───────────────────────────── quest extras (0009/0012): badges, wardrobe, Adventurer of the Month ─────────────────────────────

/** my_badges() → rows {id, earned, progress, goal}, returned in the display order of BADGES. */
export async function myBadges(): Promise<BadgeProgress[]> {
  const list = ((await rpc<AnyRow[] | null>('my_badges')) ?? []).map((r) => ({
    id: str(r.id),
    earned: Boolean(r.earned),
    progress: num(r.progress),
    goal: Math.max(1, num(r.goal)),
  }));
  // 0033: core badges in display order, then the special ones (Early Bird).
  const order = new Map([...BADGES, ...SPECIAL_BADGES].map((b, i) => [b.id, i]));
  return list.filter((b) => order.has(b.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

/** my_unlocks() → text[] of cosmetic ids. */
export async function myUnlocks(): Promise<string[]> {
  const res = (await rpc<unknown[] | null>('my_unlocks')) ?? [];
  return res.map((v) => (v && typeof v === 'object' ? str(Object.values(v as AnyRow)[0]) : str(v))).filter(Boolean);
}

/** equip_look('' clears a slot). Errors: `locked` (not unlocked yet), `look` (unknown item / wrong slot), 0041 `out_of_season` (seasonal item outside its holiday's window). */
export async function equipLook(look: Look): Promise<User> {
  const res = one(
    await rpc<AnyRow | AnyRow[] | null>('equip_look', {
      p_hat: look.hat ?? '',
      p_accessory: look.accessory ?? '',
      p_background: look.background ?? '',
    }),
  );
  const current = await requireMe();
  me = { ...current, look: res ? toLook(res) : undefined };
  notifyAuth(me);
  emitChange();
  return me;
}

/** monthly_shoutout() (0012) → json {userId, displayName, campus, avatar, hat, accessory, background, look, pointsThisMonth, month, final} or null. */
export async function monthlyShoutout(): Promise<Shoutout | null> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('monthly_shoutout'));
  if (!r || !pick(r, 'user_id')) return null;
  return {
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    campus: pick<CampusId>(r, 'campus'),
    avatar: pick<AvatarId>(r, 'avatar'),
    look: toLook(r),
    pointsThisMonth: num(pick(r, 'points_this_month')),
    month: str(pick(r, 'month')),
    final: pick(r, 'final') === true || pick(r, 'final') === 'true',
  };
}

// ───────────────────────────── staff-only rewards (0020) ─────────────────────────────
// Hero of the Week, Council wardrobe + badges, Golden Yak. The server filters by role:
// my_staff_rewards() is null for participants, the rest is staff/chair-only.

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

function toReign(r: AnyRow): HeroReign {
  return {
    id: str(r.id),
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    campus: pick<CampusId>(r, 'campus'),
    avatar: pick<AvatarId>(r, 'avatar'),
    look: toLook(r),
    note: str(r.note),
    crownedAt: str(pick(r, 'crowned_at')),
    crownedByName: str(pick(r, 'crowned_by_name')),
    endedAt: opt(pick(r, 'ended_at')),
  };
}

/** my_staff_rewards() → json or null (participants always get null). */
export async function myStaffRewards(): Promise<StaffRewards | null> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('my_staff_rewards'));
  if (!r) return null;
  const order = new Map(STAFF_BADGES.map((b, i) => [b.id, i]));
  const badges = ((r.badges as AnyRow[] | null) ?? [])
    .map((b) => ({ id: str(b.id), earned: Boolean(b.earned), progress: num(b.progress), goal: Math.max(1, num(b.goal)) }))
    .filter((b) => order.has(b.id))
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return {
    isHero: Boolean(pick(r, 'is_hero')),
    heroCount: num(pick(r, 'hero_count')),
    unlocks: strList(r.unlocks),
    badges,
    legendary: Boolean(r.legendary),
    grants: strList(r.grants),
  };
}

/** hero_board() (admins + chairs) → {current, history[], team[]}. */
export async function heroBoard(): Promise<HeroBoard> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('hero_board')) ?? {};
  const cur = r.current as AnyRow | null;
  const team: StaffRewardRow[] = ((r.team as AnyRow[] | null) ?? []).map((t) => ({
    userId: str(pick(t, 'user_id')),
    displayName: str(pick(t, 'display_name')),
    handle: str(t.handle),
    role: t.role as Role,
    campus: pick<CampusId>(t, 'campus'),
    avatar: pick<AvatarId>(t, 'avatar'),
    look: toLook(t),
    isHero: Boolean(pick(t, 'is_hero')),
    heroCount: num(pick(t, 'hero_count')),
    grants: strList(t.grants),
    legendary: Boolean(t.legendary),
  }));
  return { current: cur && pick(cur, 'user_id') ? toReign(cur) : null, history: ((r.history as AnyRow[] | null) ?? []).map(toReign), team };
}

/** crown_hero (chairs). Errors: forbidden, not_found, not_staff, note. */
export async function crownHero(userId: string, note = ''): Promise<void> {
  if (note.trim().length > 120) fail('note', 'Keep the note to 120 characters.');
  await rpc('crown_hero', { p_user_id: userId, p_note: note.trim() });
  await refreshMeIfStaff();
  emitChange();
}

/** clear_hero (chairs). Errors: forbidden, not_found. */
export async function clearHero(): Promise<void> {
  await rpc('clear_hero');
  await refreshMeIfStaff();
  emitChange();
}

/** grant_staff_reward (chairs). rewardId: wizard_council_hat | royal_scepter | starlit_throne | council_mvp. */
export async function grantStaffReward(userId: string, rewardId: string): Promise<void> {
  await rpc('grant_staff_reward', { p_user_id: userId, p_reward: rewardId });
  emitChange();
}

/** Crowning/clearing can take hero items off the caller's own look: reload the profile. */
async function refreshMeIfStaff() {
  const s = await session();
  if (s) notifyAuth(await loadProfile(s.user));
}

/** council_board() (0021, admins + chairs) → json array, already sorted (hero, chairs, admins, name). */
export async function councilBoard(): Promise<CouncilMember[]> {
  const list = (await rpc<AnyRow[] | null>('council_board')) ?? [];
  const order = new Map(STAFF_BADGES.map((b, i) => [b.id, i]));
  return list.map((r) => ({
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    role: r.role as Role,
    campus: pick<CampusId>(r, 'campus'),
    avatar: pick<AvatarId>(r, 'avatar'),
    look: toLook(r),
    isHero: Boolean(pick(r, 'is_hero')),
    heroCount: num(pick(r, 'hero_count')),
    badges: ((r.badges as AnyRow[] | null) ?? [])
      .map((b) => ({ id: str(b.id), earned: Boolean(b.earned), progress: num(b.progress), goal: Math.max(1, num(b.goal)) }))
      .filter((b) => order.has(b.id))
      .sort((a, b) => order.get(a.id)! - order.get(b.id)!),
    unlockCount: num(pick(r, 'unlock_count')),
    legendary: Boolean(r.legendary),
  }));
}

// ───────────────────────────── 0024: quick game-win award ─────────────────────────────

/**
 * award_game_win(p_event_id, p_user_id, p_note) (0024) → {points}. Admins + chairs. The person must have
 * checked in to the event (`not_checked_in`); once per (event, person) (`duplicate`).
 */
export async function awardGameWin(eventId: string, userId: string, note = ''): Promise<{ points: number }> {
  const r = one(await rpc<AnyRow | AnyRow[] | null>('award_game_win', { p_event_id: eventId, p_user_id: userId, p_note: note.trim() })) ?? {};
  emitChange();
  return { points: num(r.points) };
}

/** Who already got a game win at this event: ledger rows (manual, game_win, ref = the event). Admins can read the ledger. */
export async function adminEventGameWins(eventId: string): Promise<string[]> {
  const res = rows(await sb().from('ledger').select('user_id').eq('source', 'manual').eq('activity_id', 'game_win').eq('ref_id', eventId).limit(500)) as AnyRow[];
  return [...new Set((res ?? []).map((r) => str(r.user_id)))];
}

// ───────────────────────────── 0025: admin tools (staff) ─────────────────────────────

/** review_submissions_bulk (0025): approve many at once; each id runs review_submission's own rules. Partial success is normal. */
export async function reviewSubmissionsBulk(ids: string[]): Promise<BulkReviewResult> {
  if (!ids.length) fail('empty', 'Pick at least one submission.');
  if (ids.length > 100) fail('too_many', 'Approve at most 100 at a time.');
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('review_submissions_bulk', { p_ids: ids })) ?? {}) as AnyRow;
  emitChange();
  const results = Array.isArray(r.results) ? (r.results as AnyRow[]) : [];
  return {
    approved: num(r.approved),
    skipped: num(r.skipped),
    results: results.map((x) => ({ id: str(x.id), ok: x.ok === true, code: opt(x.code), message: opt(x.message) })),
  };
}

/** admin_event_checkins (0025) → who checked in, oldest first, with email + avatar (Door mode, Who came CSV). */
export async function adminEventCheckins(eventId: string): Promise<EventCheckin[]> {
  return ((await rpc<AnyRow[]>('admin_event_checkins', { p_event_id: eventId })) ?? []).map((r) => ({
    userId: str(pick(r, 'user_id')),
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    email: str(r.email),
    campus: str(r.campus) as CampusId,
    avatar: (opt(r.avatar) ?? 'yak') as AvatarId,
    look: toLook(r),
    checkedInAt: str(pick(r, 'checked_in_at')),
    points: num(r.points),
  }));
}

const arr = (v: unknown): AnyRow[] => (Array.isArray(v) ? (v as AnyRow[]) : []);

/** admin_stats (0025) → everything on Admin → Stats in one call. Staff only; participants only in the numbers. */
export async function adminStats(): Promise<AdminStats> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('admin_stats')) ?? {}) as AnyRow;
  const cyc = (r.cycle ?? {}) as AnyRow;
  const tot = (r.totals ?? {}) as AnyRow;
  const src = (r.sources ?? {}) as AnyRow;
  return {
    generatedAt: str(pick(r, 'generated_at')),
    goal: num(r.goal) || PRIZE.goal,
    cycle: { name: str(cyc.name), startsAt: str(pick(cyc, 'starts_at')), endsAt: str(pick(cyc, 'ends_at')) },
    totals: { participants: num(tot.participants), active30: num(tot.active30), points: num(tot.points), checkins: num(tot.checkins), approvals: num(tot.approvals) },
    signupsBefore: num(pick(r, 'signups_before')),
    signupsByWeek: arr(pick(r, 'signups_by_week')).map((w) => ({ week: str(w.week), count: num(w.count) })),
    events: arr(r.events).map((e) => ({
      id: str(e.id), title: str(e.title), campus: str(e.campus) as CampusId | 'all', kind: str(e.kind),
      startsAt: str(pick(e, 'starts_at')), going: num(e.going), came: num(e.came),
    })),
    campuses: arr(r.campuses).map((c) => ({
      campus: str(c.campus) as CampusId, members: num(c.members), active: num(c.active), points: num(c.points), perMember: num(pick(c, 'per_member')),
    })),
    milestones: arr(r.milestones).map((m) => ({ points: num(m.points), count: num(m.count) })),
    distribution: arr(r.distribution).map((d) => ({ label: str(d.label), min: num(d.min), count: num(d.count) })),
    sources: { event: num(src.event), digital: num(src.digital), referral: num(src.referral), staff: num(src.staff), removed: num(src.removed), ...(src.survey != null ? { survey: num(src.survey) } : {}) },
    badges: arr(r.badges).map((b) => ({ id: str(b.id), count: num(b.count) })),
    // 0030: per-event in-app survey ratings (missing before 0030).
    ...(Array.isArray(r.ratings) ? {
      ratings: arr(r.ratings).map((x) => ({ id: str(x.id), title: str(x.title), startsAt: str(pick(x, 'starts_at')), came: num(x.came), responses: num(x.responses), average: num(x.average) })),
    } : {}),
  };
}

/** admin_participants_export (0025) → every participant for the CSV. YACquest Chairs only. */
export async function adminParticipantsExport(): Promise<ParticipantExportRow[]> {
  return arr(await rpc<unknown>('admin_participants_export')).map((p) => ({
    displayName: str(pick(p, 'display_name')),
    handle: str(p.handle),
    email: str(p.email),
    campus: str(p.campus) as CampusId,
    points: num(p.points),
    badges: Array.isArray(p.badges) ? (p.badges as unknown[]).map(str) : [],
    eventsAttended: num(pick(p, 'events_attended')),
    joinedAt: str(pick(p, 'joined_at')),
    emailOptIn: pick(p, 'email_opt_in') !== false,
  }));
}

function toTemplate(r: AnyRow): AnnouncementTemplate {
  return {
    id: str(r.id),
    title: str(r.title),
    body: str(r.body),
    authorName: str(pick(r, 'author_name')),
    createdAt: str(pick(r, 'created_at')),
    canDelete: pick(r, 'can_delete') === true,
  };
}

export async function listAnnouncementTemplates(): Promise<AnnouncementTemplate[]> {
  return ((await rpc<AnyRow[]>('list_announcement_templates')) ?? []).map(toTemplate);
}

export async function saveAnnouncementTemplate(title: string, body: string): Promise<AnnouncementTemplate> {
  if (!title.trim() || title.trim().length > 80) fail('title', 'Give the template a name (up to 80 characters).');
  if (!body.trim() || body.trim().length > 1000) fail('body', 'The template message must be 1–1000 characters.');
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('save_announcement_template', { p_title: title.trim(), p_body: body.trim() })) ?? {}) as AnyRow;
  emitChange();
  return toTemplate(r);
}

export async function deleteAnnouncementTemplate(id: string): Promise<void> {
  await rpc('delete_announcement_template', { p_id: id });
  emitChange();
}

function toNote(r: AnyRow): PlayerNote {
  return { id: str(r.id), body: str(r.body), authorName: str(pick(r, 'author_name')), createdAt: str(pick(r, 'created_at')), canDelete: pick(r, 'can_delete') === true };
}

/** list_player_notes (0025) → private staff notes on a player, newest first. Staff only. */
export async function listPlayerNotes(userId: string): Promise<PlayerNote[]> {
  return ((await rpc<AnyRow[]>('list_player_notes', { p_user_id: userId })) ?? []).map(toNote);
}

export async function addPlayerNote(userId: string, body: string): Promise<PlayerNote> {
  if (!body.trim()) fail('body', 'Write a note first.');
  if (body.trim().length > 500) fail('body', 'Keep notes to 500 characters.');
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('add_player_note', { p_user_id: userId, p_body: body.trim() })) ?? {}) as AnyRow;
  emitChange();
  return toNote(r);
}

export async function deletePlayerNote(id: string): Promise<void> {
  await rpc('delete_player_note', { p_id: id });
  emitChange();
}

/** undo_points_change (0025): reverses one manual ledger row with a correcting row (once; this cycle only). */
export async function undoPointsChange(ledgerId: string): Promise<{ amount: number }> {
  const id = Number(ledgerId);
  if (!Number.isInteger(id)) fail('not_found', 'That points change wasn’t found.');
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('undo_points_change', { p_ledger_id: id })) ?? {}) as AnyRow;
  emitChange();
  return { amount: num(r.amount) };
}

// ───────────────────────────── 0026: participant extras ─────────────────────────────

/** send_event_followup_now (0026): staff, after check-in closes; once per event (`already_sent`, `not_ended`). */
export async function sendEventFollowupNow(eventId: string): Promise<EventFollowupStatus> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('send_event_followup_now', { p_event_id: eventId })) ?? {}) as AnyRow;
  emitChange();
  return { ...toFollowup(r), sentByName: me?.displayName };
}

/** mark_tour_done (0026). Never throws: the tour is also remembered on this device. */
export async function markTourDone(): Promise<void> {
  try {
    const at = await rpc<string | null>('mark_tour_done');
    if (me) me = { ...me, tourDoneAt: at ? String(at) : new Date().toISOString() };
  } catch (e) {
    console.warn('[YACquest] could not save the welcome tour (server without 0026?)', e);
  }
}

/** set_photo_wall_opt_out (0026). */
export async function setPhotoWallOptOut(optOut: boolean): Promise<User> {
  await rpc('set_photo_wall_opt_out', { p_opt_out: optOut });
  const u = await requireMe();
  me = { ...u, photoWallOptOut: optOut };
  notifyAuth(me);
  emitChange();
  return me;
}

/**
 * event_photos (0026): only photos the server allows on the wall. The `proofs` bucket is private; the
 * storage policy proofs_read_wall lets this signed-in user sign exactly those paths (1 hour).
 */
export async function eventPhotos(eventId: string): Promise<EventPhoto[]> {
  const list = (await rpc<AnyRow[] | null>('event_photos', { p_event_id: eventId })) ?? [];
  const urls = await signedUrls(list.map((r) => opt(pick(r, 'image_path'))));
  return list
    .map((r) => ({
      id: str(r.id),
      imageUrl: urls.get(str(pick(r, 'image_path'))) ?? '',
      displayName: str(pick(r, 'display_name')),
      campus: str(r.campus) as CampusId,
      createdAt: str(pick(r, 'created_at')),
      mine: r.mine === true,
    }))
    .filter((p) => p.imageUrl);
}

/** event_photo_counts (0026) → event id → photos on its wall. Empty if the server doesn't have 0026 yet. */
export async function eventPhotoCounts(): Promise<Record<string, number>> {
  try {
    const list = (await rpc<AnyRow[] | null>('event_photo_counts')) ?? [];
    return Object.fromEntries(list.map((r) => [str(pick(r, 'event_id')), num(r.photos)]));
  } catch {
    return {};
  }
}

/** set_photo_wall_hidden (0026): staff hide one photo from the wall (logged). */
export async function hideEventPhoto(submissionId: string): Promise<void> {
  await rpc('set_photo_wall_hidden', { p_id: submissionId, p_hidden: true });
  emitChange();
}

/** my_friends (0026): people who joined with my friend code. Safe fields only. */
export async function myFriends(): Promise<Friend[]> {
  return ((await rpc<AnyRow[] | null>('my_friends')) ?? []).map((r) => ({
    displayName: str(pick(r, 'display_name')),
    campus: str(r.campus) as CampusId,
    avatar: (opt(r.avatar) ?? 'yak') as AvatarId,
    look: toLook(r),
    joinedAt: str(pick(r, 'joined_at')),
    came: r.came === true,
    bonus: r.bonus === true,
  }));
}

// ───────────────────────────── 0028: pace, Wrapped + end-of-year, seasonal wardrobe ─────────────────────────────

/** admin_pace() (staff; participants only). The projection happens in src/lib/pace.ts. */
export async function adminPace(): Promise<PaceData> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('admin_pace')) ?? {}) as AnyRow;
  const cyc = (r.cycle ?? {}) as AnyRow;
  const list = (v: unknown): AnyRow[] => (Array.isArray(v) ? (v as AnyRow[]) : []);
  return {
    generatedAt: str(pick(r, 'generated_at')),
    goal: num(r.goal) || PRIZE.goal,
    prizeCount: num(pick(r, 'prize_count')) || PRIZE.count,
    cycle: { name: str(cyc.name), startsAt: str(pick(cyc, 'starts_at')), endsAt: str(pick(cyc, 'ends_at')) },
    weeks: strList(r.weeks),
    weeklyTotals: (Array.isArray(pick(r, 'weekly_totals')) ? (pick(r, 'weekly_totals') as unknown[]) : []).map(num),
    players: list(r.players).map((p) => ({ id: str(p.id), name: str(p.name), campus: str(p.campus) as CampusId, points: num(p.points), firstAt: opt(pick(p, 'first_at')) ?? null })),
    top: list(r.top).map((p) => ({
      id: str(p.id), name: str(p.name), campus: str(p.campus) as CampusId, points: num(p.points),
      cumulative: (Array.isArray(p.cumulative) ? (p.cumulative as unknown[]) : []).map(num),
    })),
  };
}

/** my_wrapped(). Error 'not_open' before Wrapped opens (YACquest Chairs can preview). */
export async function myWrapped(): Promise<WrappedData> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('my_wrapped')) ?? {}) as AnyRow;
  const optNum = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
  const mix = (r.mix ?? {}) as AnyRow;
  const best = pick<AnyRow | null>(r, 'best_month');
  const rare = pick<AnyRow | null>(r, 'rarest_badge');
  const st = r.staff as AnyRow | undefined;
  const order = new Map(BADGES.map((b, i) => [b.id, i]));
  return {
    cycleName: str(pick(r, 'cycle_name')),
    cycleEndsAt: str(pick(r, 'cycle_ends_at')),
    opensAt: str(pick(r, 'opens_at')),
    preview: !!r.preview,
    displayName: str(pick(r, 'display_name')),
    handle: str(r.handle),
    campus: pick<CampusId>(r, 'campus'),
    role: (str(r.role) || 'participant') as Role,
    avatar: (str(r.avatar) || 'yak') as AvatarId,
    look: toLook(r),
    points: num(r.points),
    eventsAttended: num(pick(r, 'events_attended')),
    favoriteCampus: (opt(pick(r, 'favorite_campus')) ?? null) as WrappedData['favoriteCampus'],
    favoriteKind: (opt(pick(r, 'favorite_kind')) ?? null) as WrappedData['favoriteKind'],
    bestMonth: best ? { month: str(best.month), points: num(best.points) } : null,
    // 0033: the server also lists the special Early Bird; the app counts the 16 core badges only.
    badgesEarned: strList(pick(r, 'earned_badge_ids')).filter((id) => order.has(id)).length,
    badgeTotal: BADGES.length,
    earnedBadgeIds: strList(pick(r, 'earned_badge_ids')).filter((id) => order.has(id)),
    rarestBadge: rare ? { id: str(rare.id), pct: num(rare.pct), holders: num(rare.holders) } : rare === null ? null : undefined,
    bestStreak: num(pick(r, 'best_streak')),
    friendsBrought: num(pick(r, 'friends_brought')),
    monthWins: num(pick(r, 'month_wins')),
    mix: { event: num(mix.event), digital: num(mix.digital), photos: num(mix.photos), quests: num(mix.quests), referral: num(mix.referral), staff: num(mix.staff) } as PointsMix,
    rankOverall: optNum(pick(r, 'rank_overall')),
    rankCampus: optNum(pick(r, 'rank_campus')),
    participants: optNum(r.participants),
    campusParticipants: optNum(pick(r, 'campus_participants')),
    topPctOverall: optNum(pick(r, 'top_pct_overall')),
    topPctCampus: optNum(pick(r, 'top_pct_campus')),
    staff: st
      ? {
          reviews: num(st.reviews), eventsHosted: num(pick(st, 'events_hosted')), checkinsAtHosted: num(pick(st, 'checkins_at_hosted')),
          announcements: num(st.announcements), heroCrowns: num(pick(st, 'hero_crowns')), councilBadges: num(pick(st, 'council_badges')),
          councilBadgeIds: strList(pick(st, 'council_badge_ids')),
        }
      : undefined,
  };
}

/** claim_seasonal_items(): records any seasonal item whose window is open today (any logged-in user). */
export async function claimSeasonalItems(): Promise<SeasonalClaim> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('claim_seasonal_items')) ?? {}) as AnyRow;
  const active = Array.isArray(r.active) ? (r.active as AnyRow[]) : [];
  const claimed = strList(r.claimed);
  if (claimed.length) emitChange();
  // 0041: {item id: ['2026-27', …]}; servers without 0041 don't send it.
  const seasons: Record<string, string[]> = {};
  if (r.seasons && typeof r.seasons === 'object' && !Array.isArray(r.seasons))
    for (const [k, v] of Object.entries(r.seasons as AnyRow)) seasons[k] = strList(v).sort();
  return { claimed, active: active.map((a) => ({ holiday: str(a.holiday), endsOn: str(pick(a, 'ends_on')) })), seasons };
}

/** eoy_checklist() (staff). */
export async function eoyChecklist(): Promise<EoyChecklist> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('eoy_checklist')) ?? {}) as AnyRow;
  const w = r.wrapped as AnyRow | null | undefined;
  const items = Array.isArray(r.items) ? (r.items as AnyRow[]) : [];
  return {
    cycleName: str(pick(r, 'cycle_name')),
    opensAt: str(pick(r, 'opens_at')),
    endsAt: str(pick(r, 'ends_at')),
    windowEndsAt: str(pick(r, 'window_ends_at')),
    inWindow: !!pick(r, 'in_window'),
    cycleEnded: !!pick(r, 'cycle_ended'),
    fulfillBy: str(pick(r, 'fulfill_by')),
    wrapped: w ? { sentAt: str(pick(w, 'sent_at')), notified: num(w.notified), emailed: num(w.emailed) } : null,
    items: items.map((i) => ({ id: str(i.id) as EoyItemId, done: !!i.done, doneAt: opt(pick(i, 'done_at')) ?? null, doneBy: opt(pick(i, 'done_by')) ?? null })),
  };
}

/** set_eoy_item() (staff; 'reset' = YACquest Chair after the cycle ends). */
export async function setEoyItem(item: EoyItemId | 'wrapped_sent', done: boolean): Promise<void> {
  await rpc('set_eoy_item', { p_item: item, p_done: done });
  emitChange();
}

// ───────────────────────────── 0030: in-app event feedback survey ─────────────────────────────

/** my_survey_status(p_event_id) → can I answer, did I already? */
export async function mySurveyStatus(eventId: string): Promise<EventSurveyStatus> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('my_survey_status', { p_event_id: eventId })) ?? {}) as AnyRow;
  return {
    eventId: str(pick(r, 'event_id')),
    title: str(r.title),
    startsAt: str(pick(r, 'starts_at')),
    endsAt: str(pick(r, 'ends_at')),
    checkedIn: pick(r, 'checked_in') === true,
    done: r.done === true,
    closesAt: str(pick(r, 'closes_at')),
    open: r.open === true,
    points: num(r.points),
  };
}

/**
 * submit_event_survey (0030): saves the answer and awards the points in one transaction (once per event).
 * Errors: not_found, not_attended, closed, rating, favorite, least_favorite, comments, duplicate.
 */
export async function submitEventSurvey(input: EventSurveyInput): Promise<{ points: number }> {
  const err = surveyError({ rating: input.rating, favorite: input.favorite, leastFavorite: input.leastFavorite, comments: input.comments });
  if (err) fail(err.code, err.message);
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('submit_event_survey', {
    p_event_id: input.eventId,
    p_rating: input.rating,
    p_favorite: cleanSurveyText(input.favorite),
    p_least_favorite: cleanSurveyText(input.leastFavorite),
    p_comments: cleanSurveyText(input.comments),
    p_anonymous: !!input.anonymous,
  })) ?? {}) as AnyRow;
  emitChange();
  return { points: num(r.points) };
}

/** admin_event_survey(p_event_id) (0030): staff only. Anonymous answers come without a name or campus. */
export async function adminEventSurvey(eventId: string): Promise<EventSurveyResults> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('admin_event_survey', { p_event_id: eventId })) ?? {}) as AnyRow;
  const avg = pick(r, 'average');
  return {
    eventId: str(pick(r, 'event_id')),
    title: str(r.title),
    startsAt: str(pick(r, 'starts_at')),
    attendees: num(r.attendees),
    responses: num(r.responses),
    average: avg === null || avg === undefined ? null : Number(avg),
    distribution: Array.isArray(r.distribution) ? (r.distribution as unknown[]).map(num) : [0, 0, 0, 0, 0],
    rows: arr(r.rows).map((x) => ({
      name: x.anonymous === true ? null : opt(x.name) ?? null,
      ...(x.anonymous !== true && opt(x.campus) ? { campus: str(x.campus) as CampusId } : {}),
      anonymous: x.anonymous === true,
      rating: num(x.rating),
      favorite: str(x.favorite),
      leastFavorite: str(pick(x, 'least_favorite')),
      comments: str(x.comments),
      createdAt: str(pick(x, 'created_at')),
    })),
  };
}

// ───────────────────────────── 0034: quick start (email confirmation) + promo ─────────────────────────────

/**
 * verify_email_token(p_token) — works logged in or out (the token is enough). Errors: invalid, used, expired.
 * Refreshes this browser's profile so the Home banner disappears right away.
 */
export async function verifyEmail(token: string): Promise<{ status: 'verified' | 'already' }> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('verify_email_token', { p_token: token.trim() })) ?? {}) as AnyRow;
  const s = await session().catch(() => null);
  if (s) {
    const u = await loadProfile(s.user).catch(() => null);
    if (u) notifyAuth(u);
  }
  emitChange();
  return { status: r.status === 'already' ? 'already' : 'verified' };
}

/** resend_verification_email() — 3 per hour (`rate_limit`), `already_verified` once confirmed. */
export async function resendVerification(): Promise<{ sentTo: string; resendsLeft: number }> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('resend_verification_email')) ?? {}) as AnyRow;
  return { sentTo: str(pick(r, 'sent_to')), resendsLeft: num(pick(r, 'resends_left')) };
}

/** reward_teaser() — anon OK: upcoming special series within 14 days. Empty on a server without 0034. */
export async function rewardTeaser(): Promise<RewardTeaser[]> {
  try {
    return arr(await rpc<AnyRow[] | null>('reward_teaser')).map((t) => ({
      outfitSet: str(pick(t, 'outfit_set')),
      name: str(t.name),
      emoji: str(t.emoji) || '🎁',
      startsAt: str(pick(t, 'starts_at')),
      events: arr(t.events).map((e) => ({ campus: (str(e.campus) || 'all') as CampusId | 'all', startsAt: str(pick(e, 'starts_at')) })),
    }));
  } catch {
    return [];
  }
}

/** reward_scoreboard() — the live series' participant check-ins per campus (null = no series right now). */
export async function rewardScoreboard(): Promise<RewardScoreboard | null> {
  let r: AnyRow | null;
  try {
    r = one(await rpc<AnyRow | AnyRow[] | null>('reward_scoreboard'));
  } catch (e) {
    if (e instanceof ApiError && e.code === 'network') throw e;
    return null; // server without 0034
  }
  if (!r || !r.campuses) return null;
  return {
    outfitSet: str(pick(r, 'outfit_set')),
    name: str(r.name),
    ...(opt(r.campaign) ? { campaign: str(r.campaign) } : {}),
    emoji: str(r.emoji) || '🎁',
    startsAt: str(pick(r, 'starts_at')),
    endsAt: str(pick(r, 'ends_at')),
    events: num(r.events),
    campuses: arr(r.campuses).map((c) => ({ campus: str(c.campus) as CampusId, count: num(c.count) })),
  };
}

/** admin_event_recap(p_event_id) — staff: the Instagram recap card's numbers + up to 12 characters (no names). */
export async function adminEventRecap(eventId: string): Promise<EventRecap> {
  const r = (one(await rpc<AnyRow | AnyRow[] | null>('admin_event_recap', { p_event_id: eventId })) ?? {}) as AnyRow;
  const w = r.reward as AnyRow | null | undefined;
  return {
    eventId: str(pick(r, 'event_id')),
    title: str(r.title),
    location: str(r.location),
    venue: str(r.venue),
    campus: (str(r.campus) || 'all') as EventRecap['campus'],
    startsAt: str(pick(r, 'starts_at')),
    endsAt: str(pick(r, 'ends_at')),
    attendees: num(r.attendees),
    ...(w ? { reward: { itemLabel: str(pick(w, 'item_label')), limit: num(w.limit), outfitSet: str(pick(w, 'outfit_set')), given: num(w.given), passName: str(pick(w, 'pass_name')) || 'Coffee Pass', emoji: str(w.emoji) || '☕', ...(opt(w.campaign) ? { campaign: str(w.campaign) } : {}) } } : {}),
    characters: arr(r.characters).map((c) => ({ avatar: (str(c.avatar) || 'yak') as AvatarId, look: toLook(c) })),
  };
}

/** Admin → Stats: how many participants confirmed their email (null on a server without 0034). */
export async function adminVerificationStats(): Promise<{ participants: number; verified: number } | null> {
  const [all, ok] = await Promise.all([
    sb().from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'participant'),
    sb().from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'participant').not('email_verified_at', 'is', null),
  ]);
  if (all.error || ok.error) return null;
  return { participants: all.count ?? 0, verified: ok.count ?? 0 };
}
