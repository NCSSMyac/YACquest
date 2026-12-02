/**
 * YACquest API client.
 *
 * RIGHT NOW this is a MOCK: data lives in the browser (localStorage) and is seeded
 * with ~300 fake participants so screens behave like the real thing.
 *
 * WHEN THE BACKEND IS READY: keep every exported function name and return type,
 * and replace the body with a `fetch()` to the matching endpoint in the
 * "Data Model & API Contract" doc. Screens import only from this file, so nothing
 * else has to change. Rules marked "SERVER RULE" must also be enforced by the backend —
 * the front end checks are only for friendly error messages.
 */
import { ADMIN_NEAR_GOAL_POINTS, CAPS, CAMPUSES, CYCLE, MAX_CHAIRS, PRIZE, SEASONAL, TIER_POINTS, WRAPPED, type CampusId } from '../config';
import { activeHolidays, holidayOfItem, openWindow, nyDate, outOfSeasonMessage, seasonOf, seasonalItems, seasonalNoticeTitle, wearableNow } from '../lib/seasonal';
import { wrappedWindow } from '../lib/wrapped';
import { ACTIVITIES, ONCE_PER_CYCLE, activityById } from '../lib/activities';
import { EVENT_KINDS, kindInfo } from '../lib/eventKinds';
import { BADGES } from '../lib/badges';
import { COSMETICS, cosmeticById, type UnlockRule } from '../lib/cosmetics';
import { HERO_ITEMS, HOSTED_EVENT_MIN_CHECKINS, STAFF_BADGES, STAFF_COSMETICS, isLegendaryAvatar, staffCosmeticById, staffGrantById, type StaffRule } from '../lib/staffRewards';
import { monthName } from '../lib/format';
import { yakPunOfTheWeek } from '../lib/yakPuns';
import { fmtEventTime, reminderTitle } from '../lib/todayEvent';
import { announcementError, claimContactError, cleanSurveyUrl, isEmail, surveyUrlError } from '../lib/validate';
import { followupDue, checkInClosesAt, emailEventTime, emailEventWhen, missedBody, missedEmailText, missedTitle, nextEventFor, thanksBody, thanksTitle } from '../lib/followups';
import type {
  PreapprovedAddResult,
  PreapprovedAdmin,
  PreapprovedStatus,
  AnnouncementAudience,
  AnnouncementEmailCap,
  AnnouncementSendResult,
  AudienceCount,
  AudienceEmailReason,
  Activity,
  AdminAction,
  AppNotification,
  AvatarId,
  CampusCupRow,
  ClaimContact,
  Dashboard,
  EmailKind,
  EmailLogRow,
  LeaderRow,
  LedgerEntry,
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
  AnnouncementInput,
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
  EventSurveyInput,
  EventSurveyResults,
  EventSurveyStatus,
  EmailCampaignStat,
  EmailHistoryRow,
  EmailQueueStatus,
  EmailRecipientRow,
  EmailStats,
  EmailStatus,
  MyEmailStatus,
  EmailHealth,
  EmailHealthReason,
  EmailPrefs,
  UnsubscribeResult,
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
import { DEFAULT_CAMPAIGN, DEFAULT_REWARD_ITEM, DEFAULT_REWARD_MESSAGE, OUTFIT_SETS, campaignInputError, campaignSlug, genSecretWord, passValidUntil, rewardInputError } from '../lib/rewardEvents';
import { isVerified } from '../lib/quickstart';
import { MAX_ACCESSORIES, accessoriesOf, filterLook, firstClash, joinAccessories } from '../lib/accessories';
import { PREAPPROVED_MAX, normEmail } from '../lib/preapproved';
import { ANNOUNCE_DEFAULTS, ANNOUNCE_LIMITS, capReachedMessage, countsTowardCap, weekEndNewYork } from '../lib/announceSafeguards';
import { questOpen, seriesWindowOpen } from '../lib/promo';
import { PROMO, VERIFY } from '../config';
import { SPECIAL_BADGES } from '../lib/badges';
import { BUDGET, RETENTION, SENSITIVE_BODY_KINDS, emailPriority, emailTypeOf, isParticipantKind, parseUnsubKind, planBatch, sendBeforeFor } from '../../supabase/functions/_shared/emailCore';
import { announcementEmail, emailKindOn, emailLayout, emailTypeOffError, isParticipantEmail, prizeInfoEmail, renderForRecipient } from '../lib/emailRender';
import { emailPrefsOf } from '../lib/emailWording';
import { fillValues, firstName, renderFillIns } from '../lib/emailFill';
import { SURVEY_LIMITS, SURVEY_POINTS, cleanSurveyText, surveyClosesAt, surveyError, surveyWindowOpen } from '../lib/eventSurvey';

// ───────────────────────────── errors ─────────────────────────────

import { scrubText, type BugContext } from '../lib/bugContext';
import { ApiError, emitChange, subscribe } from './shared';
import { NAME_NOT_ALLOWED, nameIsClean } from '../lib/nameFilter';
export { subscribe } from './shared';
export type { AdminOverview, AdminUserRow, EventInput, QueueItem, SignupInput, SignupResult, TeamMember } from './shared';
import type { AdminOverview, AdminUserRow, EventInput, QueueItem, SignupInput, SignupResult, TeamMember } from './shared';

/** True in the browser-only demo. Screens use it to show demo hints. */
export const isMock: boolean = true;

const fail = (code: string, message: string): never => {
  throw new ApiError(code, message);
};

// ───────────────────────────── storage ─────────────────────────────

interface Db {
  version: number;
  users: User[];
  events: YacEvent[];
  submissions: Submission[];
  ledger: LedgerEntry[];
  claims: PrizeClaim[];
  notifications: AppNotification[];
  suggestions: PrizeSuggestion[];
  archives: { cycle: string; archivedAt: string; ledgerRows: number; winners: PrizeClaim[] }[];
  reportSettings: ReportSettings;
  /** Emails waiting to go out / already sent (the real one is the email_outbox table). */
  outbox: OutboxRow[];
  /** Append-only admin action log, oldest first. */
  actions: AdminAction[];
  /** Admin announcements (the real one is the announcements table). */
  announcements: Announcement[];
  /** General feedback (the real one is the feedback table). */
  feedback: { id: string; userId: string; category: FeedbackCategory; message: string; anonymous?: boolean; status: 'new' | 'reviewed'; reviewedBy?: string; reviewedAt?: string; createdAt: string; context?: BugContext }[];
  // ── staff-only rewards (0020) ──
  /** Hero of the Week reigns, oldest first (the real one is hero_reigns). endedAt unset = current. */
  heroReigns: { id: string; userId: string; note: string; crownedAt: string; crownedBy: string; endedAt?: string }[];
  /** Chair grants (the real one is staff_grants). */
  staffGrants: { userId: string; rewardId: string; grantedBy: string; grantedAt: string }[];
  /** event id → creator user id (events.created_by). */
  eventCreators: Record<string, string>;
  /** announcement id → sender user id (announcements.created_by). */
  announcementSenders: Record<string, string>;
  /** 0038: announcement id → its in-app notification ids (notifications.announcement_id). */
  announcementNotifs?: Record<string, string[]>;
  /** 0038: the weekly cap on all-member emails + the cancel window (app_config). */
  announceSettings?: { weeklyCap: number; holdMinutes: number };
  /** user id → last normal character, restored if a Golden Yak goes back to participant (profiles.normal_avatar). */
  normalAvatars: Record<string, AvatarId>;
  /** 0022: event RSVPs (the real one is event_rsvps). */
  rsvps: { eventId: string; userId: string; createdAt: string }[];
  /** 0024: `${eventId}:${userId}` for every RSVP reminder already sent (the real one is event_reminders_sent). */
  remindersSent: string[];
  /** 0025: saved announcement templates (the real one is announcement_templates). Optional: older demo data has none. */
  templates?: { id: string; title: string; body: string; createdBy: string; createdAt: string }[];
  /** 0025: private staff notes on players (the real one is player_notes). */
  playerNotes?: { id: string; userId: string; authorId: string; body: string; createdAt: string }[];
  /** 0026: event id → follow-up marker (the real one is event_followups_sent). sentBy unset = automatic. */
  followups?: Record<string, { sentAt: string; sentBy?: string; attended: number; missed: number; emailed: number }>;
  /** 0026: submission id → staff moderation (submissions.wall_hidden_at / wall_hidden_by). */
  wallHidden?: Record<string, { at: string; by: string }>;
  /** 0028: owned seasonal items (the real one is seasonal_unlocks). They stay in the Collection; 0041: wearable only during their window. */
  seasonalUnlocks?: { userId: string; itemId: string; at: string }[];
  /** 0041: which seasons ('2026-27') each seasonal item was collected in (the real one is seasonal_collections). */
  seasonalCollections?: { userId: string; itemId: string; season: string; at: string }[];
  /** 0041: New York day the closed-seasonal-items cleanup last ran (the real one is seasonal_cleanup_runs). */
  seasonalCleanupDay?: string;
  /** 0028: cycle name → "Wrapped is here" marker (the real one is wrapped_sends). */
  wrappedSends?: Record<string, { sentAt: string; notified: number; emailed: number }>;
  /** 0028: end-of-year checklist for this cycle (the real one is eoy_checklist). */
  eoy?: Partial<Record<EoyItemId, { done: boolean; by?: string; at?: string }>>;
  /** 0029: id of the active cycle (the real one is cycles.is_active). Unset = the first cycle. */
  cycleId?: string;
  /** 0029: event id → the cycle it belongs to (events.cycle_id). Unset = the active cycle. */
  eventCycles?: Record<string, string>;
  /** 0030: in-app event survey answers (the real one is event_surveys). */
  surveys?: { id: string; eventId: string; userId: string; rating: number; favorite: string; leastFavorite: string; comments: string; anonymous: boolean; createdAt: string }[];
  /** 0032: one row per recipient (the real one is email_messages). */
  messages?: MessageRow[];
  /** 0032: opens / clicks / bounces / unsubscribes (the real one is email_events). */
  emailEvents?: { messageId?: string; userId?: string; type: 'open' | 'click' | 'bounce' | 'unsubscribe' | 'complaint'; url?: string; detail?: string; createdAt: string }[];
  /** 0032: user id → unsubscribe token (the real one is email_unsub_tokens). */
  unsubTokens?: Record<string, string>;
  /** 0032: user id → when their address started bouncing (profiles.email_bounced / email_bounced_at). */
  emailBounced?: Record<string, string>;
  /** 0032: last sender run (the real one is email_runs). */
  emailRunAt?: string;
  /** 0037: last retention purge (the real one is email_purge_runs). */
  emailPurgeAt?: string;
  /** 0033: event id → special reward (the real one is event_rewards). */
  eventRewards?: Record<string, EventReward & { secretWord: string }>;
  /** 0033: reward passes (the real one is reward_passes). `series` = outfit set. */
  rewardPasses?: { eventId: string; userId: string; series: string; passNo: number; createdAt: string; usedAt?: string; usedBy?: 'self' | 'staff' }[];
  /** 0033: owned event outfit items (the real one is event_unlocks). */
  eventUnlocks?: { userId: string; itemId: string; eventId: string; at: string; seenAt?: string }[];
  /** 0034: confirmation links (the real one is email_verify_tokens, hashed; the demo keeps the token). */
  verifyTokens?: { token: string; userId: string; email: string; reason: 'signup' | 'resend'; createdAt: string; expiresAt: string; usedAt?: string }[];
  /** 0034: reusable limited reward campaigns (the real one is reward_campaigns). */
  campaigns?: RewardCampaign[];
  /** 0040: pre-approved admin emails (the real one is admin_preapproved). Entries are kept once used. */
  preapproved?: { email: string; addedBy?: string; addedAt: string; usedAt?: string; usedBy?: string }[];
  seq: number;
}

const FIRST_CYCLE = 'cycle_1';
/** 0029: the cycle an event belongs to (events.cycle_id). */
const eventCycle = (d: Db, eventId: string) => d.eventCycles?.[eventId] ?? d.cycleId ?? FIRST_CYCLE;
const inActiveCycle = (d: Db, eventId: string) => eventCycle(d, eventId) === (d.cycleId ?? FIRST_CYCLE);

interface OutboxRow extends EmailLogRow {
  text: string;
  html: string;
  dedupeKey: string;
  /** 0037: contents emptied for privacy (email_outbox.body_purged_at). */
  bodyPurgedAt?: string;
}

/** 0032: one email to one person (email_messages). Status 'pending' = queued. */
interface MessageRow {
  id: string;
  outboxId?: string;
  kind: string;
  campaignId: string;
  campaignLabel: string;
  userId?: string;
  email: string;
  subject: string;
  text: string;
  html: string;
  priority: number;
  sendBefore?: string | null;
  /** 0038: held until then (email_messages.not_before: the announcement's cancel window). */
  notBefore?: string;
  status: EmailStatus;
  attempts: number;
  sentAt?: string;
  error?: string;
  createdAt: string;
  /** 0037: contents emptied for privacy (email_messages.body_purged_at). */
  bodyPurgedAt?: string;
}

const DB_KEY = 'yacquest-db-v1';
/** app_config.app_url (0028): links in emails. */
const APP_URL = 'https://ncssmyac.github.io/YACquest/';
const SESSION_KEY = 'yacquest-session';
const DB_VERSION = 16;

let db: Db | null = null;

function load(): Db {
  if (db) return db;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Db;
      if (parsed.version === DB_VERSION) return (db = parsed);
    }
  } catch {
    /* storage unavailable or corrupt — fall through to a fresh seed */
  }
  db = seed();
  save();
  return db;
}

function save() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    /* quota exceeded or private mode: keep working in memory */
  }
  emitChange();
}

const delay = (ms = 120 + Math.random() * 180) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const nextId = (prefix: string) => `${prefix}_${(++load().seq).toString(36)}`;

// ───────────────────────────── session ─────────────────────────────

function sessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return memorySession;
  }
}
let memorySession: string | null = null;
function setSession(id: string | null) {
  memorySession = id;
  try {
    if (id) localStorage.setItem(SESSION_KEY, id);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function me(): User {
  const id = sessionUserId();
  const user = id ? load().users.find((u) => u.id === id) : undefined;
  if (!user) return fail('unauthenticated', 'Please log in again.');
  return user;
}

function requireRole(...roles: Role[]): User {
  const user = me();
  if (!roles.includes(user.role)) fail('forbidden', 'You do not have access to that.');
  return user;
}

/** Admins and chairs manage every campus. */
const canManage = (admin: User, _target?: { campus: CampusId }) => admin.role === 'admin' || admin.role === 'chair';

// ───────────────────────────── points helpers ─────────────────────────────

function pointsByUser(): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of load().ledger) totals.set(row.userId, (totals.get(row.userId) ?? 0) + row.amount);
  return totals;
}
const pointsOf = (userId: string) =>
  load().ledger.reduce((sum, r) => (r.userId === userId ? sum + r.amount : sum), 0);

function rankedParticipants(campus?: CampusId): LeaderRow[] {
  const totals = pointsByUser();
  return load()
    .users.filter((u) => u.role === 'participant' && (!campus || u.campus === campus))
    .map((u) => ({ userId: u.id, displayName: u.displayName, campus: u.campus, avatar: u.avatar, points: totals.get(u.id) ?? 0, look: u.look }))
    .sort((a, b) => b.points - a.points || a.displayName.localeCompare(b.displayName))
    .map((r, i, arr) => ({
      ...r,
      // ties share a rank (1, 2, 2, 4)
      rank: i > 0 && arr[i - 1].points === r.points ? -1 : i + 1,
    }))
    .map((r, i, arr) => {
      if (r.rank !== -1) return r;
      let j = i;
      while (arr[j].rank === -1) j--;
      return { ...r, rank: arr[j].rank };
    });
}

function notify(userId: string, kind: NotificationKind, title: string, body: string): string {
  const id = nextId('ntf');
  load().notifications.unshift({ id, userId, kind, title, body, read: false, createdAt: now() });
  return id;
}

/**
 * SERVER RULE: the only way points change. Appends to the ledger, then checks the prize race.
 * In production, the claim insert must be a single transaction with a unique (cycle, spot)
 * constraint so two people crossing at once can't both take the last spot.
 */
function addLedger(entry: Omit<LedgerEntry, 'id' | 'createdAt'>, createdAt = now()): string {
  const d = load();
  const id = nextId('led');
  d.ledger.push({ ...entry, id, createdAt });
  refreshPrizeRace();
  return id;
}

/** When did this user most recently cross the goal (walking their ledger in order)? null if not at/above it. */
function crossedGoalAt(userId: string): string | null {
  let sum = 0;
  let at: string | null = null;
  for (const row of load().ledger) {
    if (row.userId !== userId) continue;
    const before = sum;
    sum += row.amount;
    if (sum >= PRIZE.goal && before < PRIZE.goal) at = row.createdAt;
    else if (sum < PRIZE.goal) at = null;
  }
  return sum >= PRIZE.goal ? at : null;
}

/** SERVER RULE (refresh_prize_race): revoke claims that fell below the goal, then refill open spots. */
function refreshPrizeRace() {
  const d = load();
  const totals = pointsByUser();
  for (const c of d.claims) {
    if (c.status === 'revoked' || c.status === 'fulfilled') continue;
    if ((totals.get(c.userId) ?? 0) < PRIZE.goal) {
      c.status = 'revoked';
      c.revokedAt = now();
      c.revokeReason = 'Points fell below the goal after a correction';
      logAction('prize_revoked', { displayName: c.displayName }, { spot: c.spot, reason: c.revokeReason });
      notify(c.userId, 'prize_update', 'Prize spot revoked', `Your points dropped below ${PRIZE.goal} after a correction, so spot #${c.spot} reopened. Earn it back to qualify again.`);
    }
  }
  const active = d.claims.filter((c) => c.status !== 'revoked');
  const activeUsers = new Set(active.map((c) => c.userId));
  const taken = new Set(active.map((c) => c.spot));
  const free: number[] = [];
  for (let n = 1; n <= PRIZE.count; n++) if (!taken.has(n)) free.push(n);
  if (!free.length) return;
  const eligible = d.users
    .filter((u) => u.role === 'participant' && !activeUsers.has(u.id) && (totals.get(u.id) ?? 0) >= PRIZE.goal && isVerified(u)) // 0034: confirmed email only
    .map((u) => ({ u, at: crossedGoalAt(u.id) ?? now() }))
    .sort((a, b) => a.at.localeCompare(b.at));
  // 0034: past the goal but not confirmed → one nudge
  for (const u of d.users) {
    if (u.role !== 'participant' || isVerified(u) || (totals.get(u.id) ?? 0) < PRIZE.goal) continue;
    if (d.notifications.some((n) => n.userId === u.id && n.title === 'Confirm your email to claim a prize spot')) continue;
    notify(u.id, 'prize_update', 'Confirm your email to claim a prize spot', `You reached ${PRIZE.goal} points! Tap the link in your YACquest confirmation email (or “Resend email” in the red bar at the top of the app) to claim an open spot.`);
  }
  for (const { u, at } of eligible) {
    const spot = free.shift();
    if (spot == null) break;
    const claim: PrizeClaim = { spot, userId: u.id, displayName: u.displayName, campus: u.campus, qualifiedAt: at, status: 'qualified' };
    d.claims.push(claim);
    prizeAlert('prize_qualified', claim);
    notify(u.id, 'prize_qualified', `You won spot #${spot}!`, `You reached ${PRIZE.goal} points and claimed a ${PRIZE.name}. Open Prize to send your delivery info.`);
  }
}

const weekStart = (iso: string) => {
  const d = new Date(iso);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
};

const strip = (e: YacEvent, includePassword: boolean): YacEvent => (includePassword ? e : { ...e, password: undefined });

// ───────────────────────────── auth ─────────────────────────────

export async function currentUser(): Promise<User | null> {
  queueEventReminders(); // 0024: the demo has no cron, so reminders go out when the app loads
  queueEventFollowups(); // 0026: same for event follow-ups
  queueWrappedNotifications(); // 0028: same for "Your YACquest Wrapped is here!"
  const id = sessionUserId();
  return load().users.find((u) => u.id === id) ?? null;
}

export async function login(handle: string, password: string): Promise<User> {
  await delay();
  // MOCK: any non-empty password works. Real auth lives on the backend.
  if (!handle.trim() || !password) fail('invalid', 'Enter your username and password.');
  const user = load().users.find((u) => u.handle.toLowerCase() === handle.trim().toLowerCase() || u.email.toLowerCase() === handle.trim().toLowerCase());
  if (!user) return fail('invalid', 'That username and password don’t match.');
  setSession(user.id);
  save();
  return user;
}

export async function logout(): Promise<void> {
  setSession(null);
  save();
}


export async function signup(input: SignupInput): Promise<SignupResult> {
  await delay();
  const d = load();
  if (!input.acceptedRules) fail('rules', 'Please read and accept the rules.');
  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(input.handle)) fail('handle', 'Username: 3–20 letters, numbers, dots or underscores.');
  if (input.displayName.trim().length < 2 || input.displayName.length > 24) fail('displayName', 'Display name: 2–24 characters.');
  if (!nameIsClean(input.handle)) fail('handle', NAME_NOT_ALLOWED);
  if (!nameIsClean(input.displayName)) fail('displayName', NAME_NOT_ALLOWED);
  if (!/^\S+@\S+\.\S+$/.test(input.email)) fail('email', 'Enter a valid email.');
  if (input.password.length < 8) fail('password', 'Password must be at least 8 characters.');
  if (d.users.some((u) => u.handle.toLowerCase() === input.handle.toLowerCase())) fail('handle', 'That username is taken.');
  if (d.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) fail('email', 'An account with that email already exists.');
  let referredBy: string | undefined;
  if (input.friendCode?.trim()) {
    const ref = d.users.find((u) => u.friendCode.toLowerCase() === input.friendCode!.trim().toLowerCase());
    if (!ref) fail('friendCode', 'We couldn’t find that friend code.');
    referredBy = ref!.id;
  }
  const user: User = {
    id: nextId('usr'),
    handle: input.handle,
    displayName: input.displayName.trim(),
    email: input.email.trim(),
    campus: input.campus,
    role: 'participant',
    avatar: input.avatar,
    friendCode: makeFriendCode(),
    referredBy,
    createdAt: now(),
    emailOptIn: input.emailOptIn ?? true,
    // 0039: the sign-up box sets all three email choices
    emailPrefs: { announcements: input.emailOptIn ?? true, events: input.emailOptIn ?? true, wrapped: input.emailOptIn ?? true },
    tourDoneAt: null,
    photoWallOptOut: false,
    // 0034 quick start: playing right away, email confirmed later (#/verify?t=…)
    emailVerified: false,
    emailVerifiedAt: null,
  };
  d.users.push(user);
  notify(user.id, 'announcement', 'Welcome to YACquest!', `Earn points all year. The first ${PRIZE.count} people to reach ${PRIZE.goal} win a ${PRIZE.name}.`);
  queueVerification(user, 'signup');
  setSession(user.id);
  save();
  return { user, needsEmailConfirmation: false };
}

/** Mock has no email step. */
export async function resendConfirmation(_email: string): Promise<void> {
  await delay(300);
}

/** Called after the user follows a password-reset link. */
export async function updatePassword(newPassword: string): Promise<void> {
  await delay();
  me();
  if (newPassword.length < 8) fail('password', 'Password must be at least 8 characters.');
}

/** Notifies when someone logs in or out. Returns an unsubscribe function. */
export function onAuthChange(cb: (user: User | null) => void): () => void {
  let last = sessionUserId();
  return subscribe(() => {
    const id = sessionUserId();
    if (id !== last) {
      last = id;
      cb(id ? load().users.find((u) => u.id === id) ?? null : null);
    }
  });
}

/** Always resolves, so the form never reveals whether an email has an account. */
export async function requestPasswordReset(_email: string): Promise<void> {
  await delay(400);
}

export async function updateProfile(patch: Partial<Pick<User, 'displayName' | 'avatar' | 'emailOptIn'>>): Promise<User> {
  await delay();
  const user = me();
  if (patch.displayName !== undefined && (patch.displayName.trim().length < 2 || patch.displayName.length > 24))
    fail('displayName', 'Display name: 2–24 characters.');
  if (patch.displayName !== undefined && !nameIsClean(patch.displayName)) fail('displayName', NAME_NOT_ALLOWED);
  // SERVER RULE (update_profile, 0020): the Legendary Golden Yak only for staff who unlocked it.
  if (patch.avatar && isLegendaryAvatar(patch.avatar) && !legendaryFor(user.id)) fail('avatar', 'Pick one of the avatars.');
  if (patch.avatar && isLegendaryAvatar(patch.avatar) && !isLegendaryAvatar(user.avatar)) load().normalAvatars[user.id] = user.avatar;
  Object.assign(user, patch, patch.displayName ? { displayName: patch.displayName.trim() } : {});
  // SERVER RULE (0039 trigger): the single switch sets all three email choices
  if (patch.emailOptIn !== undefined) setEmailPrefsOf(user, { announcements: patch.emailOptIn, events: patch.emailOptIn, wrapped: patch.emailOptIn });
  for (const c of load().claims) if (c.userId === user.id) c.displayName = user.displayName;
  save();
  return user;
}

/** SERVER RULE (0039 trigger profiles_email_prefs_sync): email_opt_in = any of the three on. */
function setEmailPrefsOf(u: User, prefs: EmailPrefs) {
  u.emailPrefs = { ...prefs };
  u.emailOptIn = prefs.announcements || prefs.events || prefs.wrapped;
}

/** SERVER RULE (set_my_email_prefs, 0039): the person's own choices; omitted keys stay as they are. */
export async function setEmailPrefs(patch: Partial<EmailPrefs>): Promise<User> {
  await delay();
  const user = me();
  const cur = emailPrefsOf(user);
  setEmailPrefsOf(user, {
    announcements: patch.announcements ?? cur.announcements,
    events: patch.events ?? cur.events,
    wrapped: patch.wrapped ?? cur.wrapped,
  });
  save();
  return user;
}

// ───────────────────────────── participant ─────────────────────────────

export async function getDashboard(): Promise<Dashboard> {
  await delay();
  queueEventReminders();
  queueEventFollowups();
  queueWrappedNotifications();
  const d = load();
  const user = me();
  const overall = rankedParticipants();
  const campus = rankedParticipants(user.campus);
  return {
    user,
    points: pointsOf(user.id),
    rankOverall: overall.find((r) => r.userId === user.id)?.rank ?? 0,
    rankCampus: campus.find((r) => r.userId === user.id)?.rank ?? 0,
    participants: overall.length,
    prize: prizeStatusSync(),
    myClaim: d.claims.find((c) => c.userId === user.id && c.status !== 'revoked'),
    recentSubmissions: d.submissions.filter((s) => s.userId === user.id).slice(-5).reverse(),
    recentLedger: d.ledger.filter((l) => l.userId === user.id).slice(-8).reverse(),
    unreadCount: d.notifications.filter((n) => n.userId === user.id && !n.read).length,
    daysLeft: Math.max(0, Math.ceil((new Date(CYCLE.end).getTime() - Date.now()) / 86_400_000)),
    referralsUsed: d.ledger.filter((l) => l.userId === user.id && l.activityId === 'bring_new_alum').length,
    messages: d.notifications.filter((n) => n.userId === user.id && n.kind === 'announcement').slice(0, 3),
    streak: streakFor(user.id),
  };
}

export async function listActivities(): Promise<Activity[]> {
  return ACTIVITIES;
}

export async function listEvents(scope: 'upcoming' | 'past' | 'all' = 'all'): Promise<(YacEvent & { checkedIn: boolean; surveyDone?: boolean } & EventRsvpInfo)[]> {
  await delay();
  const d = load();
  const user = me();
  const t = Date.now();
  const isAdmin = user.role !== 'participant';
  return d.events
    // SERVER RULE (list_events / events.cycle_id): participants see the active cycle's events only.
    .filter((e) => inActiveCycle(d, e.id))
    .filter((e) => {
      const closes = new Date(e.endsAt).getTime() + e.checkInGraceMinutes * 60_000;
      if (scope === 'upcoming') return closes >= t;
      if (scope === 'past') return closes < t;
      return true;
    })
    .sort((a, b) => (scope === 'past' ? b.startsAt.localeCompare(a.startsAt) : a.startsAt.localeCompare(b.startsAt)))
    .map((e) => ({
      ...strip(e, isAdmin && canManage(user)),
      checkedIn: d.ledger.some((l) => l.userId === user.id && l.source === 'checkin' && l.refId === e.id),
      goingCount: d.rsvps.filter((r) => r.eventId === e.id).length,
      myRsvp: d.rsvps.some((r) => r.eventId === e.id && r.userId === user.id),
      // 0030: did I already answer this event's in-app survey?
      surveyDone: (d.surveys ?? []).some((s) => s.eventId === e.id && s.userId === user.id),
      // 0033 (event_rewards_public): never the secret word or pass counts here
      ...(d.eventRewards?.[e.id] ? { reward: withCampaign(publicReward(d.eventRewards[e.id])) } : {}),
    }));
}

// ───────────────────────────── 0022: RSVPs ─────────────────────────────

/** SERVER RULE (set_rsvp, 0022): anyone signed in; toggling (on or off) closes when the event starts. No points. */
export async function setRsvp(eventId: string, going: boolean): Promise<{ going: boolean; goingCount: number }> {
  await delay(80);
  const user = me();
  const d = load();
  const e = d.events.find((x) => x.id === eventId);
  // SERVER RULE (set_rsvp, 0022): only the active cycle's events.
  if (!e || !inActiveCycle(d, e.id)) return fail('not_found', 'That event no longer exists.');
  if (Date.now() >= new Date(e.startsAt).getTime()) fail('closed', 'RSVPs close when the event starts.');
  const has = d.rsvps.some((r) => r.eventId === eventId && r.userId === user.id);
  if (going && !has) d.rsvps.push({ eventId, userId: user.id, createdAt: now() });
  if (!going && has) d.rsvps = d.rsvps.filter((r) => !(r.eventId === eventId && r.userId === user.id));
  save();
  return { going, goingCount: d.rsvps.filter((r) => r.eventId === eventId).length };
}

const checkedInAt = (userId: string, eventId: string) =>
  load().ledger.some((l) => l.userId === userId && l.source === 'checkin' && l.refId === eventId);

/** SERVER RULE (admin_event_rsvps, 0022): admins + chairs; oldest RSVP first, with whether they checked in. */
export async function adminEventRsvps(eventId: string): Promise<EventRsvp[]> {
  await delay();
  const user = me();
  if (user.role === 'participant') fail('forbidden', 'Only admins and YACquest Chairs can see who’s going.');
  const d = load();
  if (!d.events.some((e) => e.id === eventId)) fail('not_found', 'That event no longer exists.');
  return d.rsvps
    .filter((r) => r.eventId === eventId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((r) => {
      const u = d.users.find((x) => x.id === r.userId);
      return u ? [{ userId: u.id, displayName: u.displayName, handle: u.handle, campus: u.campus, email: u.email, rsvpAt: r.createdAt, checkedIn: checkedInAt(u.id, eventId) }] : [];
    });
}

function rsvpCounts(eventId: string): AdminEventRsvpCounts {
  const rows = load().rsvps.filter((r) => r.eventId === eventId);
  return { goingCount: rows.length, rsvpCame: rows.filter((r) => checkedInAt(r.userId, eventId)).length };
}

/** Which activity a check-in earns for this user (cross-campus is Tier 1). */
function checkInActivity(e: YacEvent, user: User): Activity {
  // The event's tier decides the points (mirrors 0005_event_tiers.sql).
  void user;
  return activityById(kindInfo(e.kind).activityId)!;
}

export async function checkIn(eventId: string, password: string): Promise<{ points: number; activity: Activity; reward?: CheckInReward }> {
  await delay();
  const d = load();
  const user = me();
  const e = d.events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  const t = Date.now();
  if (t < new Date(e.startsAt).getTime() - 30 * 60_000) fail('not_open', 'Check-in opens 30 minutes before the event starts.');
  if (t > new Date(e.endsAt).getTime() + e.checkInGraceMinutes * 60_000) fail('expired', 'Check-in for this event has closed.');
  if (d.ledger.some((l) => l.userId === user.id && l.source === 'checkin' && l.refId === e.id)) fail('duplicate', 'You already checked in to this event.');
  if (!password.trim() || password.trim().toLowerCase() !== (e.password ?? '').toLowerCase()) fail('wrong_password', 'Wrong password. Ask a YAC organizer for the event code.');
  const activity = checkInActivity(e, user);
  const points = TIER_POINTS[activity.tier];
  addLedger({ userId: user.id, amount: points, source: 'checkin', activityId: activity.id, refId: e.id, reason: `Checked in: ${e.title}` });
  e.attendeeCount++;

  // Referral bonus: first event attended by someone who signed up with a friend code.
  const firstCheckIn = d.ledger.filter((l) => l.userId === user.id && l.source === 'checkin').length === 1;
  // BOTH people earn Tier 1 (mirrors 0003_points_and_referrals.sql).
  if (firstCheckIn && user.referredBy) {
    const used = d.ledger.filter((l) => l.userId === user.referredBy && l.activityId === 'bring_new_alum').length;
    if (used < CAPS.referralsPerCycle) {
      addLedger({ userId: user.referredBy, amount: TIER_POINTS[1], source: 'referral', activityId: 'bring_new_alum', refId: user.id, reason: `Brought a new alum: ${user.displayName}` });
      notify(user.referredBy, 'points_adjusted', `+${TIER_POINTS[1]} for bringing a friend`, `${user.displayName} checked in to their first YAC event.`);
    }
    if (!d.ledger.some((l) => l.userId === user.id && l.activityId === 'joined_with_code')) {
      addLedger({ userId: user.id, amount: TIER_POINTS[1], source: 'referral', activityId: 'joined_with_code', refId: `joined:${user.id}`, reason: 'Joined with a friend code' });
      notify(user.id, 'points_adjusted', `+${TIER_POINTS[1]} for joining with a friend code`, 'Welcome bonus for coming to your first YAC event!');
    }
  }
  // 0033 (grant_event_reward): outfit for everyone, a pass for the first N participants
  const reward = grantEventReward(e, user, now());
  save();
  return reward ? { points, activity, reward } : { points, activity };
}

// ───────────────────────────── 0033: Brew & Quest (limited reward events) ─────────────────────────────

const publicReward = (r: EventRewardInput) => ({ itemLabel: r.itemLabel, limit: r.limit, venue: r.venue, outfitSet: r.outfitSet, message: r.message });
/** 0034: campaigns (reward_campaigns). Brew & Quest 2026 is always there. */
const campaignsOf = (d: Db = load()): RewardCampaign[] => d.campaigns ?? [DEFAULT_CAMPAIGN];
const campaignOfSet = (set: string) => campaignsOf().find((c) => c.outfitSet === set);
function withCampaign<T extends { outfitSet: string }>(r: T): T & { emoji?: string; passName?: string; campaignName?: string } {
  const c = campaignOfSet(r.outfitSet);
  return c ? { ...r, emoji: c.emoji, passName: c.passName, campaignName: c.name } : r;
}
const outfitItems = (set: string) => COSMETICS.filter((c) => c.rule.type === 'event' && c.rule.id === set).map((c) => c.id);

function checkRewardInput(eventId: string, r: EventRewardInput) {
  const err = rewardInputError({ ...r, secretWord: r.secretWord ?? '' });
  if (err) fail(/Limit/.test(err) ? 'limit' : /Secret/.test(err) ? 'secretWord' : /message/i.test(err) ? 'message' : 'reward', err);
  if (!outfitItems(r.outfitSet || OUTFIT_SETS[0].id).length) fail('outfitSet', 'Pick a reward outfit set.');
  const issued = (load().rewardPasses ?? []).filter((p) => p.eventId === eventId).length;
  if (r.limit < issued) fail('limit', `${issued} passes were already handed out, so the limit can’t go below ${issued}.`);
}

/** SERVER RULE (set_event_reward): trims, upper-cases the secret word, fills defaults; logged. */
function setEventReward(e: YacEvent, r: EventRewardInput, admin: User) {
  const d = load();
  d.eventRewards ??= {};
  d.eventRewards[e.id] = {
    itemLabel: r.itemLabel.trim() || DEFAULT_REWARD_ITEM,
    limit: r.limit,
    venue: r.venue.trim() || 'TBD',
    secretWord: (r.secretWord ?? '').trim().toUpperCase() || genSecretWord(),
    outfitSet: r.outfitSet || OUTFIT_SETS[0].id,
    message: r.message.trim() || DEFAULT_REWARD_MESSAGE,
  };
  logAction('event_reward_set', undefined, { title: e.title, limit: r.limit, venue: d.eventRewards[e.id].venue, item: d.eventRewards[e.id].itemLabel }, admin);
}

function passJson(p: NonNullable<Db['rewardPasses']>[number], withSecret: boolean): CoffeePass {
  const d = load();
  const e = d.events.find((x) => x.id === p.eventId);
  const r = d.eventRewards?.[p.eventId];
  return {
    eventId: p.eventId, eventTitle: e?.title ?? 'Brew & Quest', campus: e?.campus ?? 'all', passNo: p.passNo, limit: r?.limit ?? 0, venue: r?.venue ?? 'TBD',
    item: r?.itemLabel ?? DEFAULT_REWARD_ITEM, checkedInAt: p.createdAt, validUntil: passValidUntil(p.createdAt),
    ...(p.usedAt ? { usedAt: p.usedAt, usedBy: p.usedBy } : {}),
    ...(withSecret && r ? { secretWord: r.secretWord } : {}),
    // 0034: campaign labels
    outfitSet: r?.outfitSet ?? DEFAULT_CAMPAIGN.outfitSet,
    passName: campaignOfSet(r?.outfitSet ?? '')?.passName ?? DEFAULT_CAMPAIGN.passName,
    emoji: campaignOfSet(r?.outfitSet ?? '')?.emoji ?? DEFAULT_CAMPAIGN.emoji,
  };
}

/** SERVER RULE (grant_event_reward, 0033). The real one runs under a row lock per event. */
function grantEventReward(e: YacEvent, user: User, at: string): CheckInReward | undefined {
  const d = load();
  const r = d.eventRewards?.[e.id];
  if (!r) return undefined;
  const items = outfitItems(r.outfitSet);
  d.eventUnlocks ??= [];
  const had = items.filter((itemId) => d.eventUnlocks!.some((x) => x.userId === user.id && x.itemId === itemId)).length;
  for (const itemId of items) if (!d.eventUnlocks.some((x) => x.userId === user.id && x.itemId === itemId)) d.eventUnlocks.push({ userId: user.id, itemId, eventId: e.id, at });
  const out: CheckInReward = { outfitSet: r.outfitSet, items, ...(had >= items.length ? { alreadyOwned: true } : {}) };
  d.rewardPasses ??= [];
  if (user.role === 'participant' && !d.rewardPasses.some((p) => p.series === r.outfitSet && p.userId === user.id)) {
    const n = d.rewardPasses.filter((p) => p.eventId === e.id).length;
    if (n < r.limit) {
      const p = { eventId: e.id, userId: user.id, series: r.outfitSet, passNo: n + 1, createdAt: at };
      d.rewardPasses.push(p);
      out.badge = 'early_bird';
      out.pass = passJson(p, true);
    }
  }
  return out;
}

/** SERVER RULE (my_event_rewards): unseen outfit items + my passes (secret word only while valid + unused). */
export async function myEventRewards(): Promise<MyEventRewards> {
  await delay(60);
  const user = me();
  const d = load();
  const t = Date.now();
  return {
    unseen: (d.eventUnlocks ?? []).filter((x) => x.userId === user.id && !x.seenAt).map((x) => x.itemId),
    passes: (d.rewardPasses ?? [])
      .filter((p) => p.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => passJson(p, !p.usedAt && t < new Date(passValidUntil(p.createdAt)).getTime())),
  };
}

export async function markEventUnlocksSeen(): Promise<number> {
  await delay(40);
  const user = me();
  let n = 0;
  for (const x of load().eventUnlocks ?? []) if (x.userId === user.id && !x.seenAt) {
    x.seenAt = now();
    n++;
  }
  if (n) save();
  return n;
}

/** SERVER RULE (mark_my_pass_used): my own pass, while valid. Marking twice is harmless. */
export async function markPassUsed(eventId: string): Promise<{ usedAt: string; usedBy: 'self' | 'staff' }> {
  await delay(80);
  const user = me();
  const p = (load().rewardPasses ?? []).find((x) => x.eventId === eventId && x.userId === user.id);
  if (!p) return fail('not_found', 'You don’t have a pass for this event.');
  if (!p.usedAt) {
    if (Date.now() > new Date(passValidUntil(p.createdAt)).getTime()) fail('expired', 'This pass has expired.');
    p.usedAt = now();
    p.usedBy = 'self';
    save();
  }
  return { usedAt: p.usedAt!, usedBy: p.usedBy! };
}

/** SERVER RULE (admin_event_passes): staff only. */
export async function adminEventPasses(eventId: string): Promise<EventPasses> {
  await delay(80);
  requireRole('admin', 'chair');
  const d = load();
  const r = d.eventRewards?.[eventId];
  if (!r) return fail('not_found', 'This event has no special reward.');
  const ps = (d.rewardPasses ?? []).filter((p) => p.eventId === eventId).sort((a, b) => a.passNo - b.passNo);
  return {
    eventId, limit: r.limit, issued: ps.length, used: ps.filter((p) => p.usedAt).length, itemLabel: r.itemLabel, venue: r.venue, secretWord: r.secretWord, outfitSet: r.outfitSet,
    passes: ps.map((p) => {
      const u = d.users.find((x) => x.id === p.userId);
      return { passNo: p.passNo, userId: p.userId, displayName: u?.displayName ?? 'Unknown', handle: u?.handle ?? '', campus: u?.campus ?? 'duke', createdAt: p.createdAt, validUntil: passValidUntil(p.createdAt), ...(p.usedAt ? { usedAt: p.usedAt, usedBy: p.usedBy } : {}) };
    }),
  };
}

/** SERVER RULE (admin_mark_pass_used): staff mark a pass used, or undo a mistaken tap. Logged. */
export async function adminMarkPassUsed(eventId: string, userId: string, used = true): Promise<void> {
  await delay(80);
  const admin = requireRole('admin', 'chair');
  const d = load();
  const p = (d.rewardPasses ?? []).find((x) => x.eventId === eventId && x.userId === userId);
  if (!p) return fail('not_found', 'That pass wasn’t found.');
  if (used) {
    p.usedAt ??= now();
    p.usedBy ??= 'staff';
  } else {
    delete p.usedAt;
    delete p.usedBy;
  }
  const u = d.users.find((x) => x.id === userId);
  logAction(used ? 'reward_pass_used' : 'reward_pass_unused', u ? { displayName: u.displayName } : undefined, { title: d.events.find((x) => x.id === eventId)?.title, passNo: p.passNo }, admin);
  save();
}

/** Explains why a user can't submit an activity right now, or null if they can. */
function submissionBlocker(user: User, activityId: string, eventId?: string): string | null {
  const d = load();
  const mine = d.submissions.filter((s) => s.userId === user.id && s.status !== 'rejected');
  const a = activityById(activityId);
  if (!a || (a.method !== 'screenshot' && a.method !== 'photo')) return 'That quest can’t be submitted with a screenshot.';
  // 0034: seasonal quests (Finals Study Break) only during their window
  if (!questOpen(a.id)) return 'This quest is only open during finals season. It’ll be back!';
  if (ONCE_PER_CYCLE.has(a.id) && mine.some((s) => s.activityId === a.id)) return 'You already submitted this one for this cycle.';
  const thisWeek = weekStart(now());
  if (a.tier === 3 && mine.some((s) => activityById(s.activityId)?.tier === 3 && weekStart(s.createdAt) === thisWeek))
    return `Digital quests are limited to ${CAPS.digitalPerWeek} per week. Come back Monday!`;
  const month = now().slice(0, 7);
  if (a.id === 'social_tag' && mine.filter((s) => s.activityId === 'social_tag' && s.createdAt.slice(0, 7) === month).length >= CAPS.socialTagPerMonth)
    return `Social tags are limited to ${CAPS.socialTagPerMonth} per month.`;
  if (a.id === 'event_photos') {
    if (!eventId) return 'Pick the event the photo is from.';
    if (!d.ledger.some((l) => l.userId === user.id && l.source === 'checkin' && l.refId === eventId)) return 'You can only upload photos from events you checked in to.';
    if (mine.filter((s) => s.activityId === 'event_photos' && s.eventId === eventId).length >= CAPS.photosPerEvent) return 'You already uploaded a photo for that event.';
    if (mine.filter((s) => s.activityId === 'event_photos').length >= CAPS.photosPerCycle) return `Photo points are limited to ${CAPS.photosPerCycle} per cycle.`;
  }
  return null;
}

export async function canSubmit(activityId: string, eventId?: string): Promise<string | null> {
  return submissionBlocker(me(), activityId, eventId);
}

export async function submitProof(input: { activityId: string; eventId?: string; imageDataUrl: string; note: string; shareOnWall?: boolean }): Promise<Submission> {
  await delay(500);
  const user = me();
  const blocked = submissionBlocker(user, input.activityId, input.eventId);
  if (blocked) fail('limit', blocked);
  if (!input.imageDataUrl.startsWith('data:image/')) fail('file_type', 'Unsupported file. Please upload a JPG, PNG or WebP image.');
  if (input.note.length > 280) fail('note', 'Keep the note under 280 characters.');
  const sub: Submission = {
    id: nextId('sub'),
    userId: user.id,
    activityId: input.activityId,
    eventId: input.eventId,
    imageUrl: input.imageDataUrl,
    note: input.note.trim(),
    status: 'pending',
    createdAt: now(),
    // 0026: only event photos can go on the photo wall (default off).
    shareOnWall: input.activityId === 'event_photos' && !!input.eventId && !!input.shareOnWall,
  };
  load().submissions.push(sub);
  save();
  return sub;
}

export async function mySubmissions(): Promise<Submission[]> {
  await delay();
  const user = me();
  return load().submissions.filter((s) => s.userId === user.id).slice().reverse();
}

export async function myLedger(): Promise<LedgerEntry[]> {
  await delay();
  const user = me();
  return load().ledger.filter((l) => l.userId === user.id).slice().reverse();
}

// ───────────────────────────── leaderboards ─────────────────────────────

/** Only the top rows are returned, so this stays cheap with 300+ users. */
export async function leaderboard(limit = 10): Promise<LeaderRow[]> {
  await delay();
  return rankedParticipants().slice(0, limit);
}

export async function campusLeaders(perCampus = 3): Promise<Record<CampusId, LeaderRow[]>> {
  await delay();
  return Object.fromEntries(CAMPUSES.map((c) => [c.id, rankedParticipants(c.id).slice(0, perCampus)])) as Record<CampusId, LeaderRow[]>;
}

/** Campus Cup is per-capita so bigger campuses don't win just by size. */
export async function campusCup(): Promise<CampusCupRow[]> {
  await delay();
  return CAMPUSES.map((c) => {
    const rows = rankedParticipants(c.id);
    const total = rows.reduce((s, r) => s + r.points, 0);
    return { campus: c.id, members: rows.length, totalPoints: total, perCapita: rows.length ? Math.round((total / rows.length) * 10) / 10 : 0 };
  }).sort((a, b) => b.perCapita - a.perCapita);
}

export async function myRank(): Promise<LeaderRow | null> {
  const user = me();
  return rankedParticipants().find((r) => r.userId === user.id) ?? null;
}

// ───────────────────────────── prize race ─────────────────────────────

function prizeStatusSync(): PrizeStatus {
  const claims = load().claims.filter((c) => c.status !== 'revoked').sort((a, b) => a.spot - b.spot);
  return { goal: PRIZE.goal, total: PRIZE.count, remaining: Math.max(0, PRIZE.count - claims.length), claims };
}

export async function prizeStatus(): Promise<PrizeStatus> {
  await delay(80);
  return prizeStatusSync();
}

export async function submitClaimInfo(contact: ClaimContact): Promise<PrizeClaim> {
  await delay(400);
  const user = me();
  const claim = load().claims.find((c) => c.userId === user.id && c.status !== 'revoked');
  if (!claim) return fail('no_claim', 'You haven’t won a spot yet.');
  if (claim.status === 'fulfilled') fail('fulfilled', 'This prize was already delivered.');
  const problem = claimContactError(contact);
  if (problem) fail(problem.code, problem.message);
  claim.contact = {
    fullName: contact.fullName.trim(),
    email: contact.email.trim(),
    phone: contact.phone.trim(),
    address: contact.address.trim(),
    preference: contact.preference?.trim() || undefined,
    notes: contact.notes?.trim() || undefined,
  };
  claim.status = 'info_submitted';
  claim.reference = claim.reference ?? `YQ-${new Date().getFullYear()}-${String(claim.spot).padStart(2, '0')}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  prizeAlert('prize_info', claim);
  save();
  return claim;
}

export async function suggestPrize(idea: string): Promise<void> {
  await delay();
  const user = me();
  if (idea.trim().length < 3) fail('idea', 'Tell us a bit more about your idea.');
  if (idea.length > 300) fail('idea', 'Keep it under 300 characters.');
  load().suggestions.push({ id: nextId('sug'), userId: user.id, idea: idea.trim(), createdAt: now() });
  save();
}

// ───────────────────────────── notifications ─────────────────────────────

export async function notifications(): Promise<AppNotification[]> {
  await delay();
  const user = me();
  return load().notifications.filter((n) => n.userId === user.id);
}

export function unreadCountSync(): number {
  const id = sessionUserId();
  return id ? load().notifications.filter((n) => n.userId === id && !n.read).length : 0;
}

export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const user = me();
  for (const n of load().notifications) if (n.userId === user.id && (!ids || ids.includes(n.id))) n.read = true;
  save();
}

// ───────────────────────────── admin (admins + chairs) ─────────────────────────────


export async function reviewQueue(filters: { status?: SubmissionStatus; campus?: CampusId; activityId?: string } = {}): Promise<QueueItem[]> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const status = filters.status ?? 'pending';
  return d.submissions
    .filter((s) => s.status === status && (!filters.activityId || s.activityId === filters.activityId))
    .map((s) => {
      const u = d.users.find((x) => x.id === s.userId)!;
      return {
        ...s,
        user: { id: u.id, displayName: u.displayName, campus: u.campus, handle: u.handle },
        activity: activityById(s.activityId)!,
        eventTitle: s.eventId ? d.events.find((e) => e.id === s.eventId)?.title : undefined,
      };
    })
    .filter((q) => canManage(admin, q.user) && (!filters.campus || q.user.campus === filters.campus))
    .sort((a, b) => (status === 'pending' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)));
}

export async function reviewSubmission(id: string, decision: 'approved' | 'rejected', reason?: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  reviewSync(admin, id, decision, reason);
  save();
}

/** SERVER RULE (review_submission): one review, no save() (callers save once). */
function reviewSync(admin: User, id: string, decision: 'approved' | 'rejected', reason?: string) {
  const d = load();
  const s = d.submissions.find((x) => x.id === id);
  if (!s) return fail('not_found', 'Submission not found.');
  const owner = d.users.find((u) => u.id === s.userId)!;
  if (!canManage(admin, owner)) fail('forbidden', 'That participant was not found.');
  if (owner.id === admin.id) fail('forbidden', 'You can’t review your own submission.');
  if (s.status !== 'pending') fail('already_reviewed', 'Someone already reviewed this one.');
  if (decision === 'rejected' && !reason?.trim()) fail('reason', 'Add a reason so the participant knows what to fix.');
  const a = activityById(s.activityId)!;
  s.status = decision;
  s.reviewerId = admin.id;
  s.reviewReason = reason?.trim();
  s.reviewedAt = now();
  if (decision === 'approved') {
    addLedger({ userId: owner.id, amount: TIER_POINTS[a.tier], source: 'submission', activityId: a.id, refId: s.id, reason: `Approved: ${a.title}`, createdBy: admin.id });
    notify(owner.id, 'submission_approved', `+${TIER_POINTS[a.tier]} pts — ${a.title}`, 'Your submission was approved.');
  } else {
    notify(owner.id, 'submission_rejected', `Not approved — ${a.title}`, reason!.trim());
  }
  logAction(decision === 'approved' ? 'submission_approved' : 'submission_rejected', owner, { activityId: a.id, reason: reason?.trim() || null }, admin);
}


export async function searchUsers(query: string, limit = 20): Promise<AdminUserRow[]> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const q = query.trim().toLowerCase();
  const totals = pointsByUser();
  return load()
    .users.filter((u) => canManage(admin, u) && (!q || u.displayName.toLowerCase().includes(q) || u.handle.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)))
    .slice(0, limit)
    .map((u) => ({ id: u.id, handle: u.handle, displayName: u.displayName, email: u.email, campus: u.campus, role: u.role, points: totals.get(u.id) ?? 0, emailVerified: isVerified(u), emailPrefs: emailPrefsOf(u) }));
}

export async function userLedger(userId: string): Promise<LedgerEntry[]> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const u = load().users.find((x) => x.id === userId);
  if (!u || !canManage(admin, u)) return fail('forbidden', 'Not found.');
  return load().ledger.filter((l) => l.userId === userId).slice().reverse();
}

/** Manual add/remove. Reason is required and is shown to the participant. */
export async function adjustPoints(userId: string, amount: number, reason: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const u = load().users.find((x) => x.id === userId);
  if (!u || !canManage(admin, u)) return fail('forbidden', 'That person was not found.');
  if (!Number.isInteger(amount) || amount === 0 || amount > TIER_POINTS[1] || amount < -PRIZE.goal)
    fail('amount', `Add at most ${TIER_POINTS[1]} points at a time (one High-Impact action), or remove up to ${PRIZE.goal}. Not 0.`);
  if (reason.trim().length < 3) fail('reason', 'A reason is required.');
  const ledgerId = addLedger({ userId, amount, source: 'manual', reason: reason.trim(), createdBy: admin.id });
  logAction(amount > 0 ? 'points_added' : 'points_removed', u, { amount, reason: reason.trim(), activityId: null, ledgerId }, admin);
  notify(userId, 'points_adjusted', `${amount > 0 ? '+' : ''}${amount} pts from ${admin.displayName}`, reason.trim());
  save();
}

/** Award a lead-verified activity (e.g. winning a game) at its tier value. */
export async function awardActivity(userId: string, activityId: string, note: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const u = load().users.find((x) => x.id === userId);
  const a = activityById(activityId);
  if (!u || !canManage(admin, u)) return fail('forbidden', 'That person was not found.');
  if (!a) return fail('activity', 'Unknown activity.');
  const why = note.trim() ? `${a.title}: ${note.trim()}` : a.title;
  const ledgerId = addLedger({ userId, amount: TIER_POINTS[a.tier], source: 'manual', activityId, reason: why, createdBy: admin.id });
  logAction('points_added', u, { amount: TIER_POINTS[a.tier], reason: why, activityId, ledgerId }, admin);
  notify(userId, 'points_adjusted', `+${TIER_POINTS[a.tier]} pts — ${a.title}`, note.trim() || `Awarded by ${admin.displayName}`);
  save();
}


export async function adminListEvents(): Promise<(YacEvent & AdminEventRsvpCounts & { followup?: EventFollowupStatus; olderCycle?: boolean; surveyCount?: number; surveyAverage?: number })[]> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  // SERVER RULE (admin_list_events): every cycle's events; olderCycle marks ones from an archived cycle.
  return d
    .events.filter(() => canManage(admin))
    .slice()
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .map((e) => {
      const f = followupStatus(e.id);
      // 0030 (admin_event_survey_counts): in-app survey answers + average for the "📊 Survey (N)" button.
      const sv = (d.surveys ?? []).filter((s) => s.eventId === e.id);
      const avg = sv.length ? Math.round((sv.reduce((n, s) => n + s.rating, 0) / sv.length) * 10) / 10 : undefined;
      // 0033 (admin_event_rewards): + secret word and pass counts for staff
      const rw = d.eventRewards?.[e.id];
      const ps = (d.rewardPasses ?? []).filter((p) => p.eventId === e.id);
      return { ...e, ...rsvpCounts(e.id), ...(f ? { followup: f } : {}), ...(inActiveCycle(d, e.id) ? {} : { olderCycle: true }), surveyCount: sv.length, ...(avg != null ? { surveyAverage: avg } : {}),
        ...(rw ? { reward: { ...publicReward(rw), secretWord: rw.secretWord, issued: ps.length, used: ps.filter((p) => p.usedAt).length } } : {}) };
    });
}

/** SERVER RULE (admin_event_attendees in 0013): admins + chairs; every check-in ledger row for the event, oldest first. */
export async function adminEventAttendees(eventId: string): Promise<EventAttendee[]> {
  await delay();
  const user = me();
  if (user.role === 'participant') fail('forbidden', 'Only admins and YACquest Chairs can see who came.');
  const d = load();
  if (!d.events.some((e) => e.id === eventId)) fail('not_found', 'That event no longer exists.');
  return d.ledger
    .filter((l) => l.source === 'checkin' && l.refId === eventId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((l) => {
      const u = d.users.find((x) => x.id === l.userId);
      return u ? [{ userId: u.id, displayName: u.displayName, handle: u.handle, campus: u.campus, checkedInAt: l.createdAt, points: l.amount }] : [];
    });
}

/** The kind decides the campus rules (mirrors 0002_event_kinds.sql). */
function normalizeEvent(input: EventInput): EventInput {
  return { ...input, crossCampus: input.campus === 'all' };
}

function validateEvent(admin: User, input: EventInput) {
  if (!EVENT_KINDS.some((k) => k.id === input.kind)) fail('kind', 'Pick the tier for this event.');
  if (input.title.trim().length < 3) fail('title', 'Give the event a title.');
  if (input.password.trim().length < 4) fail('password', 'Event password: at least 4 characters.');
  if (new Date(input.endsAt) <= new Date(input.startsAt)) fail('endsAt', 'End time must be after the start.');
  // SERVER RULE (clean_survey_url, 0026): optional; http(s) only, no spaces, ≤ 500 characters.
  const surveyErr = surveyUrlError(input.surveyUrl);
  if (surveyErr) fail('surveyUrl', surveyErr);
  void admin;
}

export async function createEvent(input: EventInput): Promise<YacEvent> {
  await delay();
  const admin = requireRole('admin', 'chair');
  validateEvent(admin, input);
  const { reward: _reward, ...base } = normalizeEvent(input);
  void _reward;
  const e: YacEvent = { ...base, title: input.title.trim(), password: input.password.trim(), id: nextId('evt'), attendeeCount: 0, activityId: kindInfo(input.kind).activityId, surveyUrl: cleanSurveyUrl(input.surveyUrl) };
  if (!e.surveyUrl) delete e.surveyUrl;
  if (input.reward) checkRewardInput(e.id, input.reward);
  load().events.push(e);
  load().eventCreators[e.id] = admin.id;
  logAction('event_created', undefined, { title: e.title, kind: e.kind, campus: e.campus }, admin);
  if (input.reward) setEventReward(e, input.reward, admin);
  save();
  return e;
}

export async function updateEvent(id: string, input: EventInput): Promise<YacEvent> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const e = load().events.find((x) => x.id === id);
  if (!e || !canManage(admin)) return fail('forbidden', 'Not found.');
  validateEvent(admin, input);
  if (input.reward) checkRewardInput(e.id, input.reward);
  else if ((load().rewardPasses ?? []).some((p) => p.eventId === id) && input.reward === null)
    fail('has_passes', 'Passes were already handed out for this event, so the special reward can’t be removed.');
  const { reward: _reward, ...base } = normalizeEvent(input);
  void _reward;
  Object.assign(e, base, { title: input.title.trim(), password: input.password.trim(), activityId: kindInfo(input.kind).activityId, surveyUrl: cleanSurveyUrl(input.surveyUrl) });
  if (!e.surveyUrl) delete e.surveyUrl;
  // 0033 (set_event_reward): undefined = leave as is, null = remove, object = set
  if (input.reward) setEventReward(e, input.reward, admin);
  else if (input.reward === null && load().eventRewards?.[id]) {
    delete load().eventRewards![id];
    logAction('event_reward_removed', undefined, { title: e.title }, admin);
  }
  logAction('event_updated', undefined, { title: e.title, kind: e.kind, campus: e.campus }, admin);
  save();
  return e;
}

export async function deleteEvent(id: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const e = d.events.find((x) => x.id === id);
  if (!e || !canManage(admin)) return fail('forbidden', 'Not found.');
  if (e.attendeeCount > 0) fail('has_attendees', 'People already checked in — this event can’t be deleted.');
  d.events = d.events.filter((x) => x.id !== id);
  d.rsvps = d.rsvps.filter((r) => r.eventId !== id);
  logAction('event_deleted', undefined, { title: e.title, kind: e.kind, campus: e.campus }, admin);
  save();
}

export async function listClaims(): Promise<PrizeClaim[]> {
  await delay();
  requireRole('chair');
  return load().claims.slice().sort((a, b) => Number(a.status === 'revoked') - Number(b.status === 'revoked') || a.spot - b.spot);
}

export async function markFulfilled(spot: number): Promise<void> {
  await delay();
  const chair = requireRole('chair');
  const c = load().claims.find((x) => x.spot === spot && x.status !== 'revoked');
  if (!c) return fail('not_found', 'Claim not found.');
  c.status = 'fulfilled';
  c.fulfilledAt = now();
  clearSensitiveBodies(Date.now(), { userId: c.userId, spot: c.spot }); // 0037: delivery details leave the email log
  logAction('prize_fulfilled', { displayName: c.displayName }, { spot: c.spot, reason: null }, chair);
  notify(c.userId, 'prize_update', 'Your prize is on the way!', `Your ${PRIZE.name} has been sent. Reference ${c.reference ?? '—'}.`);
  save();
}

export async function listSuggestions(): Promise<(PrizeSuggestion & { displayName: string })[]> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  return d.suggestions
    .map((s) => ({ ...s, displayName: d.users.find((u) => u.id === s.userId)?.displayName ?? 'Unknown' }))
    .reverse();
}


export async function adminOverview(): Promise<AdminOverview> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  void admin;
  const inScope = new Set(d.users.filter((u) => u.role === 'participant').map((u) => u.id));
  const wk = weekStart(now());
  const thisWeek = d.ledger.filter((l) => inScope.has(l.userId) && new Date(l.createdAt).getTime() >= wk);
  const claimed = new Set(d.claims.filter((c) => c.status !== 'revoked').map((c) => c.userId));
  return {
    participants: inScope.size,
    activeThisWeek: new Set(thisWeek.map((l) => l.userId)).size,
    pointsThisWeek: thisWeek.reduce((s, l) => s + Math.max(0, l.amount), 0),
    pendingReviews: d.submissions.filter((s) => s.status === 'pending' && inScope.has(s.userId)).length,
    newSignupsThisWeek: d.users.filter((u) => inScope.has(u.id) && new Date(u.createdAt).getTime() >= wk).length,
    prize: prizeStatusSync(),
    nearGoal: rankedParticipants().filter((r) => !claimed.has(r.userId) && r.points >= PRIZE.goal - ADMIN_NEAR_GOAL_POINTS).slice(0, 10),
  };
}

/** CSV of the full ledger — for audits and the year-end archive. */
export async function exportLedgerCsv(): Promise<string> {
  await delay();
  requireRole('chair');
  const d = load();
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['entry_id', 'created_at', 'user_id', 'handle', 'display_name', 'campus', 'amount', 'source', 'activity_id', 'ref_id', 'reason', 'created_by'];
  const rows = d.ledger.map((l) => {
    const u = d.users.find((x) => x.id === l.userId);
    return [l.id, l.createdAt, l.userId, u?.handle, u?.displayName, u?.campus, l.amount, l.source, l.activityId, l.refId, l.reason, l.createdBy].map(esc).join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

export async function weeklyReportPreview(): Promise<WeeklyReport> {
  await delay();
  requireRole('admin', 'chair');
  return { ...buildWeeklyReport(), recipients: reportRecipients() };
}

/** End-of-cycle reset (proposal §3): archive, then zero everyone. Chair only. */
export async function resetCycle(confirmText: string): Promise<void> {
  await delay(600);
  const chair = requireRole('chair');
  if (confirmText !== 'RESET') fail('confirm', 'Type RESET to confirm.');
  const d = load();
  logAction('cycle_reset', undefined, { name: CYCLE.name }, chair);
  d.archives.push({ cycle: CYCLE.name, archivedAt: now(), ledgerRows: d.ledger.length, winners: d.claims });
  // SERVER RULE (reset_cycle, 0029): events still upcoming or live (check-in hasn't closed) move to the new
  // cycle so participants keep seeing them; finished events stay with the archived cycle.
  const oldCycle = d.cycleId ?? FIRST_CYCLE;
  const newCycle = `cycle_${(++d.seq).toString(36)}`;
  const map = (d.eventCycles ??= {});
  const t = Date.now();
  for (const e of d.events) {
    const open = new Date(e.endsAt).getTime() + e.checkInGraceMinutes * 60_000 > t;
    map[e.id] = open ? newCycle : eventCycle(d, e.id) === oldCycle ? oldCycle : eventCycle(d, e.id);
  }
  d.cycleId = newCycle;
  d.ledger = [];
  d.claims = [];
  d.submissions = [];
  for (const u of d.users) if (u.role === 'participant') notify(u.id, 'announcement', 'A new cycle has started!', 'Points were reset to 0. Good luck!');
  save();
}

export async function archives() {
  await delay();
  requireRole('chair');
  return load().archives;
}

/** Wipes local mock data and re-seeds. Only exists in the mock. */
export async function resetDemoData(): Promise<void> {
  db = seed();
  save();
}

// ───────────────────────────── seed data ─────────────────────────────

function rng(seedNum: number) {
  let s = seedNum >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Fisher–Yates with a seeded rng (demo data). */
function shuffleSeeded<T>(arr: readonly T[], r: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function makeFriendCode(rand: () => number = Math.random) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'YAC-' + Array.from({ length: 4 }, () => chars[Math.floor(rand() * chars.length)]).join('');
}

const FIRST = ['Ava', 'Ben', 'Chloe', 'Dev', 'Emma', 'Femi', 'Grace', 'Hari', 'Isla', 'Jamal', 'Kira', 'Leo', 'Maya', 'Nate', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Uma', 'Vik', 'Wren', 'Xavi', 'Yara', 'Zane', 'Aiden', 'Bella', 'Caleb', 'Dana', 'Eli', 'Fiona', 'Gabe', 'Hana', 'Ian', 'Jade', 'Kai', 'Lena', 'Milo', 'Nia'];
const LAST = 'ABCDEFGHJKLMNOPRSTWYZ';
const AVATARS: AvatarId[] = ['yak', 'unicorn', 'dragon', 'knight', 'mage', 'ranger'];

const PLACEHOLDER_IMG = (label: string, color: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 32 24" shape-rendering="crispEdges"><rect width="32" height="24" fill="${color}"/><rect x="2" y="2" width="28" height="4" fill="#fff" opacity=".85"/><rect x="2" y="8" width="18" height="2" fill="#fff" opacity=".6"/><rect x="2" y="12" width="22" height="2" fill="#fff" opacity=".6"/><rect x="22" y="14" width="8" height="8" fill="#f2b33d"/><text x="16" y="5.2" font-size="3" text-anchor="middle" font-family="monospace" fill="#0b2a5b">${label}</text></svg>`,
  );

export function seed(): Db {
  const rand = rng(20261015);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const t = Date.now();
  const iso = (offsetMs: number) => new Date(t + offsetMs).toISOString();
  const H = 3_600_000;
  const D = 24 * H;

  const d: Db = {
    version: DB_VERSION,
    users: [],
    events: [],
    submissions: [],
    ledger: [],
    claims: [],
    notifications: [],
    suggestions: [],
    archives: [],
    reportSettings: defaultReportSettings(),
    outbox: [],
    actions: [],
    announcements: [],
    feedback: [],
    heroReigns: [],
    staffGrants: [],
    eventCreators: {},
    announcementSenders: {},
    normalAvatars: {},
    rsvps: [],
    remindersSent: [],
    seq: 1000,
  };
  db = d;

  const mkUser = (u: Partial<User> & Pick<User, 'handle' | 'displayName' | 'campus' | 'role'>, createdAt: string): User => {
    const user: User = {
      id: nextId('usr'),
      email: `${u.handle}@example.edu`,
      avatar: pick(AVATARS),
      friendCode: makeFriendCode(rand),
      createdAt,
      emailOptIn: true,
      // 0026: seeded players have used the app before, so no welcome tour (new sign-ups get one).
      tourDoneAt: createdAt,
      photoWallOptOut: false,
      ...u,
    };
    d.users.push(user);
    return user;
  };

  // Staff accounts
  mkUser({ handle: 'iesha', displayName: 'Iesha L.', campus: 'duke', role: 'chair', avatar: 'mage', email: 'iesha.landis.yac@ncssm.edu', emailVerified: true }, CYCLE.start);
  mkUser({ handle: 'jacob', displayName: 'Jacob R.', campus: 'unc', role: 'chair', avatar: 'knight', email: 'jacob.rodriguez.yac@ncssm.edu', emailVerified: true }, CYCLE.start);
  mkUser({ handle: 'admin', displayName: 'YAC Helper', campus: 'ncsu', role: 'admin', avatar: 'ranger', emailVerified: true }, CYCLE.start);

  // Demo participant
  const demo = mkUser({ handle: 'yak001', displayName: 'Yak001', campus: 'duke', role: 'participant', avatar: 'yak', email: 'yak001@example.edu' }, CYCLE.start);

  // ~300 participants (Duke 90, UNC 120, NC State 90 incl. demo)
  const campusPlan: CampusId[] = [...Array(89).fill('duke'), ...Array(120).fill('unc'), ...Array(90).fill('ncsu')];
  const cycleStart = new Date(CYCLE.start).getTime();
  const elapsed = Math.max(D, t - cycleStart);
  for (let i = 0; i < campusPlan.length; i++) {
    const name = `${pick(FIRST)} ${pick(LAST.split(''))}.`;
    const created = new Date(cycleStart + rand() * elapsed * 0.8).toISOString();
    const u = mkUser({ handle: `alum${String(i + 1).padStart(3, '0')}`, displayName: name, campus: campusPlan[i], role: 'participant' }, created);
    // Points so far: most people lightly engaged, a few superfans.
    const engagement = rand() ** 2.2;
    const pts = Math.round((engagement * 160) / 5) * 5;
    if (pts > 0) {
      // Split into an older chunk and (for ~40% of people) a recent one, so "active this week" isn't empty.
      const recent = rand() < 0.4 ? Math.min(pts, 5 * Math.ceil(rand() * 4)) : 0;
      if (pts - recent > 0) d.ledger.push({ id: nextId('led'), userId: u.id, amount: pts - recent, source: 'seed', reason: 'Points earned earlier this cycle', createdAt: created });
      if (recent > 0) d.ledger.push({ id: nextId('led'), userId: u.id, amount: recent, source: 'seed', reason: 'Points earned this week', createdAt: iso(-rand() * 2 * D) });
    }
  }

  // Dress up some of the crowd so leaderboards show off the wardrobe (own rng: keeps the rest of the seed stable).
  {
    const lr = rng(909);
    const lp = <T,>(arr: readonly T[]) => arr[Math.floor(lr() * arr.length)];
    const totals = new Map<string, number>();
    for (const l of d.ledger) totals.set(l.userId, (totals.get(l.userId) ?? 0) + l.amount);
    for (const u of d.users) {
      if (u.role !== 'participant' || u === demo) continue;
      const pts = totals.get(u.id) ?? 0;
      if (lr() > (pts >= 60 ? 0.85 : 0.35)) continue;
      const look: Look = {};
      if (pts >= 100 && lr() < 0.6) look.hat = 'flower_crown';
      else if (lr() < 0.45) look.hat = lp(['party_hat', 'party_hat', 'explorer_cap', 'wizard_hat']);
      if (lr() < 0.4) look.accessory = lp(['bowtie', 'medal', 'pearls', 'bowtie']);
      look.background = pts >= 50 && lr() < 0.4 ? 'sunset' : lp(['meadow', 'campus', 'meadow']);
      u.look = look;
    }
  }

  // Events: past, live now (so check-in works in a demo), and upcoming.
  const ev = (e: Omit<YacEvent, 'id' | 'attendeeCount' | 'checkInGraceMinutes'>, attendees = 0) =>
    d.events.push({ ...e, id: nextId('evt'), attendeeCount: attendees, checkInGraceMinutes: 60 });
  ev({ title: 'Kickoff Mixer', campus: 'duke', crossCampus: false, kind: 'active', location: 'Duke Gardens', startsAt: iso(-12 * D), endsAt: iso(-12 * D + 2 * H), password: 'KICKOFF', activityId: 'home_event' }, 34);
  ev({ title: 'Trivia Night', campus: 'unc', crossCampus: false, kind: 'active', location: 'Top of the Hill', startsAt: iso(-6 * D), endsAt: iso(-6 * D + 2 * H), password: 'TARHEEL', activityId: 'home_event' }, 41);
  ev({ title: 'Study Break Social', campus: 'duke', crossCampus: false, kind: 'active', location: 'Bryan Center', startsAt: iso(-1 * H), endsAt: iso(3 * H), password: 'BLUEDEVIL', activityId: 'home_event' });
  ev({ title: 'Career Panel: First Jobs', campus: 'unc', crossCampus: false, kind: 'active', location: 'Gerrard Hall', startsAt: iso(-1 * H), endsAt: iso(3 * H), password: 'PANEL', activityId: 'home_event' });
  ev({ title: 'Pack Game Watch', campus: 'ncsu', crossCampus: false, kind: 'active', location: 'Talley Student Union', startsAt: iso(-1 * H), endsAt: iso(3 * H), password: 'WOLFPACK', activityId: 'home_event' });
  ev({ title: 'Triangle Trivia Showdown', campus: 'all', crossCampus: true, kind: 'high_impact', location: 'American Tobacco Campus, Durham', startsAt: iso(-1 * H), endsAt: iso(4 * H), password: 'TRIANGLE', activityId: 'cross_campus_event' });
  ev({ title: 'Mentorship Circle', campus: 'duke', crossCampus: false, kind: 'active', location: 'Perkins Library', startsAt: iso(5 * D), endsAt: iso(5 * D + 90 * 60_000), password: 'MENTOR', activityId: 'home_event' });
  ev({ title: 'Winter Service Day', campus: 'all', crossCampus: true, kind: 'high_impact', location: 'NCSSM Durham', startsAt: iso(17 * D), endsAt: iso(17 * D + 4 * H), password: 'SERVE', activityId: 'cross_campus_event' });

  // Demo participant history
  const kickoff = d.events[0];
  d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: kickoff.id, reason: `Checked in: ${kickoff.title}`, createdAt: kickoff.startsAt });
  d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[3], source: 'submission', activityId: 'follow_ig', reason: 'Approved: Follow YAC on Instagram', createdAt: iso(-10 * D) });
  d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[2], source: 'manual', activityId: 'game_win', reason: 'Win a Game or Competition: Kickoff cornhole', createdAt: kickoff.endsAt });
  d.submissions.push({ id: nextId('sub'), userId: demo.id, activityId: 'follow_ig', imageUrl: PLACEHOLDER_IMG('FOLLOW', '#3b6fd8'), note: '', status: 'approved', createdAt: iso(-11 * D), reviewedAt: iso(-10 * D) });
  d.submissions.push({ id: nextId('sub'), userId: demo.id, activityId: 'repost', imageUrl: PLACEHOLDER_IMG('REPOST', '#8a4fd8'), note: 'Reposted the trivia poster', status: 'rejected', reviewReason: 'Screenshot was cropped — we couldn’t see the YAC post.', createdAt: iso(-8 * D), reviewedAt: iso(-7 * D) });
  notify(demo.id, 'submission_rejected', 'Not approved — Repost a YAC Post', 'Screenshot was cropped — we couldn’t see the YAC post.');
  // A digital quest + a bit of feedback so the demo player starts with a few badges (First Steps, Champion, Voice).
  d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[3], source: 'submission', activityId: 'poll', reason: 'Approved: Vote in a Community Poll', createdAt: iso(-3 * D) });
  d.submissions.push({ id: nextId('sub'), userId: demo.id, activityId: 'poll', imageUrl: PLACEHOLDER_IMG('POLL', '#2fa36b'), note: '', status: 'approved', createdAt: iso(-4 * D), reviewedAt: iso(-3 * D) });
  d.feedback.push({ id: nextId('fb'), userId: demo.id, category: 'idea', message: 'Love the pixel art! More game nights please.', status: 'reviewed', createdAt: iso(-9 * D) });
  demo.look = { hat: 'party_hat', background: 'campus' };
  notify(demo.id, 'announcement', 'Welcome to YACquest!', `Earn points all year. The first ${PRIZE.count} people to reach ${PRIZE.goal} win a ${PRIZE.name}.`);

  // 0022: one more past event in the month BEFORE the kickoff's month, so the demo player has a
  // 2-month check-in streak (and All Seasons 2/3, Hot Streak 2/3) whatever day the demo is seeded.
  {
    const key = shiftMonth(monthKey(kickoff.startsAt), -1);
    const startsAt = new Date(`${key}-15T21:00:00Z`).toISOString(); // 5 pm Eastern (4 pm in winter)
    const endsAt = new Date(new Date(startsAt).getTime() + 2 * H).toISOString();
    d.events.push({ id: nextId('evt'), title: 'Fall Welcome Picnic', campus: 'duke', crossCampus: false, kind: 'active', location: 'Duke East Campus Quad', startsAt, endsAt, password: 'PICNIC', activityId: 'home_event', attendeeCount: 22, checkInGraceMinutes: 60 });
    const picnic = d.events[d.events.length - 1];
    d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: picnic.id, reason: `Checked in: ${picnic.title}`, createdAt: picnic.startsAt });
    // A few regulars came too. Their points are MOVED out of an existing seed row (totals and the
    // leaderboard don't change), and the first one out-earns the demo player that month, so the demo
    // player doesn't become that month's Adventurer of the Month.
    const regulars = d.users.filter((u) => u.role === 'participant' && u !== demo && d.ledger.some((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 45)).slice(0, 3);
    regulars.forEach((u, i) => {
      const row = d.ledger.find((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 45)!;
      const extra = i === 0 ? 5 : 0;
      row.amount -= TIER_POINTS[2] + extra;
      d.ledger.push({ id: nextId('led'), userId: u.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: picnic.id, reason: `Checked in: ${picnic.title}`, createdAt: picnic.startsAt });
      if (extra) d.ledger.push({ id: nextId('led'), userId: u.id, amount: extra, source: 'seed', reason: 'Points earned earlier this cycle', createdAt: picnic.endsAt });
    });
  }

  // Pending review queue
  const participants = d.users.filter((u) => u.role === 'participant' && u.id !== demo.id);
  const colors = ['#3b6fd8', '#d84f8a', '#2fa36b', '#d8873b', '#8a4fd8'];
  const subActs = ['survey', 'repost', 'poll', 'story_game', 'social_tag', 'annual_fund'];
  for (let i = 0; i < 12; i++) {
    const u = participants[Math.floor(rand() * participants.length)];
    const act = pick(subActs);
    d.submissions.push({ id: nextId('sub'), userId: u.id, activityId: act, imageUrl: PLACEHOLDER_IMG(act.toUpperCase().slice(0, 8), pick(colors)), note: rand() > 0.5 ? 'Here’s my screenshot!' : '', status: 'pending', createdAt: iso(-rand() * 3 * D) });
  }

  d.suggestions.push({ id: nextId('sug'), userId: participants[3].id, idea: 'Chick-fil-A gift cards!', createdAt: iso(-4 * D) });

  // A little admin history so the activity log isn't empty in the demo.
  const [iesha, jacob] = d.users;
  const seedAction = (actor: User, action: string, target: string | undefined, details: Record<string, unknown>, createdAt: string) =>
    d.actions.push({ id: d.actions.length + 1, actorName: actor.displayName, action, targetName: target, details, createdAt });
  seedAction(iesha, 'event_created', undefined, { title: kickoff.title, kind: 'active', campus: 'duke' }, iso(-14 * D));
  seedAction(jacob, 'submission_approved', demo.displayName, { activityId: 'follow_ig', reason: null }, iso(-10 * D));
  seedAction(jacob, 'submission_rejected', demo.displayName, { activityId: 'repost', reason: 'Screenshot was cropped — we couldn’t see the YAC post.' }, iso(-7 * D));
  seedAction(iesha, 'points_added', demo.displayName, { amount: TIER_POINTS[2], reason: 'Win a Game or Competition: Kickoff cornhole', activityId: 'game_win' }, kickoff.endsAt);

  // Staff-only rewards (0020), own rng so the rest of the seed stays stable:
  // Iesha created the two big past events (Event Host 2/3), Jacob reviewed the demo player's proofs,
  // and 'admin' has reviewed 18 proofs (Gatekeeper 18/25). Jacob was Hero of the Week two weeks ago.
  {
    const sr = rng(2020);
    const admin = d.users.find((u) => u.handle === 'admin')!;
    d.eventCreators[kickoff.id] = iesha.id;
    d.eventCreators[d.events[1].id] = iesha.id;
    for (const s of d.submissions) if (s.userId === demo.id && s.status !== 'pending') s.reviewerId = jacob.id;
    const crowd = d.users.filter((u) => u.role === 'participant' && u.id !== demo.id);
    for (let i = 0; i < 18; i++) {
      const u = crowd[Math.floor(sr() * crowd.length)];
      const created = iso(-(4 + sr() * 14) * D);
      d.submissions.push({
        id: nextId('sub'), userId: u.id, activityId: 'repost', imageUrl: PLACEHOLDER_IMG('REPOST', '#8a4fd8'), note: '',
        status: 'rejected', reviewerId: admin.id, reviewReason: 'We couldn’t see the YAC post in the screenshot.', createdAt: created, reviewedAt: created,
      });
    }
    d.heroReigns.push({ id: nextId('hero'), userId: jacob.id, note: 'Ran the kickoff check-in table', crownedAt: iso(-14 * D), crownedBy: iesha.id, endedAt: iso(-1 * D) });
    seedAction(iesha, 'hero_crowned', jacob.displayName, { note: 'Ran the kickoff check-in table' }, iso(-14 * D));
    seedAction(iesha, 'hero_cleared', jacob.displayName, {}, iso(-1 * D));
  }
  // 0022: RSVPs (own rng so the rest of the seed stays stable). The demo player RSVP'd to the two
  // past events they came to; nobody else who RSVP'd to a past event checked in ("RSVP'd but didn't come").
  {
    const rr = rng(2022);
    const crowd = d.users.filter((u) => u.role === 'participant' && u.id !== demo.id);
    const plan: [string, number][] = [
      ['Kickoff Mixer', 15], ['Trivia Night', 20], ['Fall Welcome Picnic', 8], ['Triangle Trivia Showdown', 18],
      ['Mentorship Circle', 12], ['Winter Service Day', 27],
    ];
    for (const [title, n] of plan) {
      const e = d.events.find((x) => x.title === title);
      if (!e) continue;
      const start = new Date(e.startsAt).getTime();
      const latest = Math.min(start, t) - H;
      const picked = new Set<string>();
      while (picked.size < n) picked.add(crowd[Math.floor(rr() * crowd.length)].id);
      for (const userId of picked) d.rsvps.push({ eventId: e.id, userId, createdAt: new Date(latest - rr() * 6 * D).toISOString() });
      if (title === 'Kickoff Mixer' || title === 'Fall Welcome Picnic') d.rsvps.push({ eventId: e.id, userId: demo.id, createdAt: new Date(start - 2 * D).toISOString() });
    }
  }
  // 0024: the demo player RSVP'd to today's live Duke event (Home shows the "📅 Today" chip until they
  // check in) and to a pickleball meetup starting in about 50 minutes (its "⏰ Starts in 1 hour" reminder
  // goes out the first time the app loads).
  {
    const study = d.events.find((x) => x.title === 'Study Break Social');
    if (study) d.rsvps.push({ eventId: study.id, userId: demo.id, createdAt: iso(-1 * D) });
    d.events.push({ id: nextId('evt'), title: 'Pickleball Meetup', campus: 'duke', crossCampus: false, kind: 'active', location: 'Wilson Rec Courts', startsAt: iso(50 * 60_000), endsAt: iso(50 * 60_000 + 2 * H), password: 'DINK', activityId: 'home_event', attendeeCount: 0, checkInGraceMinutes: 60 });
    const pb = d.events[d.events.length - 1];
    d.rsvps.push({ eventId: pb.id, userId: demo.id, createdAt: iso(-2 * D) });
  }
  // 0025: one saved announcement template and one private staff note on the demo player.
  d.templates = [{ id: nextId('tpl'), title: 'Game night this {date}! 🎲', body: 'Board games, snacks and bonus points at {location}. Check in at the door with the password. See you at {event}!', createdBy: iesha.id, createdAt: iso(-9 * D) }];
  d.playerNotes = [{ id: nextId('note'), userId: demo.id, authorId: jacob.id, body: 'Offered to help run the spring cornhole tournament. Follow up in March!', createdAt: iso(-5 * D) }];
  // 0026 (own rng so the rest of the seed stays stable):
  //  • Photo wall: two picnic regulars shared approved photos (one more is approved but not shared, so it stays off the wall).
  //  • My friends: two people joined with the demo player's code; one came to Trivia Night (+35 for both).
  //  • Follow-ups: the Kickoff Mixer follow-up already went out; the other past events show "Send follow-up now".
  {
    const xr = rng(2026);
    const picnic = d.events.find((e) => e.title === 'Fall Welcome Picnic')!;
    const goers = [...new Set(d.ledger.filter((l) => l.source === 'checkin' && l.refId === picnic.id && l.userId !== demo.id).map((l) => l.userId))];
    const scenes: [string, string, boolean][] = [['#7fc8f8', '#5aa469', true], ['#ffb38a', '#6cbf5a', true], ['#c3b1e1', '#4f9d69', false]];
    goers.slice(0, scenes.length).forEach((userId, i) => {
      const [sky, grass, share] = scenes[i];
      const at = new Date(new Date(picnic.endsAt).getTime() + (i + 1) * H).toISOString();
      d.submissions.push({
        id: nextId('sub'), userId, activityId: 'event_photos', eventId: picnic.id, imageUrl: PHOTO_IMG(sky, grass, i), note: i === 0 ? 'Best picnic ever!' : '',
        status: 'approved', reviewerId: iesha.id, createdAt: at, reviewedAt: at, shareOnWall: share,
      });
    });
    const trivia = d.events.find((e) => e.title === 'Trivia Night')!;
    const taken = new Set([demo.id, ...goers]);
    const pool = d.users.filter((u) => u.role === 'participant' && !taken.has(u.id) && !u.referredBy && d.ledger.some((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 60));
    const pickFriend = () => pool.splice(Math.floor(xr() * pool.length), 1)[0];
    const came = pickFriend();
    const notYet = d.users.find((u) => u.role === 'participant' && !taken.has(u.id) && u !== came && !d.ledger.some((l) => l.userId === u.id))!;
    for (const f of [came, notYet]) {
      f.referredBy = demo.id;
      f.createdAt = iso(-(f === came ? 9 : 2) * D);
      f.tourDoneAt = f.createdAt;
    }
    // came: their points move out of an existing seed row (their total stays the same); the demo player gets the real +35.
    const row = d.ledger.find((l) => l.userId === came.id && l.source === 'seed' && l.amount >= 60)!;
    row.amount -= TIER_POINTS[2] + TIER_POINTS[1];
    d.ledger.push({ id: nextId('led'), userId: came.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: trivia.id, reason: `Checked in: ${trivia.title}`, createdAt: trivia.startsAt });
    d.ledger.push({ id: nextId('led'), userId: came.id, amount: TIER_POINTS[1], source: 'referral', activityId: 'joined_with_code', refId: `joined:${came.id}`, reason: 'Joined with a friend code', createdAt: trivia.startsAt });
    d.ledger.push({ id: nextId('led'), userId: demo.id, amount: TIER_POINTS[1], source: 'referral', activityId: 'bring_new_alum', refId: came.id, reason: `Brought a new alum: ${came.displayName}`, createdAt: trivia.startsAt });
    d.notifications.unshift({ id: nextId('ntf'), userId: demo.id, kind: 'points_adjusted', title: `+${TIER_POINTS[1]} for bringing a friend`, body: `${came.displayName} checked in to their first YAC event.`, read: true, createdAt: trivia.startsAt });
    const kickoffClosed = new Date(new Date(kickoff.endsAt).getTime() + kickoff.checkInGraceMinutes * 60_000 + 10 * 60_000).toISOString();
    d.followups = { [kickoff.id]: { sentAt: kickoffClosed, attended: 1, missed: d.rsvps.filter((r) => r.eventId === kickoff.id && r.userId !== demo.id).length, emailed: 9 } };
    d.notifications.push({ id: nextId('ntf'), userId: demo.id, kind: 'event_followup', title: thanksTitle(kickoff.title), body: thanksBody(kickoff.id, undefined, activityById('survey')!.title, TIER_POINTS[3], SURVEY_POINTS), read: true, createdAt: kickoffClosed });
    d.actions.push({ id: 0, actorName: '', action: 'event_followup_sent', details: { title: kickoff.title, attended: 1, missed: d.followups[kickoff.id].missed, emailed: 9, automatic: true }, createdAt: kickoffClosed });
  }
  // 0030 (own rng so the rest of the seed stays stable): five regulars also came to the Kickoff Mixer and
  // four rated it in the app (one anonymously). Their check-in and survey points MOVE out of an existing seed
  // row, so totals and the leaderboard don't change. The demo player came too and hasn't rated it yet
  // (window open ~2 more days) → "📝 Rate this event (+5)" on the past event card.
  {
    const sr = rng(2030);
    const regs = d.users.filter((u) => u.role === 'participant' && u !== demo && !u.referredBy
      && !d.ledger.some((l) => l.userId === u.id && l.source === 'checkin')
      && d.ledger.some((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 50 && l.createdAt <= kickoff.startsAt));
    const answers: [number, string, string, string, boolean][] = [
      [5, 'Cornhole tournament and meeting people from my year!', '', 'Do this every semester please 🐂', false],
      [4, 'The gardens at golden hour', 'A bit hard to find the group at first', 'Maybe a YAC sign at the entrance?', false],
      [5, 'Free snacks + the yak stickers', '', '', true],
      [3, 'Catching up with old friends', 'Ran out of drinks early', 'More water and lemonade next time', false],
    ];
    const picked: User[] = [];
    while (picked.length < 5 && regs.length) picked.push(regs.splice(Math.floor(sr() * regs.length), 1)[0]);
    picked.forEach((u, i) => {
      const row = d.ledger.find((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 50 && l.createdAt <= kickoff.startsAt)!;
      const a = answers[i];
      row.amount -= TIER_POINTS[2] + (a ? SURVEY_POINTS : 0);
      d.ledger.push({ id: nextId('led'), userId: u.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: kickoff.id, reason: `Checked in: ${kickoff.title}`, createdAt: kickoff.startsAt });
      if (!a) return;
      const at = new Date(new Date(kickoff.endsAt).getTime() + (3 + i * 7) * H).toISOString();
      (d.surveys ??= []).push({ id: nextId('srv'), eventId: kickoff.id, userId: u.id, rating: a[0], favorite: a[1], leastFavorite: a[2], comments: a[3], anonymous: a[4], createdAt: at });
      d.ledger.push({ id: nextId('led'), userId: u.id, amount: SURVEY_POINTS, source: 'survey', activityId: 'event_survey', refId: kickoff.id, reason: `Event feedback survey: ${kickoff.title}`, createdAt: at });
    });
  }
  // 0032 demo email history (own rng so the rest of the seed stays stable): a few past sends with
  // approximate opens/clicks, a couple of bounces and unsubscribes, some "too late (budget)" skips, and
  // one player whose address bounces (Players → "Bouncing email").
  {
    const er = rng(3232);
    const hex = () => Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(er() * 16)]).join('');
    d.unsubTokens = Object.fromEntries(d.users.map((u) => [u.id, hex()]));
    d.messages = [];
    d.emailEvents = [];
    const msgs = d.messages;
    const evs = d.emailEvents;
    const app = APP_URL;
    const parts = d.users.filter((u) => u.role === 'participant');
    const staffUsers = d.users.filter((u) => u.role !== 'participant');
    const trivia = d.events.find((e) => e.title === 'Trivia Night') ?? kickoff;
    const send = (
      campaignId: string, label: string, kind: EmailKind, at: number, people: User[],
      o: { subject: string; open: number; click: number; bounce?: number; unsub?: number; expired?: number; urls: string[] },
    ) => {
      people.forEach((u, i) => {
        const id = nextId('msg');
        const expired = i >= people.length - (o.expired ?? 0);
        const bounced = !expired && er() < (o.bounce ?? 0);
        const sentAt = at + i * 3_000;
        msgs.push({
          id, kind, campaignId, campaignLabel: label, userId: u.id, email: u.email.toLowerCase(), subject: o.subject, text: '', html: '',
          priority: emailPriority(kind), sendBefore: null, status: expired ? 'skipped_expired' : bounced ? 'bounced' : 'sent', attempts: expired ? 0 : 1,
          sentAt: expired ? undefined : new Date(sentAt).toISOString(), createdAt: new Date(at).toISOString(),
          error: expired ? 'Too late to send (daily email budget was used up).' : bounced ? '550 5.1.1 The email account that you tried to reach does not exist.' : undefined,
        });
        if (expired) return;
        if (bounced) {
          evs.push({ messageId: id, userId: u.id, type: 'bounce', createdAt: new Date(sentAt + 20 * 60_000).toISOString() });
          return;
        }
        if (er() < o.open) {
          const openAt = sentAt + er() * 1.5 * D;
          evs.push({ messageId: id, userId: u.id, type: 'open', createdAt: new Date(openAt).toISOString() });
          if (er() < o.click / o.open) evs.push({ messageId: id, userId: u.id, type: 'click', url: o.urls[Math.floor(er() * o.urls.length)], createdAt: new Date(openAt + 60_000).toISOString() });
        }
        if (er() < (o.unsub ?? 0) && /^alum2/.test(u.handle)) {
          evs.push({ messageId: id, userId: u.id, type: 'unsubscribe', createdAt: new Date(sentAt + 3 * H).toISOString() });
          setEmailPrefsOf(u, { announcements: false, events: false, wrapped: false });
        }
      });
    };
    const ann = (title: string, body: string, audience: 'all' | 'campus', campus: CampusId | undefined, at: number, recipientCount: number, emailCount: number) => {
      const id = nextId('ann');
      d.announcements.push({ id, title, body, audience, campus, sendEmail: true, recipientCount, emailCount, senderName: 'Iesha L.', createdAt: new Date(at).toISOString() });
      return id;
    };
    const kick = new Date(kickoff.startsAt).getTime();
    const a1At = kick - 3 * D;
    const optedIn = parts.filter((u) => u.emailOptIn);
    const a1 = ann('Kickoff Mixer is this Saturday!', 'Hi {first_name}! Kickoff Mixer is Saturday at Duke Gardens. Come say hi, check in at the door and grab your first points. {campus_pun}', 'all', undefined, a1At, d.users.length, optedIn.length);
    send(`announcement:${a1}`, 'Kickoff Mixer is this Saturday!', 'announcement', a1At, optedIn, { subject: 'YACquest: Kickoff Mixer is this Saturday!', open: 0.52, click: 0.17, bounce: 0.006, unsub: 0.03, urls: [app, `${app}#/earn`] });
    const rsvpd = shuffleSeeded(parts.filter((u) => u.emailOptIn && u.campus === 'duke'), er).slice(0, 24);
    send(`event_reminder:${kickoff.id}`, `Reminder · ${kickoff.title}`, 'event_reminder', kick - H, rsvpd, { subject: `Reminder: ${kickoff.title} starts soon`, open: 0.7, click: 0.08, urls: [app] });
    const came = rsvpd.slice(0, 18);
    send(`event_followup:${kickoff.id}`, `Follow-up · ${kickoff.title}`, 'event_followup', new Date(kickoff.endsAt).getTime() + 2 * H, came, { subject: `Thanks for coming to ${kickoff.title}!`, open: 0.6, click: 0.33, urls: [`${app}#/survey/${kickoff.id}`] });
    const unc = parts.filter((u) => u.campus === 'unc' && u.emailOptIn);
    const a2At = Date.now() - 4 * D;
    const a2 = ann('Trivia Night recap + photos', 'Thanks for a great {campus} Trivia Night! Photos are up — upload yours in Earn for bonus points. You are {points_to_goal} points from the prize.', 'campus', 'unc', a2At, unc.length, unc.length);
    send(`announcement:${a2}`, 'Trivia Night recap + photos', 'announcement', a2At, unc, { subject: 'YACquest: Trivia Night recap + photos', open: 0.47, click: 0.12, bounce: 0.01, unsub: 0.02, expired: 9, urls: [`${app}#/earn`, app] });
    send(`event_reminder:${trivia.id}`, `Reminder · ${trivia.title}`, 'event_reminder', new Date(trivia.startsAt).getTime() - H, shuffleSeeded(unc, er).slice(0, 30), { subject: `Reminder: ${trivia.title} starts soon`, open: 0.66, click: 0.06, urls: [app] });
    const wk = Date.now() - 2 * D;
    send(`weekly_report:${new Date(wk).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })}`, 'Weekly report', 'weekly_report', wk, staffUsers, { subject: 'YACquest weekly report', open: 0, click: 0, urls: [] });
    // one player whose mailbox bounces: two hard bounces → emails paused
    const bouncer = parts.find((u) => u.handle === 'alum150');
    if (bouncer) {
      for (const m of msgs.filter((x) => x.userId === bouncer.id).slice(0, 2)) {
        m.status = 'bounced';
        m.error = '550 5.1.1 The email account that you tried to reach does not exist.';
        evs.push({ messageId: m.id, userId: bouncer.id, type: 'bounce', createdAt: m.sentAt ?? m.createdAt });
      }
      d.emailBounced = { [bouncer.id]: iso(-3 * D) };
    }
    d.emailRunAt = iso(-4 * 60_000);
  }
  d.actions.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((a, i) => (a.id = i + 1));
  // 0033 Brew & Quest demo (own rng so the rest of the seed stays stable): a live special event on the demo
  // player's campus (6 of 10 coffee passes already handed out to Duke regulars) and the NC State one tomorrow.
  {
    const br = rng(3333);
    const live = { id: nextId('evt'), title: 'Brew & Quest @ The Study Café', campus: 'duke' as const, crossCampus: false, kind: 'active' as const, location: 'The Study Café', startsAt: iso(-20 * 60_000), endsAt: iso(100 * 60_000), password: 'BREW', activityId: 'home_event', attendeeCount: 0, checkInGraceMinutes: 30 };
    const soon = { id: nextId('evt'), title: 'Brew & Quest @ Cup of Joe', campus: 'ncsu' as const, crossCampus: false, kind: 'active' as const, location: 'Cup of Joe', startsAt: iso(D + 3 * H + 12 * 60_000), endsAt: iso(D + 5 * H + 12 * 60_000), password: 'JOE', activityId: 'home_event', attendeeCount: 0, checkInGraceMinutes: 30 };
    d.events.push(live, soon);
    d.eventRewards = {
      [live.id]: { itemLabel: 'free coffee', limit: 10, venue: 'The Study Café', secretWord: 'MOCHA-42', outfitSet: 'latte_night_scholar', message: 'First quest: meet us at {venue}! The first {limit} people to meet us get {item} on us ☕' },
      [soon.id]: { itemLabel: 'free coffee', limit: 10, venue: 'Cup of Joe', secretWord: 'LATTE-17', outfitSet: 'latte_night_scholar', message: 'First quest: meet us at {venue}! The first {limit} people to meet us get {item} on us ☕' },
    };
    d.rewardPasses = [];
    d.eventUnlocks = [];
    const regs = d.users.filter((u) => u.role === 'participant' && u.campus === 'duke' && u !== demo && d.ledger.some((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 25));
    for (let i = 0; i < 7 && regs.length; i++) {
      const u = regs.splice(Math.floor(br() * regs.length), 1)[0];
      const row = d.ledger.find((l) => l.userId === u.id && l.source === 'seed' && l.amount >= 25)!;
      row.amount -= TIER_POINTS[2]; // moved, so totals and the leaderboard don't change
      const at = iso(-18 * 60_000 + i * 2 * 60_000);
      d.ledger.push({ id: nextId('led'), userId: u.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: live.id, reason: `Checked in: ${live.title}`, createdAt: at });
      live.attendeeCount++;
      for (const itemId of ['cozy_beanie', 'latte_aplus', 'moonlit_nook']) d.eventUnlocks.push({ userId: u.id, itemId, eventId: live.id, at, seenAt: at });
      if (i < 6) d.rewardPasses.push({ eventId: live.id, userId: u.id, series: 'latte_night_scholar', passNo: i + 1, createdAt: at, ...(i < 3 ? { usedAt: iso(-10 * 60_000 + i * 60_000), usedBy: (i === 1 ? 'staff' : 'self') as 'self' | 'staff' } : {}) });
      if (i === 0) u.look = { hat: 'cozy_beanie', accessory: 'latte_aplus', background: 'moonlit_nook' };
    }
    d.eventCreators[live.id] = d.users[0].id;
    // 0034: yesterday's UNC stop of the same series (for the campus scoreboard + the recap card)
    const past = { id: nextId('evt'), title: 'Brew & Quest @ Epilogue', campus: 'unc' as const, crossCampus: false, kind: 'active' as const, location: 'Epilogue', startsAt: iso(-D - 2 * H), endsAt: iso(-D), password: 'EPILOGUE', activityId: 'home_event', attendeeCount: 0, checkInGraceMinutes: 30 };
    d.events.push(past);
    d.eventRewards[past.id] = { itemLabel: 'free coffee', limit: 30, venue: 'Epilogue', secretWord: 'CHAI-23', outfitSet: 'latte_night_scholar', message: 'First quest: meet us at {venue}! The first {limit} people to meet us get {item} on us ☕' };
    const pool = d.users.filter((u) => u.role === 'participant' && u !== demo && (u.campus === 'unc' || (u.campus === 'ncsu' && br() < 0.12)) && !d.eventUnlocks!.some((x) => x.userId === u.id));
    for (let i = 0; i < 16 && pool.length; i++) {
      const u = pool.splice(Math.floor(br() * pool.length), 1)[0];
      const at = iso(-D - 2 * H + (5 + i * 4) * 60_000);
      d.ledger.push({ id: nextId('led'), userId: u.id, amount: TIER_POINTS[2], source: 'checkin', activityId: 'home_event', refId: past.id, reason: `Checked in: ${past.title}`, createdAt: at });
      past.attendeeCount++;
      for (const itemId of ['cozy_beanie', 'latte_aplus', 'moonlit_nook']) d.eventUnlocks!.push({ userId: u.id, itemId, eventId: past.id, at, seenAt: at });
      if (i < 13) d.rewardPasses!.push({ eventId: past.id, userId: u.id, series: 'latte_night_scholar', passNo: i + 1, createdAt: at, usedAt: at, usedBy: 'self' });
      if (br() < 0.5) u.look = { ...u.look, hat: 'cozy_beanie', accessory: br() < 0.6 ? 'latte_aplus' : u.look?.accessory };
    }
    d.eventCreators[past.id] = d.users[1].id;
    d.followups ??= {};
    d.followups[past.id] = { sentAt: iso(-D + 30 * 60_000), attended: past.attendeeCount, missed: 0, emailed: 0 };
  }
  // 0034: the default campaign, and a few brand-new players who haven't confirmed their email yet
  d.campaigns = [{ ...DEFAULT_CAMPAIGN, updatedAt: CYCLE.start }];
  {
    const vr = rng(3434);
    const fresh = d.users.filter((u) => u.role === 'participant' && u !== demo);
    for (let i = 0; i < 9; i++) {
      const u = fresh[Math.floor(vr() * fresh.length)];
      u.emailVerified = false;
      u.emailVerifiedAt = null;
    }
  }
  return d;
}

/** 0026 demo event photos: a tiny pixel picnic scene (sky, sun, grass, blanket, two little people). */
const PHOTO_IMG = (sky: string, grass: string, variant: number) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 32 24" shape-rendering="crispEdges"><rect width="32" height="24" fill="${sky}"/><rect x="${24 - variant * 6}" y="2" width="4" height="4" fill="#ffd34d"/><rect x="2" y="5" width="6" height="2" fill="#fff" opacity=".9"/><rect x="4" y="4" width="3" height="1" fill="#fff" opacity=".9"/><rect x="14" y="3" width="5" height="2" fill="#fff" opacity=".8"/><rect y="14" width="32" height="10" fill="${grass}"/><rect x="${3 + variant}" y="9" width="2" height="6" fill="#6b4226"/><rect x="${1 + variant}" y="6" width="6" height="4" fill="#2f7d32"/><rect x="10" y="17" width="12" height="5" fill="#e04848"/><rect x="10" y="17" width="2" height="1" fill="#fff"/><rect x="14" y="17" width="2" height="1" fill="#fff"/><rect x="18" y="17" width="2" height="1" fill="#fff"/><rect x="12" y="19" width="2" height="1" fill="#fff"/><rect x="16" y="19" width="2" height="1" fill="#fff"/><rect x="20" y="19" width="2" height="1" fill="#fff"/><rect x="12" y="12" width="2" height="2" fill="#f1c7a3"/><rect x="11" y="14" width="4" height="4" fill="#3b6fd8"/><rect x="19" y="12" width="2" height="2" fill="#8d5a3b"/><rect x="18" y="14" width="4" height="4" fill="#f2b33d"/><rect x="${25 - variant}" y="18" width="3" height="2" fill="#0b2a5b"/></svg>`,
  );

// Expose for tests
export const __test = { emailHealthSync, setDemoEmailHealth, purgeEmailData, clearSensitiveBodies, queueVerification, grantEventReward, expandOutbox, campaignFor, unsubTokenFor, surveyRowsFor, queueEventReminders, queueEventFollowups, queueWrappedNotifications, claimSeasonalFor, clearClosedSeasonalLooks, seasonsFor, backfillCollections, maybeEnqueueWeekly, wrappedFor, load, pointsOf, rankedParticipants, setSession, addLedger, deliverOutbox, badgesFor, unlocksFor, shoutoutSync, staffStats, staffUnlocksFor, legendaryFor, streakFor };

// ───────────────────────────── team (chairs only) ─────────────────────────────

export async function listTeam(): Promise<TeamMember[]> {
  await delay();
  requireRole('chair');
  return load()
    .users.filter((u) => u.role === 'admin' || u.role === 'chair')
    .sort((a, b) => Number(b.role === 'chair') - Number(a.role === 'chair') || a.displayName.localeCompare(b.displayName))
    .map((u) => ({ id: u.id, displayName: u.displayName, handle: u.handle, email: u.email, role: u.role, emailVerified: isVerified(u) }));
}

/** SERVER RULE (set_role, 0011): chair-only; chairs can't be demoted here; up to MAX_CHAIRS chairs (confirmed email). */
export async function setRole(userId: string, role: 'participant' | 'admin' | 'chair'): Promise<void> {
  await delay();
  const caller = requireRole('chair');
  if (role !== 'participant' && role !== 'admin' && role !== 'chair') return fail('bad_role', 'Unknown role.');
  const d = load();
  const u = d.users.find((x) => x.id === userId);
  if (!u) return fail('not_found', 'Person not found.');
  if (u.role === 'chair') return fail('forbidden', role === 'chair' ? 'That person is already a YACquest Chair.' : 'A YACquest Chair can’t be changed here.');
  // 0034: staff roles need a confirmed email
  if ((role === 'chair' || role === 'admin') && !isVerified(u)) return fail('not_verified', `They need to confirm their email before they can be ${role === 'chair' ? 'a YACquest Chair' : 'an admin'}.`);
  if (role === 'chair') {
    if (d.users.filter((x) => x.role === 'chair').length >= MAX_CHAIRS) return fail('chair_limit', `There are already ${MAX_CHAIRS} YACquest Chairs.`);
  }
  const from = u.role;
  u.role = role;
  if (from !== role) logAction('role_changed', u, { from, to: role }, caller);
  if (from !== 'participant' && role === 'participant') leaveStaffRewards(u, caller);
  if (role === 'chair') notify(u.id, 'announcement', 'You are now a YACquest Chair', `${caller.displayName} made you a YACquest Chair. You can now manage the team, prizes and settings.`);
  else notify(u.id, 'announcement', role === 'admin' ? 'You are now a YACquest admin' : 'Your admin access was removed', role === 'admin' ? 'You can now review submissions and award points.' : 'You are back to being a regular adventurer.');
  refreshPrizeRace();
  save();
  emitChange();
}

// ───────────── 0040 pre-approved admins (YACquest Chairs only) ─────────────

/**
 * SERVER RULE (preapproved_promote, 0040): a verified PARTICIPANT whose email is on the list (unused) becomes an
 * admin: set_role's notice, one 'role_changed' log row (actor System, reason 'pre-approved'), entry marked used.
 * Never demotes, never touches chairs/admins.
 */
function promotePreapproved(u: User): boolean {
  const d = load();
  if (u.role !== 'participant' || !isVerified(u)) return false;
  const row = (d.preapproved ?? []).find((p) => p.email === u.email.trim().toLowerCase() && !p.usedAt);
  if (!row) return false;
  u.role = 'admin';
  row.usedAt = now();
  row.usedBy = u.id;
  logAction('role_changed', u, { from: 'participant', to: 'admin', reason: 'pre-approved' }, null);
  notify(u.id, 'announcement', 'You’re now a YACquest admin', 'You can review submissions, award points and run events. Thanks for helping!');
  refreshPrizeRace();
  return true;
}

const accountFor = (d: Db, email: string) => d.users.filter((u) => u.email.trim().toLowerCase() === email).sort((a, b) => Number(b.role !== 'participant') - Number(a.role !== 'participant'))[0];

/** SERVER RULE (list_preapproved_admins, 0040): chair only. */
export async function listPreapprovedAdmins(): Promise<PreapprovedAdmin[]> {
  await delay(80);
  requireRole('chair');
  const d = load();
  return [...(d.preapproved ?? [])]
    .sort((a, b) => Number(!b.usedAt) - Number(!a.usedAt) || b.addedAt.localeCompare(a.addedAt) || a.email.localeCompare(b.email))
    .map((p) => {
      const u = (p.usedBy && d.users.find((x) => x.id === p.usedBy)) || accountFor(d, p.email);
      const status: PreapprovedStatus = !u ? (p.usedAt ? 'removed' : 'waiting') : u.role !== 'participant' ? 'admin' : p.usedAt ? 'removed' : !isVerified(u) ? 'needs_confirm' : 'signed_up';
      return {
        email: p.email, addedAt: p.addedAt, addedByName: d.users.find((x) => x.id === p.addedBy)?.displayName, status,
        ...(u ? { userId: u.id, displayName: u.displayName, handle: u.handle } : {}), ...(p.usedAt ? { usedAt: p.usedAt } : {}),
      };
    });
}

/** SERVER RULE (add_preapproved_admins, 0040): chair only; trim + lower-case; skip invalid / duplicate / listed / staff; promote verified participants now. */
export async function addPreapprovedAdmins(emails: string[]): Promise<PreapprovedAddResult> {
  await delay();
  const caller = requireRole('chair');
  if (!emails.some((e) => e.trim())) return fail('invalid', 'Paste at least one email.');
  if (emails.length > PREAPPROVED_MAX) return fail('invalid', `At most ${PREAPPROVED_MAX} emails at a time.`);
  const d = load();
  d.preapproved ??= [];
  const out: PreapprovedAddResult = { added: [], skipped: [] };
  const seen = new Set<string>();
  for (const raw of emails) {
    if (!raw.trim()) continue;
    const e = normEmail(raw);
    if (!e) { out.skipped.push({ email: raw.trim().slice(0, 254), reason: 'invalid' }); continue; }
    if (seen.has(e)) { out.skipped.push({ email: e, reason: 'duplicate' }); continue; }
    seen.add(e);
    if (d.preapproved.some((p) => p.email === e)) { out.skipped.push({ email: e, reason: 'already_listed' }); continue; }
    const u = accountFor(d, e);
    if (u && u.role !== 'participant') { out.skipped.push({ email: e, reason: 'already_admin' }); continue; }
    d.preapproved.push({ email: e, addedBy: caller.id, addedAt: now() });
    out.added.push({ email: e, promoted: !!u && promotePreapproved(u) });
  }
  if (out.added.length) logAction('preapproved_admins_added', undefined, { count: out.added.length, promoted: out.added.filter((a) => a.promoted).length }, caller);
  save();
  return out;
}

/** SERVER RULE (remove_preapproved_admin, 0040): chair only; never demotes anyone. */
export async function removePreapprovedAdmin(email: string): Promise<void> {
  await delay();
  const caller = requireRole('chair');
  const d = load();
  const e = email.trim().toLowerCase();
  const before = (d.preapproved ?? []).length;
  d.preapproved = (d.preapproved ?? []).filter((p) => p.email !== e);
  if (d.preapproved.length < before) logAction('preapproved_admin_removed', undefined, {}, caller);
  save();
}

/** SERVER RULE (step_down_chair, 0011): the caller (a chair) becomes an admin; refused for the last chair. */
export async function stepDownChair(): Promise<void> {
  await delay();
  const caller = requireRole('chair');
  const d = load();
  if (d.users.filter((x) => x.role === 'chair').length <= 1) return fail('last_chair', "You're the only YACquest Chair — make someone else a YACquest Chair first.");
  caller.role = 'admin';
  logAction('role_changed', caller, { from: 'chair', to: 'admin' }, caller);
  notify(caller.id, 'announcement', 'You stepped down as YACquest Chair', 'You are now an admin. Another YACquest Chair can remove you from the team.');
  refreshPrizeRace();
  save();
  emitChange();
}

/** SERVER RULE (admin_rename_user): admins/chairs can fix a display name the filter missed. */
export async function adminRenameUser(userId: string, displayName: string): Promise<void> {
  await delay();
  requireRole('admin', 'chair');
  const name = displayName.trim();
  if (name.length < 2 || name.length > 24) fail('displayName', 'Display name: 2–24 characters.');
  if (!nameIsClean(name)) fail('displayName', NAME_NOT_ALLOWED);
  const d = load();
  const u = d.users.find((x) => x.id === userId);
  if (!u) return fail('not_found', 'Person not found.');
  const from = u.displayName;
  u.displayName = name;
  for (const c of d.claims) if (c.userId === u.id && c.status !== 'revoked') c.displayName = name;
  notify(u.id, 'announcement', 'Your display name was updated', `An admin changed your display name to “${name}”.`);
  logAction('user_renamed', u, { from, to: name });
  save();
  emitChange();
}

export async function transferChair(userId: string): Promise<void> {
  await delay();
  const caller = requireRole('chair');
  if (userId === caller.id) return fail('forbidden', 'Pick someone else.');
  const d = load();
  const target = d.users.find((x) => x.id === userId);
  if (!target) return fail('not_found', 'Person not found.');
  if (target.role === 'chair') return fail('chair_limit', 'That person is already a YACquest Chair.');
  if (!isVerified(target)) return fail('not_verified', 'They need to confirm their email before they can be a YACquest Chair.');
  if (d.users.filter((u) => u.role === 'chair').length > MAX_CHAIRS) return fail('chair_limit', `There are already ${MAX_CHAIRS} YACquest Chairs.`);
  const from = target.role;
  target.role = 'chair';
  caller.role = 'admin';
  logAction('role_changed', target, { from, to: 'chair' }, caller);
  logAction('role_changed', caller, { from: 'chair', to: 'admin' }, caller);
  notify(target.id, 'announcement', 'You are now a YACquest Chair', `${caller.displayName} handed you their YACquest Chair seat.`);
  notify(caller.id, 'announcement', 'YACquest Chair seat handed over', `${target.displayName} is now a YACquest Chair. You are an admin.`);
  refreshPrizeRace();
  save();
  emitChange();
}

// ───────────────────────────── emails + action log (chairs) ─────────────────────────────
// Mirrors 0004_emails_and_audit.sql. In the real app the Edge Function `send-emails` sends
// the outbox every 10 minutes; here a timer "sends" each email a second or two later.

function defaultReportSettings(): ReportSettings {
  return {
    weeklyEnabled: true,
    weeklyDay: 1,
    weeklyHour: 9,
    nearGoalPoints: 75,
    recipients: [],
    includeChairs: true,
    includeAdmins: true,
    prizeAlertsEnabled: true,
    updatedAt: undefined,
  };
}

/** SERVER RULE (triggers in 0004): every admin change is appended to admin_actions. */
function logAction(action: string, target: { displayName: string } | undefined, details: Record<string, unknown> = {}, actor?: User | null) {
  const d = load();
  const who = actor === undefined ? d.users.find((u) => u.id === sessionUserId()) ?? null : actor;
  const id = (d.actions[d.actions.length - 1]?.id ?? 0) + 1;
  d.actions.push({ id, actorName: who?.displayName ?? '', action, targetName: target?.displayName, details, createdAt: now() });
}

/** Extra recipients ∪ chairs ∪ admins (per settings), lower-case, no duplicates. */
function reportRecipients(): string[] {
  const d = load();
  const s = d.reportSettings;
  const out = new Set(s.recipients.map((e) => e.trim().toLowerCase()).filter(Boolean));
  for (const u of d.users) {
    if ((u.role === 'chair' && s.includeChairs) || (u.role === 'admin' && s.includeAdmins)) out.add(u.email.toLowerCase());
  }
  return [...out].sort();
}

/** Inserts into the outbox unless the dedupe key was already used. Returns true if queued. */
function enqueueEmail(kind: EmailKind, to: string[], subject: string, text: string, html: string, dedupeKey: string): boolean {
  const d = load();
  if (!to.length || d.outbox.some((r) => r.dedupeKey === dedupeKey)) return false;
  const row: OutboxRow = { id: nextId('eml'), kind, toEmails: to, subject, text, html, dedupeKey, status: 'pending', attempts: 0, createdAt: now() };
  d.outbox.push(row);
  expandOutbox(row);
  scheduleDelivery();
  return true;
}

/** SERVER RULE (0032 email_campaign): which send this belongs to, its label, and when it expires. */
function campaignFor(kind: string, dedupeKey: string, subject: string, createdAt: string): { id: string; label: string; sendBefore: string | null } {
  const d = load();
  const ref = dedupeKey.split(':')[1] ?? '';
  if (kind === 'announcement') {
    const a = d.announcements.find((x) => x.id === ref);
    const mentioned = a
      ? d.events.filter((e) => e.title.trim().length >= 4 && new Date(e.startsAt) > new Date(createdAt) && `${a.title} ${a.body}`.toLowerCase().includes(e.title.trim().toLowerCase()))
          .map((e) => new Date(e.startsAt).toISOString()).sort()[0]
      : undefined;
    return { id: `announcement:${ref}`, label: a?.title ?? subject, sendBefore: sendBeforeFor(kind, { createdAt, mentionedEventStartsAt: mentioned }) };
  }
  if (kind === 'event_reminder' || kind === 'event_followup') {
    const e = d.events.find((x) => x.id === ref);
    return {
      id: `${kind}:${ref}`,
      label: `${kind === 'event_reminder' ? 'Reminder' : 'Follow-up'} · ${e?.title ?? 'event'}`,
      sendBefore: sendBeforeFor(kind, { createdAt, eventStartsAt: e ? new Date(e.startsAt).toISOString() : undefined, eventEndsAt: e ? new Date(e.endsAt).toISOString() : undefined }),
    };
  }
  if (kind === 'wrapped') return { id: `wrapped:${ref}`, label: `Wrapped · ${ref}`, sendBefore: sendBeforeFor(kind, { createdAt, cycleEndsAt: new Date(CYCLE.end).toISOString() }) };
  if (kind === 'weekly_report') {
    const day = new Date(createdAt).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    return { id: `weekly_report:${day}`, label: `Weekly report · ${new Date(createdAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })}`, sendBefore: sendBeforeFor(kind, { createdAt }) };
  }
  if (kind === 'prize_qualified' || kind === 'prize_info') return { id: `prize:${ref}`, label: subject, sendBefore: null };
  if (kind === 'test') return { id: 'test', label: 'Test emails', sendBefore: null };
  if (kind === 'verify_email') return { id: 'verify_email', label: 'Email confirmations', sendBefore: sendBeforeFor(kind, { createdAt }) };
  return { id: `${kind}:${dedupeKey}`, label: subject, sendBefore: null };
}

/** 0032: the person's random unsubscribe token (never their id). */
function unsubTokenFor(userId: string): string {
  const d = load();
  d.unsubTokens ??= {};
  if (!d.unsubTokens[userId]) d.unsubTokens[userId] = Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  return d.unsubTokens[userId];
}

/** SERVER RULE (0032 email_expand_outbox): one personalized message per address. */
function expandOutbox(o: OutboxRow) {
  const d = load();
  d.messages ??= [];
  const camp = campaignFor(o.kind, o.dedupeKey, o.subject, o.createdAt);
  const participant = isParticipantEmail(o.kind);
  for (const email of [...new Set(o.toEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))]) {
    const u = d.users.find((x) => x.email.toLowerCase() === email);
    if (o.kind === 'verify_email') {
      // 0034: the confirmation email is complete already (transactional: never skipped for "emails off")
      d.messages.push({
        id: nextId('msg'), outboxId: o.id, kind: o.kind, campaignId: camp.id, campaignLabel: camp.label, userId: u?.id, email,
        subject: o.subject, text: o.text, html: o.html, priority: emailPriority(o.kind), sendBefore: camp.sendBefore,
        status: u && d.emailBounced?.[u.id] ? 'skipped_bouncing' : 'pending', attempts: 0, createdAt: o.createdAt,
      });
      continue;
    }
    const r = renderForRecipient(
      { kind: o.kind, subject: o.subject, text: o.text, html: o.html, campaignId: camp.id },
      u ? { displayName: u.displayName, campus: u.campus, points: pointsOf(u.id), friendCode: u.friendCode } : null,
      { unsubToken: u && participant ? unsubTokenFor(u.id) : null, events: d.events, now: new Date(o.createdAt), goal: PRIZE.goal },
    );
    // 0039: each member email checks its own type ("Announcements" / "Event reminders and thank-yous" / "Yearly Wrapped")
    const status: EmailStatus = u && participant && !emailKindOn(o.kind, emailPrefsOf(u)) ? 'skipped_opted_out' : u && participant && !isVerified(u) ? 'skipped_unverified' : u && d.emailBounced?.[u.id] ? 'skipped_bouncing' : 'pending';
    d.messages.push({
      id: nextId('msg'), outboxId: o.id, kind: o.kind, campaignId: camp.id, campaignLabel: camp.label, userId: u?.id, email,
      subject: r.subject, text: r.text, html: r.html, priority: emailPriority(o.kind), sendBefore: camp.sendBefore,
      status, attempts: 0, createdAt: o.createdAt,
      error: status === 'skipped_opted_out' ? emailTypeOffError(o.kind) : status === 'skipped_unverified' ? 'Email not confirmed yet: in-app only.' : status === 'skipped_bouncing' ? 'Paused: emails to this address bounce.' : undefined,
    });
  }
  rollupOutbox(o.id);
}

/** Outbox row → sent/failed once none of its messages can still go out. */
function rollupOutbox(outboxId: string | undefined) {
  const d = load();
  const o = d.outbox.find((x) => x.id === outboxId);
  const ms = (d.messages ?? []).filter((m) => m.outboxId === outboxId);
  if (!o || !ms.length) return;
  o.attempts = Math.max(0, ...ms.map((m) => m.attempts));
  if (ms.some((m) => m.status === 'pending' || m.status === 'sending' || (m.status === 'failed' && m.attempts < 5))) {
    o.status = ms.some((m) => m.status === 'sending') ? 'sending' : ms.some((m) => m.status === 'failed') ? 'failed' : 'pending';
    o.lastError = ms.find((m) => m.status === 'failed')?.error;
    return;
  }
  const sent = ms.some((m) => m.status === 'sent' || m.status === 'bounced');
  o.status = sent ? 'sent' : 'failed';
  o.sentAt = sent ? o.sentAt ?? now() : o.sentAt;
  o.lastError = sent ? undefined : ms.find((m) => m.error)?.error ?? 'Nothing was sent.';
}

/** Demo stand-in for SMTP: addresses at *.invalid are rejected, so the Retry button can be tried. */
const rejects = (m: MessageRow) => /\.invalid$/i.test(m.email);

/** SERVER RULE (0032 claim_email_messages): expiry, opt-out, rolling 24 h budget + reserve, priority order. */
function startSending(at?: number) {
  const d = load();
  const t = at ?? Date.now();
  const touched = new Set<string | undefined>();
  const open = (d.messages ?? []).filter((m) => m.status === 'pending' || (m.status === 'failed' && m.attempts < 5));
  const plan = planBatch(
    open.map((m) => ({ id: m.id, priority: m.priority, createdAt: m.createdAt, sendBefore: m.sendBefore, notBefore: m.notBefore })),
    {
      now: new Date(t),
      sentLast24h: (d.messages ?? []).filter((m) => (m.status === 'sent' || m.status === 'bounced') && m.sentAt && t - new Date(m.sentAt).getTime() < 86_400_000).length,
      budget: BUDGET.daily,
      reserve: BUDGET.reserve,
      limit: 500,
    },
  );
  for (const m of open) {
    const u = m.userId ? d.users.find((x) => x.id === m.userId) : undefined;
    if (plan.expired.includes(m.id)) Object.assign(m, { status: 'skipped_expired', error: 'Too late to send (daily email budget was used up).', text: '', html: '' });
    else if (u && (d.emailBounced?.[u.id] || !emailKindOn(m.kind, emailPrefsOf(u))))
      Object.assign(m, { status: d.emailBounced?.[u.id] ? 'skipped_bouncing' : 'skipped_opted_out', error: d.emailBounced?.[u.id] ? 'Paused: emails to this address bounce.' : emailTypeOffError(m.kind), text: '', html: '' });
    else if (plan.send.includes(m.id)) {
      m.status = 'sending';
      m.attempts++;
    } else continue;
    touched.add(m.outboxId);
  }
  touched.forEach(rollupOutbox);
}
function finishSending() {
  const d = load();
  const touched = new Set<string | undefined>();
  for (const m of d.messages ?? [])
    if (m.status === 'sending') {
      if (rejects(m)) Object.assign(m, { status: 'failed', error: '550 5.1.1 Recipient address rejected (demo)' });
      else Object.assign(m, { status: 'sent', sentAt: now(), error: undefined, text: '', html: '' });
      touched.add(m.outboxId);
    }
  touched.forEach(rollupOutbox);
  d.emailRunAt = now();
}
/** Sends everything pending right away (tests use this instead of waiting for the timer). `at`: pretend it's that time (ms), e.g. after a cancel window. */
function deliverOutbox(at?: number) {
  // a timer queued earlier must not pick up rows the caller retries afterwards
  if (deliveryTimer) {
    clearTimeout(deliveryTimer);
    deliveryTimer = null;
  }
  startSending(at);
  finishSending();
  save();
}
let deliveryTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleDelivery() {
  if (deliveryTimer) return;
  deliveryTimer = setTimeout(() => {
    startSending();
    save();
    setTimeout(() => {
      deliveryTimer = null;
      finishSending();
      save();
    }, 900);
  }, 700);
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** SERVER RULE (prize alert triggers): email the committee when someone wins / sends delivery info. */
function prizeAlert(kind: 'prize_qualified' | 'prize_info', c: PrizeClaim) {
  const d = load();
  if (!d.reportSettings?.prizeAlertsEnabled) return;
  const to = reportRecipients();
  if (!to.length) return;
  const campus = CAMPUSES.find((x) => x.id === c.campus)?.name ?? c.campus;
  if (kind === 'prize_qualified') {
    const subject = `YACquest: ${c.displayName} won prize spot #${c.spot}`;
    const lines = [
      `${c.displayName} (${campus}) just reached ${PRIZE.goal} points and won prize spot #${c.spot} of ${PRIZE.count} — a ${PRIZE.name}.`,
      'We’re waiting for them to send their delivery info. You’ll get another email when they do.',
    ];
    enqueueEmail(kind, to, subject, [...lines, yakLineText()].join('\n\n'), emailHtml(`${c.displayName} won prize spot #${c.spot}`, lines.map((l) => `<p>${esc(l)}</p>`).join('') + yakLineHtml()), `prize_qualified:${c.userId}:${c.spot}:${c.qualifiedAt}`);
  } else {
    // 0039: no delivery details in the email — only who, which spot, where to look (Admin → Prizes) and the reference.
    const k = c.contact!;
    const deadline = new Date(`${PRIZE.fulfillBy}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const m = prizeInfoEmail({ name: c.displayName, campusName: campus, spot: c.spot, reference: c.reference, valueUsd: PRIZE.valueUsd, deadline }, APP_URL);
    enqueueEmail(kind, to, m.subject, m.text, m.html, `prize_info:${c.userId}:${c.spot}:${JSON.stringify(k)}`);
  }
}

/** SERVER RULE (0015): "Yak of the week" footer line in the weekly report and prize alerts. */
function yakLineText() {
  return `🐂 Yak of the week: ${yakPunOfTheWeek()}`;
}
function yakLineHtml() {
  return `<p style="margin:12px 0 0;color:#5b6475;font-size:13px;font-style:italic">${esc(yakLineText())}</p>`;
}

/** 0032: the same layout as public.email_layout (greeting / sign-off / footer markers filled per recipient). */
function emailHtml(title: string, body: string) {
  return emailLayout(title, body);
}

/** Current day-of-week (0=Sun), hour, and ISO week key in America/New_York. */
function easternNow(at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  // ISO week of the Eastern calendar date
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const isoDay = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - isoDay + 3);
  const isoYear = date.getUTCFullYear();
  const firstThu = new Date(Date.UTC(isoYear, 0, 4));
  const week = 1 + Math.round(((date.getTime() - firstThu.getTime()) / 86_400_000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return { day, hour: Number(parts.hour), weekKey: `${isoYear}-${String(week).padStart(2, '0')}` };
}

function buildWeeklyReport(): Omit<WeeklyReport, 'recipients'> {
  const d = load();
  const s = d.reportSettings;
  const ranked = rankedParticipants();
  const prize = prizeStatusSync();
  const claimed = new Set(prize.claims.map((c) => c.userId));
  const close = ranked.filter((r) => !claimed.has(r.userId) && r.points >= PRIZE.goal - s.nearGoalPoints);
  const participants = new Set(ranked.map((r) => r.userId));
  const wk = weekStart(now());
  const thisWeek = d.ledger.filter((l) => participants.has(l.userId) && new Date(l.createdAt).getTime() >= wk);
  const active = new Set(thisWeek.map((l) => l.userId)).size;
  const pts = thisWeek.reduce((sum, l) => sum + Math.max(0, l.amount), 0);
  const signups = d.users.filter((u) => participants.has(u.id) && new Date(u.createdAt).getTime() >= wk).length;
  const pending = d.submissions.filter((x) => x.status === 'pending').length;
  const daysLeft = Math.max(0, Math.ceil((new Date(CYCLE.end).getTime() - Date.now()) / 86_400_000));
  const cup = CAMPUSES.map((c) => {
    const rows = ranked.filter((r) => r.campus === c.id);
    const total = rows.reduce((sum, r) => sum + r.points, 0);
    return { name: c.name, members: rows.length, perCapita: rows.length ? Math.round((total / rows.length) * 10) / 10 : 0 };
  }).sort((a, b) => b.perCapita - a.perCapita);
  const cname = (id: CampusId) => CAMPUSES.find((c) => c.id === id)?.name ?? id;
  const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const subject = `YACquest weekly report — ${dateLabel}`;
  const weekAgo = Date.now() - 7 * 86_400_000;
  const userName = (id: string) => d.users.find((u) => u.id === id)?.displayName ?? 'Unknown';
  const fbLabel: Record<string, string> = { idea: 'Idea', bug: 'Bug / problem', event: 'Event idea', other: 'Other', prize: 'Prize idea' };
  const recentFeedback = [
    ...d.feedback.map((f) => ({ cat: f.category as string, msg: f.message, who: f.anonymous ? 'Anonymous' : userName(f.userId), at: f.createdAt })),
    ...d.suggestions.map((x) => ({ cat: 'prize', msg: x.idea, who: userName(x.userId), at: x.createdAt })),
  ].filter((f) => new Date(f.at).getTime() >= weekAgo).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
  // Adventurer of the Month (0012): same pick as the Home shout-out.
  const star = shoutoutSync();
  // 0022: one line — events starting in the next 7 days with RSVP counts.
  const soon = d.events
    .filter((e) => { const st = new Date(e.startsAt).getTime(); return st >= Date.now() && st < Date.now() + 7 * 86_400_000; })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
    .map((e) => ({ title: e.title, when: emailEventWhen(e.startsAt), going: d.rsvps.filter((r) => r.eventId === e.id).length })); // 0039: "Thu, Nov 19 at 7:00 PM ET"
  const soonText = soon.length ? soon.map((x) => `${x.title} (${x.when}) · ${x.going} going`).join('; ') : 'No events scheduled.';
  const soonHtml = soon.length ? soon.map((x) => `<b>${esc(x.title)}</b> (${esc(x.when)}) · ${x.going} going`).join('; ') : 'No events scheduled.';
  // 0030: one line — in-app event survey answers this week + their average rating.
  const surv = (d.surveys ?? []).filter((x) => new Date(x.createdAt).getTime() >= wk);
  const survAvg = surv.length ? (Math.round((surv.reduce((n, x) => n + x.rating, 0) / surv.length) * 10) / 10).toFixed(1) : '';
  const survText = surv.length ? `${surv.length} new response${surv.length === 1 ? '' : 's'} · average ${survAvg}★` : 'No new responses.';
  const survHtml = surv.length ? `${surv.length} new response${surv.length === 1 ? '' : 's'} · average <b>${survAvg}★</b>` : 'No new responses.';
  const starLine = !star
    ? 'No points earned this month yet.'
    : star.final
      ? `${star.displayName} (${cname(star.campus)}) — ${star.pointsThisMonth} points in ${monthName(star.month)}. Give them a shout-out!`
      : `Leading ${monthName(star.month)} so far: ${star.displayName} (${cname(star.campus)}) — ${star.pointsThisMonth} points. Give them a shout-out!`;

  const text = [
    `Prize race: ${prize.remaining} of ${prize.total} spots left (goal ${PRIZE.goal} pts, ${PRIZE.name}).`,
    '',
    '⭐ ADVENTURER OF THE MONTH',
    `- ${starLine}`,
    '',
    `CLOSE TO THE PRIZE (within ${s.nearGoalPoints} pts)`,
    ...(close.length ? close.map((r) => `- ${r.displayName} (${cname(r.campus)}): ${r.points} pts, ${PRIZE.goal - r.points} to go`) : ['- Nobody yet.']),
    '',
    'TOP 5',
    ...ranked.slice(0, 5).map((r) => `${r.rank}. ${r.displayName} (${cname(r.campus)}) — ${r.points}`),
    '',
    'CAMPUS CUP (points per member)',
    ...cup.map((c, i) => `${i + 1}. ${c.name}: ${c.perCapita} (${c.members} members)`),
    '',
    'FEEDBACK (last 7 days)',
    ...(recentFeedback.length ? recentFeedback.map((f) => `- [${fbLabel[f.cat]}] ${f.who}: ${f.msg}`) : ['- No new feedback this week.']),
    '',
    `📅 NEXT 7 DAYS (RSVPs): ${soonText}`, // 0022
    '',
    `📝 EVENT SURVEYS THIS WEEK: ${survText} (results in Admin → Events → Survey)`, // 0030
    '',
    `🩺 ${emailHealthReportLine(emailHealthSync())}`, // 0039
    '',
    'THIS WEEK',
    `- ${active} active participants, ${pts} points awarded, ${signups} new sign-ups`,
    `- ${pending} submissions waiting for review`,
    `- ${daysLeft} days left in the cycle`,
    '',
    yakLineText(), // 0015
  ].join('\n');

  const h2 = (t: string) => `<h2 style="font-size:16px;color:#0b2a5b;margin:18px 0 6px;border-bottom:2px solid #f2b33d">${esc(t)}</h2>`;
  const li = (t: string) => `<li style="margin:2px 0">${t}</li>`;
  const html = emailHtml(
    subject,
    `<p style="font-size:17px;margin:0"><b style="color:#0b2a5b">${prize.remaining} of ${prize.total}</b> prize spots left <span style="color:#4a5672">(goal ${PRIZE.goal} pts · ${esc(PRIZE.name)})</span></p>` +
      h2('⭐ Adventurer of the month') +
      `<p style="margin:0">${esc(starLine)}</p>` +
      h2(`Close to the prize (within ${s.nearGoalPoints} pts)`) +
      (close.length
        ? `<ul style="padding-left:18px;margin:0">${close.map((r) => li(`<b>${esc(r.displayName)}</b> (${esc(cname(r.campus))}) — ${r.points} pts, <b>${PRIZE.goal - r.points} to go</b>`)).join('')}</ul>`
        : '<p style="margin:0;color:#4a5672">Nobody yet.</p>') +
      h2('Top 5') +
      `<ol style="padding-left:22px;margin:0">${ranked.slice(0, 5).map((r) => li(`${esc(r.displayName)} (${esc(cname(r.campus))}) — ${r.points}`)).join('')}</ol>` +
      h2('Campus Cup (points per member)') +
      `<ol style="padding-left:22px;margin:0">${cup.map((c) => li(`${esc(c.name)}: <b>${c.perCapita}</b> <span style="color:#4a5672">(${c.members} members)</span>`)).join('')}</ol>` +
      h2('💬 Feedback (last 7 days)') +
      (recentFeedback.length
        ? recentFeedback.map((f) => `<div style="border-left:4px solid #f2b33d;padding:6px 10px;margin:0 0 8px;background:#fffaf0"><div style="font-size:12px;color:#4a5672"><b>${esc(fbLabel[f.cat])}</b> · ${esc(f.who)}</div><div style="white-space:pre-wrap">${esc(f.msg)}</div></div>`).join('')
        : '<p style="margin:0;color:#4a5672">No new feedback this week.</p>') +
      `<p style="margin:16px 0 0;font-size:14px">📅 <b>Next 7 days (RSVPs):</b> ${soonHtml}</p>` + // 0022
      `<p style="margin:12px 0 0;font-size:14px">📝 <b>Event surveys this week:</b> ${survHtml} <span style="color:#4a5672">(results in Admin → Events → Survey)</span></p>` + // 0030
      `<p style="margin:12px 0 0;font-size:14px">🩺 <b>Email health:</b> ${esc(emailHealthReportLine(emailHealthSync()).replace(/^Email health: /, ''))}</p>` + // 0039
      h2('This week') +
      `<ul style="padding-left:18px;margin:0">${li(`${active} active participants · ${pts} points awarded · ${signups} new sign-ups`)}${li(`${pending} submissions waiting for review`)}${li(`${daysLeft} days left in the cycle`)}</ul>` +
      yakLineHtml(),
  );
  return { subject, text, html };
}

/** 0037: the prize claim a demo prize alert is about (dedupe key `prize_…:<userId>:<spot>:…`). */
function prizeAlertClaim(dedupeKey: string): { userId: string; spot: number } | null {
  const [kind, userId, spot] = dedupeKey.split(':');
  return kind === 'prize_info' || kind === 'prize_qualified' ? { userId, spot: Number(spot) } : null;
}

/**
 * SERVER RULE (email_clear_sensitive_bodies, 0037): empties prize alerts / weekly reports / confirmation emails
 * 30 days after they were queued, and prize alerts as soon as the claim is fulfilled (`claim` = only that one).
 * Never touches emails still waiting to go out.
 */
function clearSensitiveBodies(nowMs: number, claim?: { userId: string; spot: number }) {
  const d = load();
  const cut = nowMs - RETENTION.sensitiveBodyDays * 86_400_000;
  const fulfilled = (key: string) => {
    const c = prizeAlertClaim(key);
    if (!c) return false;
    if (claim) return c.userId === claim.userId && c.spot === claim.spot;
    return d.claims.some((x) => x.userId === c.userId && x.spot === c.spot && x.status === 'fulfilled');
  };
  const stamp = new Date(nowMs).toISOString();
  for (const o of d.outbox) {
    if (!SENSITIVE_BODY_KINDS.includes(o.kind) || o.bodyPurgedAt || o.status === 'pending' || o.status === 'sending') continue;
    if (claim ? fulfilled(o.dedupeKey) : new Date(o.createdAt).getTime() < cut || fulfilled(o.dedupeKey))
      Object.assign(o, { text: '', html: '', bodyPurgedAt: stamp });
  }
  for (const m of d.messages ?? []) {
    if (!SENSITIVE_BODY_KINDS.includes(m.kind) || m.bodyPurgedAt || m.status === 'pending' || m.status === 'sending' || (m.status === 'failed' && m.attempts < 5)) continue;
    const key = d.outbox.find((o) => o.id === m.outboxId)?.dedupeKey ?? '';
    if (claim ? fulfilled(key) : new Date(m.createdAt).getTime() < cut || fulfilled(key))
      Object.assign(m, { text: '', html: '', bodyPurgedAt: stamp });
  }
}

/**
 * SERVER RULE (purge_email_data, 0037; runs inside enqueue_weekly_report_if_due, at most once a day):
 * email events / messages / outbox older than 12 months are deleted, sensitive contents emptied after 30 days,
 * used or expired confirmation tokens deleted after 30 days.
 */
function purgeEmailData(nowMs = Date.now()): boolean {
  const d = load();
  if (d.emailPurgeAt && nowMs - new Date(d.emailPurgeAt).getTime() < RETENTION.purgeEveryHours * 3_600_000) return false;
  const logCut = new Date(nowMs);
  logCut.setMonth(logCut.getMonth() - RETENTION.logMonths);
  const old = (iso: string) => new Date(iso).getTime() < logCut.getTime();
  clearSensitiveBodies(nowMs);
  d.emailEvents = (d.emailEvents ?? []).filter((e) => !old(e.createdAt));
  const goneOutbox = new Set(d.outbox.filter((o) => old(o.createdAt)).map((o) => o.id));
  d.outbox = d.outbox.filter((o) => !goneOutbox.has(o.id));
  d.messages = (d.messages ?? []).filter((m) => !old(m.createdAt) && !(m.outboxId && goneOutbox.has(m.outboxId)));
  const ids = new Set(d.messages.map((m) => m.id));
  d.emailEvents = d.emailEvents.filter((e) => !e.messageId || ids.has(e.messageId));
  const tokCut = nowMs - RETENTION.verifyTokenDays * 86_400_000;
  d.verifyTokens = (d.verifyTokens ?? []).filter(
    (t) => !(new Date(t.createdAt).getTime() < tokCut && (t.usedAt || new Date(t.expiresAt).getTime() < nowMs)),
  );
  d.emailPurgeAt = new Date(nowMs).toISOString();
  return true;
}

/** SERVER RULE (enqueue_weekly_report_if_due, run by the Edge Function): once per ISO week after the set day/hour. */
function maybeEnqueueWeekly(): boolean {
  if (purgeEmailData()) save(); // 0037: the same per-run call purges old email data once a day
  // 0041: and takes off seasonal items whose window has closed (once a day; a failure never blocks the emails)
  try {
    if (clearClosedSeasonalLooks() !== null) save();
  } catch {
    /* never blocks the report */
  }
  const s = load().reportSettings;
  if (!s.weeklyEnabled) return false;
  const t = easternNow();
  const monIdx = (day: number) => (day + 6) % 7;
  const due = monIdx(t.day) > monIdx(s.weeklyDay) || (t.day === s.weeklyDay && t.hour >= s.weeklyHour);
  if (!due) return false;
  const r = buildWeeklyReport();
  const queued = enqueueEmail('weekly_report', reportRecipients(), r.subject, r.text, r.html, `weekly:${t.weekKey}`);
  if (queued) save();
  return queued;
}

export async function getReportSettings(): Promise<ReportSettings> {
  await delay();
  requireRole('chair');
  return { ...load().reportSettings, recipients: [...load().reportSettings.recipients] };
}

export async function updateReportSettings(patch: Partial<ReportSettings>): Promise<ReportSettings> {
  await delay();
  const chair = requireRole('chair');
  const d = load();
  const next: ReportSettings = { ...d.reportSettings };
  const isInt = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  if (patch.weeklyDay !== undefined && !isInt(patch.weeklyDay, 0, 6)) fail('weeklyDay', 'Pick a day of the week.');
  if (patch.weeklyHour !== undefined && !isInt(patch.weeklyHour, 0, 23)) fail('weeklyHour', 'Pick an hour between 12 am and 11 pm.');
  if (patch.nearGoalPoints !== undefined && !isInt(patch.nearGoalPoints, 0, 1000)) fail('nearGoalPoints', '“Close to the prize” must be 0–1000 points.');
  if (patch.recipients !== undefined) {
    const list = [...new Set(patch.recipients.map((e) => e.trim().toLowerCase()).filter(Boolean))];
    const bad = list.find((e) => !isEmail(e));
    if (bad) fail('recipients', `“${bad}” isn’t a valid email.`);
    if (list.length > 20) fail('recipients', 'Up to 20 extra recipients.');
    patch = { ...patch, recipients: list };
  }
  const keys: (keyof ReportSettings)[] = ['weeklyEnabled', 'weeklyDay', 'weeklyHour', 'nearGoalPoints', 'recipients', 'includeChairs', 'includeAdmins', 'prizeAlertsEnabled'];
  const changed: Record<string, unknown> = {};
  for (const k of keys) {
    if (patch[k] === undefined) continue;
    if (JSON.stringify(patch[k]) !== JSON.stringify(next[k])) changed[k] = patch[k];
    (next as unknown as Record<string, unknown>)[k] = patch[k];
  }
  next.updatedAt = now();
  d.reportSettings = next;
  if (Object.keys(changed).length) logAction('report_settings_changed', undefined, changed, chair);
  save();
  return { ...next, recipients: [...next.recipients] };
}

export async function sendWeeklyReportNow(): Promise<void> {
  await delay();
  requireRole('chair');
  const to = reportRecipients();
  if (!to.length) fail('no_recipients', 'Nobody would get it — turn on YACquest Chairs/admins or add a recipient first.');
  const r = buildWeeklyReport();
  enqueueEmail('weekly_report', to, r.subject, r.text, r.html, `weekly-manual:${Date.now()}:${Math.random()}`);
  save();
}

export async function sendTestEmail(): Promise<void> {
  await delay();
  const chair = requireRole('chair');
  const subject = 'YACquest test email';
  const text = `Hi ${firstName(chair.displayName) ?? 'there'}, this is a test from YACquest. If you're reading this, the weekly report and prize alerts can reach you.`;
  enqueueEmail('test', [chair.email.toLowerCase()], subject, text, emailHtml(subject, `<p>${esc(text)}</p>`), `test:${nextId('t')}`);
  save();
}

export async function emailLog(limit = 50): Promise<EmailLogRow[]> {
  await delay();
  requireRole('chair');
  maybeEnqueueWeekly(); // stands in for the 10-minute cron in the demo
  // 0032: one row per recipient
  return (load().messages ?? [])
    .slice()
    .reverse()
    .slice(0, limit)
    .map((m) => ({ id: m.id, kind: m.kind, toEmails: [m.email], subject: m.subject, status: m.status, attempts: m.attempts, lastError: m.error, createdAt: m.createdAt, sentAt: m.sentAt }));
}

export async function retryEmail(id: string): Promise<void> {
  await delay();
  requireRole('chair');
  const d = load();
  const m = (d.messages ?? []).find((x) => x.id === id);
  if (m?.bodyPurgedAt || d.outbox.find((x) => x.id === id)?.bodyPurgedAt)
    fail('purged', 'This email’s contents were removed for privacy (after 30 days, or once the prize was delivered), so it can’t be sent again.');
  if (m) {
    if (m.status !== 'failed') fail('not_failed', 'Only failed emails can be retried.');
    Object.assign(m, { status: 'pending', attempts: 0, error: undefined });
    rollupOutbox(m.outboxId);
  } else {
    const r = d.outbox.find((x) => x.id === id);
    if (!r) return fail('not_found', 'Email not found.');
    r.status = 'pending';
    r.attempts = 0;
    r.lastError = undefined;
  }
  scheduleDelivery();
  save();
}

// ───────────────────────────── 0032: email stats, tracking, unsubscribe, bounces ─────────────────────────────

function emailEventsOf(messageId: string, type: 'open' | 'click' | 'bounce' | 'unsubscribe') {
  return (load().emailEvents ?? []).filter((e) => e.messageId === messageId && e.type === type);
}
const isWaiting = (m: MessageRow) => m.status === 'pending' || m.status === 'sending' || (m.status === 'failed' && m.attempts < 5);

/** SERVER RULE (email_stats, 0032): staff only; opens are unique per email and approximate. */
export async function emailStats(days = 30): Promise<EmailStats> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const t = Date.now();
  const n = Math.max(1, Math.min(365, Math.round(days)));
  const since = t - n * 86_400_000;
  const all = d.messages ?? [];
  const inWin = all.filter((m) => {
    const at = new Date(m.sentAt ?? m.createdAt).getTime();
    return at >= since && at <= t;
  });
  const sentish = (m: MessageRow) => m.status === 'sent' || m.status === 'bounced';
  const opened = (m: MessageRow) => m.status === 'sent' && emailEventsOf(m.id, 'open').length > 0;
  const clicked = (m: MessageRow) => m.status === 'sent' && emailEventsOf(m.id, 'click').length > 0;
  const sent = inWin.filter(sentish).length;
  const delivered = inWin.filter((m) => m.status === 'sent').length;
  const nOpened = inWin.filter(opened).length;
  const nClicked = inWin.filter(clicked).length;
  const unsubs = new Set((d.emailEvents ?? []).filter((e) => e.type === 'unsubscribe' && new Date(e.createdAt).getTime() >= since).map((e) => e.userId ?? e.createdAt));
  const nyDay = (iso: string | number) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const daily = Array.from({ length: n }, (_, i) => nyDay(t - (n - 1 - i) * 86_400_000)).map((day) => {
    const ms = all.filter((m) => m.sentAt && nyDay(m.sentAt) === day);
    return { day, sent: ms.filter(sentish).length, opened: ms.filter(opened).length, clicked: ms.filter(clicked).length };
  });
  const byCampaign = new Map<string, MessageRow[]>();
  for (const m of all.filter((x) => new Date(x.createdAt).getTime() >= since)) byCampaign.set(m.campaignId, [...(byCampaign.get(m.campaignId) ?? []), m]);
  const campaigns: EmailCampaignStat[] = [...byCampaign.entries()].map(([id, ms]) => ({
    id,
    label: ms[0].campaignLabel,
    kind: ms[0].kind,
    firstAt: ms.map((m) => m.createdAt).sort()[0],
    recipients: ms.length,
    sent: ms.filter(sentish).length,
    opened: ms.filter(opened).length,
    clicked: ms.filter(clicked).length,
    bounced: ms.filter((m) => m.status === 'bounced').length,
    unsubscribed: ms.filter((m) => emailEventsOf(m.id, 'unsubscribe').length > 0).length,
    skipped: ms.filter((m) => m.status.startsWith('skipped')).length,
    cancelled: ms.filter((m) => m.status === 'skipped_cancelled').length,
    waiting: ms.filter(isWaiting).length,
    failed: ms.filter((m) => m.status === 'failed' && m.attempts >= 5).length,
  })).sort((a, b) => b.firstAt.localeCompare(a.firstAt)).slice(0, 100);
  return {
    days: n,
    totals: {
      sent, delivered, opened: nOpened, clicked: nClicked,
      openRate: delivered ? Math.round((100 * nOpened) / delivered) : 0,
      ctr: delivered ? Math.round((100 * nClicked) / delivered) : 0,
      bounced: inWin.filter((m) => m.status === 'bounced').length,
      unsubscribed: unsubs.size,
      skipped: inWin.filter((m) => m.status.startsWith('skipped')).length,
      expired: inWin.filter((m) => m.status === 'skipped_expired').length,
      cancelled: inWin.filter((m) => m.status === 'skipped_cancelled').length,
      failed: inWin.filter((m) => m.status === 'failed' && m.attempts >= 5).length,
    },
    daily,
    campaigns,
  };
}

/** SERVER RULE (email_campaign_recipients, 0032): staff only. */
export async function emailCampaignRecipients(campaignId: string): Promise<EmailRecipientRow[]> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  return (d.messages ?? [])
    .filter((m) => m.campaignId === campaignId)
    .map((m) => {
      const u = m.userId ? d.users.find((x) => x.id === m.userId) : undefined;
      const opens = emailEventsOf(m.id, 'open');
      return {
        messageId: m.id, userId: m.userId, name: u?.displayName ?? '', campus: u?.campus, email: m.email, status: m.status,
        sentAt: m.sentAt, opened: opens.length > 0, openedAt: opens.map((e) => e.createdAt).sort()[0],
        clickedUrls: [...new Set(emailEventsOf(m.id, 'click').map((e) => e.url ?? ''))].filter(Boolean),
        bounced: m.status === 'bounced', unsubscribed: emailEventsOf(m.id, 'unsubscribe').length > 0, error: m.error,
      };
    })
    .sort((a, b) => (a.name || a.email).toLowerCase().localeCompare((b.name || b.email).toLowerCase()));
}

/** SERVER RULE (email_history_for, 0032): staff only, newest first, 50. */
export async function emailHistoryFor(userId: string): Promise<EmailHistoryRow[]> {
  await delay();
  requireRole('admin', 'chair');
  return (load().messages ?? [])
    .filter((m) => m.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map((m) => ({
      id: m.id, kind: m.kind, label: m.campaignLabel, subject: m.subject, status: m.status, createdAt: m.createdAt, sentAt: m.sentAt,
      opened: emailEventsOf(m.id, 'open').length > 0, clicked: emailEventsOf(m.id, 'click').length > 0, error: m.error,
    }));
}

/** SERVER RULE (email_queue_status, 0032): staff only. The demo "sender" runs whenever something is queued. */
export async function emailQueueStatus(): Promise<EmailQueueStatus> {
  await delay(60);
  requireRole('admin', 'chair');
  const d = load();
  const t = Date.now();
  const ms = d.messages ?? [];
  const last = d.emailRunAt;
  return {
    budget: BUDGET.daily,
    reserve: BUDGET.reserve,
    sent24h: ms.filter((m) => (m.status === 'sent' || m.status === 'bounced') && m.sentAt && t - new Date(m.sentAt).getTime() < 86_400_000).length,
    waiting: ms.filter(isWaiting).length,
    waitingHigh: ms.filter((m) => m.priority <= 2 && isWaiting(m)).length,
    skippedToday: ms.filter((m) => m.status === 'skipped_expired' && t - new Date(m.createdAt).getTime() < 86_400_000).length,
    lastRunAt: last,
    nextRunAt: last ? new Date(new Date(last).getTime() + 10 * 60_000).toISOString() : undefined,
    bounceCheck: last ? 'ok' : 'never',
    lastBounceCheckAt: last,
  };
}

/** Demo only: localStorage['yacquest-demo-email-health'] = 'red' | 'amber' shows a pretend problem (for screenshots / training). */
const HEALTH_DEMO_KEY = 'yacquest-demo-email-health';
let demoHealthMemory: 'red' | 'amber' | null = null;
function setDemoEmailHealth(mode: 'red' | 'amber' | null) {
  demoHealthMemory = mode;
  try {
    if (mode) localStorage.setItem(HEALTH_DEMO_KEY, mode);
    else localStorage.removeItem(HEALTH_DEMO_KEY);
  } catch {
    /* ignore */
  }
}
function healthDemoMode(): 'red' | 'amber' | null {
  try {
    const v = typeof localStorage === 'undefined' ? demoHealthMemory : localStorage.getItem(HEALTH_DEMO_KEY);
    return v === 'red' || v === 'amber' ? v : null;
  } catch {
    return demoHealthMemory;
  }
}

/**
 * SERVER RULE (email_health_data, 0039), for the demo: the same checks where the demo has the data. The demo "sender"
 * runs whenever something is queued, so it counts as running every 10 minutes.
 */
function emailHealthSync(at = Date.now()): EmailHealth {
  const d = load();
  const ms = d.messages ?? [];
  const reasons: EmailHealthReason[] = [];
  const tick = Math.floor(at / 600_000) * 600_000;
  const lastRun = Math.max(tick, d.emailRunAt ? new Date(d.emailRunAt).getTime() : 0);
  const sent24h = ms.filter((m) => (m.status === 'sent' || m.status === 'bounced') && m.sentAt && at - new Date(m.sentAt).getTime() < 86_400_000).length;
  const budget = BUDGET.daily;
  const left = budget - sent24h;
  const demo = healthDemoMode();
  if (demo === 'red')
    reasons.push({ code: 'gmail_login', level: 'red', title: 'Gmail rejected the login — check the app password',
      todo: 'Make a new app password for the YAC Gmail (Google Account → Security → App passwords) and paste it into the SMTP_PASS secret (Supabase → Edge Functions → Secrets). Then Retry the failed emails in Admin → System.',
      detail: 'Invalid login: 535-5.7.8 Username and Password not accepted. (demo)' });
  if (demo === 'amber')
    reasons.push({ code: 'bounce_check', level: 'amber', title: 'Bounce/unsubscribe check can’t reach Gmail',
      todo: 'Turn on IMAP in the YAC Gmail (Settings → See all settings → Forwarding and POP/IMAP → Enable IMAP). Sending still works; bad addresses and emailed unsubscribes just aren’t picked up.' });
  const ready = (m: MessageRow) =>
    (m.status === 'pending' || (m.status === 'failed' && m.attempts < 5)) &&
    (!m.notBefore || new Date(m.notBefore).getTime() <= at) && (!m.sendBefore || new Date(m.sendBefore).getTime() > at) &&
    (m.priority <= 2 ? left > 0 : left > BUDGET.reserve);
  const stuck = ms.filter((m) => ready(m) && at - new Date(m.notBefore ?? m.createdAt).getTime() > 2 * 3_600_000).length;
  if (stuck && !reasons.some((x) => x.level === 'red'))
    reasons.push({ code: 'stuck', level: 'amber', title: `${stuck} email${stuck === 1 ? ' has' : 's have'} been waiting more than 2 hours`,
      todo: 'The budget has room, so they should have gone. Check Admin → System → Email log for errors and Supabase → Edge Functions → send-emails → Logs.' });
  const week = ms.filter((m) => m.status === 'sent' && m.sentAt && at - new Date(m.sentAt).getTime() < 7 * 86_400_000 && isParticipantKind(m.kind));
  const tracked = new Set((d.emailEvents ?? []).filter((e) => e.type === 'open' || e.type === 'click').map((e) => e.messageId));
  if (demo === 'amber' || (week.length > 20 && !week.some((m) => tracked.has(m.id))))
    reasons.push({ code: 'tracking', level: 'amber', title: 'Open/click tracking may be down — check the email-track function',
      todo: `Supabase → Edge Functions → email-track must be deployed with “Verify JWT” turned OFF. ${Math.max(week.length, 21)} member emails went out this week with no opens or clicks recorded.` });
  if (sent24h > 0.9 * budget)
    reasons.push({ code: 'budget', level: 'amber', title: `Today’s email budget is ${Math.min(100, Math.round((100 * sent24h) / budget))}% used (${sent24h} of ${budget})`,
      todo: 'Prize alerts and reminders still go first; announcements and Wrapped wait until older emails leave the 24-hour window. Save big sends for tomorrow.' });
  const runAt = demo === 'red' ? undefined : new Date(lastRun).toISOString();
  return {
    status: reasons.some((x) => x.level === 'red') ? 'red' : reasons.length ? 'amber' : 'green',
    reasons,
    lastRunAt: demo === 'red' ? new Date(tick - 20 * 60_000).toISOString() : runAt,
    minutesSinceRun: Math.floor((at - (demo === 'red' ? tick - 20 * 60_000 : lastRun)) / 60_000),
    sent24h,
    budget,
    checkedAt: new Date(at).toISOString(),
  };
}

/** The weekly report's one line (SQL email_health_line()). */
function emailHealthReportLine(h: EmailHealth): string {
  if (h.status === 'green') return 'Email health: all good';
  return `Email health: ${h.status === 'red' ? 'problem' : 'warning'} — ${h.reasons.map((x) => x.title).join('; ')} (see the Admin dashboard)`;
}

/** SERVER RULE (email_health, 0039): admins + chairs. */
export async function emailHealth(): Promise<EmailHealth> {
  await delay(60);
  requireRole('admin', 'chair');
  return emailHealthSync();
}

/** Players → "Bouncing email" chip (staff). */
export async function emailBouncingUsers(): Promise<string[]> {
  await delay(60);
  requireRole('admin', 'chair');
  return Object.keys(load().emailBounced ?? {});
}

export async function adminClearEmailBounce(userId: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const u = d.users.find((x) => x.id === userId);
  if (!u) return fail('not_found', 'Player not found.');
  if (d.emailBounced) delete d.emailBounced[userId];
  logAction('email_bounce_cleared', u, {}, admin);
  save();
}

/** Me: "Emails to you are bouncing" banner. */
export async function myEmailStatus(): Promise<MyEmailStatus | null> {
  await delay(40);
  const u = me();
  const at = load().emailBounced?.[u.id];
  return { optIn: u.emailOptIn, bounced: !!at, bouncedAt: at, prefs: emailPrefsOf(u) };
}

export async function clearMyEmailBounce(): Promise<void> {
  await delay();
  const u = me();
  const d = load();
  if (d.emailBounced) delete d.emailBounced[u.id];
  save();
}

/**
 * SERVER RULE (unsubscribe_by_token, 0032 + 0039): no login; only ever turns that person's emails off. With `kind`
 * (the link's ?k=) only that type; without it (older emails) everything.
 */
export async function unsubscribeByToken(token: string, kind?: string | null): Promise<UnsubscribeResult> {
  await delay();
  const d = load();
  const bad = () => fail('invalid_token', 'This unsubscribe link isn’t valid. You can turn emails off in YACquest under Me → Settings.');
  if (!/^[0-9a-f]{32}$/.test(token ?? '')) return bad();
  const userId = Object.entries(d.unsubTokens ?? {}).find(([, t]) => t === token)?.[0];
  const u = userId ? d.users.find((x) => x.id === userId) : undefined;
  if (!u) return bad();
  const type = emailTypeOf(parseUnsubKind(kind));
  const p = emailPrefsOf(u);
  const key = type === 'announcement' ? 'announcements' : type;
  const was = key ? p[key] : u.emailOptIn;
  setEmailPrefsOf(u, key ? { ...p, [key]: false } : { announcements: false, events: false, wrapped: false });
  if (was) {
    const last = (d.messages ?? []).filter((m) => m.userId === u.id && m.sentAt).sort((a, b) => (b.sentAt ?? '').localeCompare(a.sentAt ?? ''))[0];
    (d.emailEvents ??= []).push({ messageId: last?.id, userId: u.id, type: 'unsubscribe', detail: `one-click${type ? `:${type}` : ''}`, createdAt: now() });
  }
  save();
  return { alreadyOff: !was, type: type ?? 'all', othersOn: u.emailOptIn };
}

export async function adminActionLog(opts: { before?: number; limit?: number } = {}): Promise<AdminAction[]> {
  await delay();
  requireRole('chair');
  const limit = opts.limit ?? 50;
  return load()
    .actions.filter((a) => opts.before == null || a.id < opts.before)
    .slice()
    .reverse()
    .slice(0, limit)
    .map((a) => ({ ...a, details: { ...a.details } }));
}

// ───────────────────────────── announcements (admins) ─────────────────────────────

/** 0038: app_config.announce_all_email_weekly_cap / announce_email_hold_minutes. */
function announceSettings(): { weeklyCap: number; holdMinutes: number } {
  const d = load();
  return d.announceSettings ?? { weeklyCap: ANNOUNCE_DEFAULTS.weeklyCap, holdMinutes: ANNOUNCE_DEFAULTS.holdMinutes };
}

/** SERVER RULE (announce_cap_json, 0038). */
function announceCap(at: Date = new Date()): AnnouncementEmailCap {
  const { weeklyCap, holdMinutes } = announceSettings();
  const used = load().announcements.filter((a) => countsTowardCap(a, at)).length;
  return { cap: weeklyCap, used, left: Math.max(0, weeklyCap - used), resetsAt: weekEndNewYork(at).toISOString(), holdMinutes };
}

/** SERVER RULE (0038): who would really be emailed — emails on, confirmed, not bouncing (same as send + expand). */
function emailReasonFor(u: User): AudienceEmailReason | undefined {
  if (!emailPrefsOf(u).announcements) return 'emails_off'; // 0039: the "Announcements" choice
  if (!isVerified(u)) return 'not_confirmed';
  if (load().emailBounced?.[u.id]) return 'bouncing';
  return undefined;
}

function audienceOf(audience: AnnouncementAudience, campus?: CampusId, userId?: string): User[] {
  return load().users.filter((u) => (audience === 'all' ? true : audience === 'campus' ? u.campus === campus : u.id === userId));
}

/** SERVER RULE (announcement_audience_count, 0038): admins + chairs. */
export async function announcementAudienceCount(audience: AnnouncementAudience, campus?: CampusId, userId?: string): Promise<AudienceCount> {
  await delay();
  requireRole('admin', 'chair');
  if (!['all', 'campus', 'user'].includes(audience)) fail('audience', 'Choose who gets this message.');
  if (audience === 'campus' && !CAMPUSES.some((c) => c.id === campus)) fail('campus', 'Pick a campus.');
  const people = audienceOf(audience, campus, userId);
  if (audience === 'user') {
    if (!people.length) return { inApp: 0, email: 0 };
    const why = emailReasonFor(people[0]);
    return { inApp: 1, email: why ? 0 : 1, ...(why ? { emailReason: why } : {}), emailTypes: emailPrefsOf(people[0]) };
  }
  return { inApp: people.length, email: new Set(people.filter((u) => !emailReasonFor(u)).map((u) => u.email.toLowerCase())).size };
}

/** SERVER RULE (announcement_email_cap, 0038): admins + chairs. */
export async function announcementEmailCap(): Promise<AnnouncementEmailCap> {
  await delay();
  requireRole('admin', 'chair');
  return announceCap();
}

/** SERVER RULE (set_announcement_email_settings, 0038): YACquest Chairs only; cap 0–20, window 0–60 minutes; logged. */
export async function setAnnouncementEmailSettings(s: { weeklyCap: number; holdMinutes: number }): Promise<AnnouncementEmailCap> {
  await delay();
  const chair = requireRole('chair');
  if (!Number.isInteger(s.weeklyCap) || s.weeklyCap < 0 || s.weeklyCap > ANNOUNCE_LIMITS.weeklyCapMax) fail('weekly_cap', 'All-member emails per week: 0–20.');
  if (!Number.isInteger(s.holdMinutes) || s.holdMinutes < 0 || s.holdMinutes > ANNOUNCE_LIMITS.holdMinutesMax) fail('hold_minutes', 'Cancel window: 0–60 minutes.');
  const d = load();
  const old = announceSettings();
  d.announceSettings = { weeklyCap: s.weeklyCap, holdMinutes: s.holdMinutes };
  if (old.weeklyCap !== s.weeklyCap || old.holdMinutes !== s.holdMinutes)
    logAction('announcement_settings_changed', undefined, { weeklyCap: s.weeklyCap, holdMinutes: s.holdMinutes, fromWeeklyCap: old.weeklyCap, fromHoldMinutes: old.holdMinutes }, chair);
  save();
  return announceCap();
}

/**
 * SERVER RULE (send_announcement, 0012 + 0038): admins and chairs send and may email any audience; 20 per sender per day.
 * 0038: at most `weeklyCap` all-member EMAILS per New York week (all senders; cancelled ones don't count; in-app is never
 * capped); emails wait `holdMinutes` (the cancel window); "emailed" = emails actually queued.
 */
export async function sendAnnouncement(input: AnnouncementInput): Promise<AnnouncementSendResult> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const problem = announcementError(input);
  if (problem) fail(problem.code, problem.message);
  const d = load();
  const today = d.announcements.filter((a) => a.senderName === admin.displayName && Date.now() - new Date(a.createdAt).getTime() < 86_400_000).length;
  if (today >= 20) fail('limit', 'You’ve sent 20 messages today. Try again tomorrow.');
  const { holdMinutes } = announceSettings();
  if (input.sendEmail && input.audience === 'all') {
    const cap = announceCap();
    if (cap.left <= 0) fail('email_cap', capReachedMessage(cap.cap));
  }
  const targets = audienceOf(input.audience, input.campus, input.userId);
  if (!targets.length) fail(input.audience === 'user' ? 'user' : 'audience', input.audience === 'user' ? 'Pick the person to message.' : 'Nobody matches that audience yet.');
  const title = input.title.trim();
  const body = input.body.trim();
  const id = nextId('ann');
  const at = now();
  const hold = input.sendEmail ? new Date(new Date(at).getTime() + holdMinutes * 60_000).toISOString() : undefined;
  // 0032: fill-ins are filled per person in the app too; 0038: remembered per announcement (a cancel removes them)
  const notifIds: string[] = [];
  for (const u of targets) {
    const v = fillValues({ displayName: u.displayName, campus: u.campus, points: pointsOf(u.id), friendCode: u.friendCode }, { events: d.events, seedKey: `announcement:${id}` });
    notifIds.push(notify(u.id, 'announcement', renderFillIns(title, v), renderFillIns(body, v)));
  }
  (d.announcementNotifs ??= {})[id] = notifIds;
  let emailed = 0;
  const target = input.audience === 'user' ? targets[0] : undefined;
  d.announcementSenders[id] = admin.id;
  d.announcements.unshift({
    id, title, body, audience: input.audience,
    campus: input.audience === 'campus' ? input.campus : undefined,
    targetName: target?.displayName, sendEmail: input.sendEmail,
    recipientCount: targets.length, emailCount: 0, senderName: admin.displayName, createdAt: at,
    ...(hold ? { emailHoldUntil: hold } : {}),
  });
  if (input.sendEmail) {
    // 0032: only people with emails on (direct messages too); one outbox row, one email per person
    const emails = [...new Set(targets.filter((u) => emailPrefsOf(u).announcements).map((u) => u.email.toLowerCase()))];
    const m = announcementEmail(title, body, admin.displayName);
    enqueueEmail('announcement', emails, m.subject, m.text, m.html, `announcement:${id}`);
    const queued = (d.messages ?? []).filter((x) => x.campaignId === `announcement:${id}` && x.status === 'pending');
    if (holdMinutes > 0) for (const x of queued) x.notBefore = hold;
    emailed = queued.length;
    d.announcements[0].emailCount = emailed;
  }
  logAction('announcement_sent', target, { title, audience: input.audience, campus: input.campus ?? null, recipients: targets.length, emailed, emailHoldUntil: hold ?? null }, admin);
  save();
  return {
    recipients: targets.length, emailed,
    ...(input.sendEmail && holdMinutes > 0 ? { emailHoldUntil: hold, holdMinutes } : input.sendEmail ? { holdMinutes } : {}),
  };
}

/** Any of its emails already picked up by the sender (or sent / failed). */
const emailsStartedFor = (id: string) =>
  (load().messages ?? []).some((m) => m.campaignId === `announcement:${id}` && (m.attempts > 0 || ['sending', 'sent', 'bounced', 'failed'].includes(m.status)));

/** SERVER RULE (recent_announcements, 0038): + cancel state; canCancel for the sender or a YACquest Chair while the window is open. */
export async function listAnnouncements(limit = 20): Promise<Announcement[]> {
  await delay();
  const caller = requireRole('admin', 'chair');
  const d = load();
  // demo stand-in for the 10-minute cron: emails whose window ended go out when someone looks
  if ((d.messages ?? []).some((m) => m.status === 'pending' && m.notBefore && new Date(m.notBefore).getTime() <= Date.now())) scheduleDelivery();
  return d.announcements.slice(0, limit).map((a) => {
    const started = emailsStartedFor(a.id);
    const mine = d.announcementSenders[a.id] === caller.id;
    return {
      ...a,
      emailsStarted: started,
      canCancel: !!a.sendEmail && !a.cancelledAt && !!a.emailHoldUntil && new Date(a.emailHoldUntil).getTime() > Date.now() && !started && (mine || caller.role === 'chair'),
    };
  });
}

/** SERVER RULE (cancel_announcement, 0038): the sender or a YACquest Chair, window open, no email picked up yet. */
export async function cancelAnnouncement(id: string): Promise<{ emailsCancelled: number; notificationsRemoved: number }> {
  await delay();
  const caller = requireRole('admin', 'chair');
  const d = load();
  const a = d.announcements.find((x) => x.id === id);
  if (!a) return fail('not_found', 'Announcement not found.');
  if (d.announcementSenders[id] !== caller.id && caller.role !== 'chair') fail('forbidden', 'Only the person who sent it or a YACquest Chair can cancel it.');
  if (a.cancelledAt) fail('already_cancelled', 'This announcement was already cancelled.');
  if (!a.sendEmail || !a.emailHoldUntil) fail('not_cancellable', 'Only announcements sent with email can be cancelled (before the emails go out).');
  if (emailsStartedFor(id)) fail('already_sending', 'Already sending — can’t cancel.');
  if (Date.now() >= new Date(a.emailHoldUntil!).getTime()) fail('window_closed', 'Too late to cancel: the emails are on their way.');
  const rows = (d.messages ?? []).filter((m) => m.campaignId === `announcement:${id}` && m.status === 'pending');
  for (const m of rows) Object.assign(m, { status: 'skipped_cancelled', error: `Cancelled by ${caller.displayName}.`, text: '', html: '' });
  new Set(rows.map((m) => m.outboxId)).forEach(rollupOutbox);
  const ids = new Set(d.announcementNotifs?.[id] ?? []);
  const before = d.notifications.length;
  d.notifications = d.notifications.filter((n) => !ids.has(n.id));
  const removed = before - d.notifications.length;
  if (d.announcementNotifs) delete d.announcementNotifs[id];
  a.cancelledAt = now();
  a.cancelledByName = caller.displayName;
  const target = a.audience === 'user' ? d.users.find((u) => u.displayName === a.targetName) : undefined;
  logAction('announcement_cancelled', target, { title: a.title, audience: a.audience, campus: a.campus ?? null, announcementId: id, sentBy: a.senderName, emailsCancelled: rows.length, notificationsRemoved: removed }, caller);
  save();
  emitChange();
  return { emailsCancelled: rows.length, notificationsRemoved: removed };
}

// ───────────────────────────── feedback ─────────────────────────────

/**
 * SERVER RULE (submit_feedback in 0008/0013): 3–1000 chars, 10 per person per day.
 * anonymous: the sender is still stored (limits, badge) but admins and the weekly email see "Anonymous".
 */
export async function submitFeedback(category: FeedbackCategory, message: string, anonymous = false): Promise<void> {
  await delay();
  const user = me();
  const d = load();
  if (!['idea', 'bug', 'event', 'other'].includes(category)) fail('category', 'Pick what kind of feedback this is.');
  if (message.trim().length < 3 || message.trim().length > 1000) fail('message', 'Feedback: 3–1000 characters.');
  if (d.feedback.filter((f) => f.userId === user.id && Date.now() - new Date(f.createdAt).getTime() < 86_400_000).length >= 10)
    fail('limit', 'Thanks for all the feedback! Please try again tomorrow.');
  d.feedback.unshift({ id: nextId('fb'), userId: user.id, category, message: message.trim(), anonymous: !!anonymous, status: 'new', createdAt: now() });
  save();
}

export async function listFeedback(status?: 'new' | 'reviewed', limit = 50): Promise<FeedbackItem[]> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const who = (id: string) => d.users.find((u) => u.id === id);
  const name = (id?: string) => (id ? who(id)?.displayName : undefined);
  const items: FeedbackItem[] = [
    ...d.feedback.map((f) => ({
      id: f.id, kind: 'feedback' as const, category: f.category, message: f.message, status: f.status, anonymous: !!f.anonymous,
      ...(f.anonymous
        ? { displayName: 'Anonymous', handle: '', campus: undefined }
        : { displayName: who(f.userId)?.displayName ?? 'Unknown', handle: who(f.userId)?.handle ?? '', campus: who(f.userId)?.campus ?? 'duke' }),
      reviewedByName: name(f.reviewedBy), reviewedAt: f.reviewedAt, createdAt: f.createdAt,
      ...(f.context ? { context: f.context } : {}),
    })),
    ...d.suggestions.map((s) => {
      const x = s as typeof s & { status?: 'new' | 'reviewed'; reviewedBy?: string; reviewedAt?: string };
      return {
        id: s.id, kind: 'prize' as const, category: 'prize' as const, message: s.idea, status: x.status ?? 'new', anonymous: false,
        displayName: who(s.userId)?.displayName ?? 'Unknown', handle: who(s.userId)?.handle ?? '', campus: who(s.userId)?.campus ?? 'duke',
        reviewedByName: name(x.reviewedBy), reviewedAt: x.reviewedAt, createdAt: s.createdAt,
      };
    }),
  ];
  return items
    .filter((i) => !status || i.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** SERVER RULE (submit_bug_report + clean_bug_context in 0027): 3–1000 chars, shares the 10-a-day feedback limit, context scrubbed. */
export async function submitBugReport(message: string, context: BugContext): Promise<void> {
  await delay();
  const user = me();
  const d = load();
  if (message.trim().length < 3 || message.trim().length > 1000) fail('message', 'Tell us what happened (3–1000 characters).');
  if (d.feedback.filter((f) => f.userId === user.id && Date.now() - new Date(f.createdAt).getTime() < 86_400_000).length >= 10)
    fail('limit', 'Thanks for all the reports! Please try again tomorrow.');
  d.feedback.unshift({ id: nextId('fb'), userId: user.id, category: 'bug', message: message.trim(), anonymous: false, status: 'new', createdAt: now(), context: cleanContext(context) });
  save();
}

/** Mirror of clean_bug_context(): known keys only, scrubbed and trimmed. */
function cleanContext(c: BugContext): BugContext {
  const out: BugContext = {
    route: scrubText(c.route, 200),
    version: scrubText(c.version, 80),
    browser: scrubText(c.browser, 120),
    screen: scrubText(c.screen, 40),
    online: !!c.online,
    theme: (['light', 'dark', 'system'] as const).includes(c.theme) ? c.theme : 'system',
    time: scrubText(c.time, 40),
    errors: (Array.isArray(c.errors) ? c.errors : []).map((e) => scrubText(String(e), 300)).filter((e) => e.trim()).slice(0, 5),
  };
  const trying = scrubText(c.trying, 500);
  if (trying) out.trying = trying;
  return out;
}

/**
 * SERVER RULE (delete_my_account in 0027): type your username; blocked for the last YACquest Chair and
 * while a prize is on its way. Deletes everything that belongs to the account; delivered/revoked prize
 * claims stay as anonymous rows; action-log rows are anonymized; one anonymous "account deleted" row is logged.
 */
export async function deleteMyAccount(confirmUsername: string): Promise<void> {
  await delay();
  const user = me();
  const d = load();
  if (confirmUsername.trim().replace(/^@+/, '').toLowerCase() !== user.handle.toLowerCase())
    fail('confirm', 'Type your username exactly (without the @) to confirm.');
  if (user.role === 'chair' && d.users.filter((u) => u.role === 'chair').length <= 1)
    fail('last_chair', 'You’re the only YACquest Chair. Make someone else a YACquest Chair first (Admin → Team), then delete your account.');
  if (d.claims.some((c) => c.userId === user.id && (c.status === 'qualified' || c.status === 'info_submitted')))
    fail('prize_pending', 'Your prize is still on its way! Please email the YACquest Chairs before deleting your account, so we can finish delivering your gift card.');
  const uid = user.id;
  const email = user.email.toLowerCase();
  d.outbox = d.outbox.filter((r) => !(r.kind.startsWith('prize_') && r.dedupeKey.includes(uid)));
  for (const c of d.claims) if (c.userId === uid) Object.assign(c, { userId: '', displayName: 'Deleted account', contact: undefined, reference: undefined });
  for (const r of d.outbox) r.toEmails = r.toEmails.filter((e) => e.toLowerCase() !== email);
  d.outbox = d.outbox.filter((r) => r.toEmails.length > 0);
  // 0032: their per-recipient copies leave the log; prize alerts about them go entirely
  d.messages = (d.messages ?? []).filter((m) => !m.outboxId || d.outbox.some((o) => o.id === m.outboxId));
  for (const m of d.messages)
    if (m.userId === uid || m.email === email) Object.assign(m, { userId: undefined, email: 'deleted-account', subject: '(deleted account)', text: '', html: '' });
  if (d.unsubTokens) delete d.unsubTokens[uid];
  if (d.emailBounced) delete d.emailBounced[uid];
  for (const a of d.actions) {
    if (a.targetName === user.displayName) {
      a.targetName = 'Deleted account';
      for (const k of ['from', 'to', 'message', 'note', 'body']) delete a.details[k];
    }
    if (a.actorName === user.displayName) a.actorName = 'Deleted account';
  }
  d.users = d.users.filter((u) => u.id !== uid);
  for (const u of d.users) if (u.referredBy === uid) u.referredBy = undefined;
  d.submissions = d.submissions.filter((x) => x.userId !== uid);
  d.ledger = d.ledger.filter((x) => x.userId !== uid);
  d.notifications = d.notifications.filter((x) => x.userId !== uid);
  d.suggestions = d.suggestions.filter((x) => x.userId !== uid);
  d.feedback = d.feedback.filter((x) => x.userId !== uid);
  d.heroReigns = d.heroReigns.filter((x) => x.userId !== uid);
  d.staffGrants = d.staffGrants.filter((x) => x.userId !== uid);
  d.rsvps = d.rsvps.filter((x) => x.userId !== uid);
  d.remindersSent = d.remindersSent.filter((k) => !k.endsWith(`:${uid}`));
  if (d.playerNotes) d.playerNotes = d.playerNotes.filter((x) => x.userId !== uid);
  delete d.normalAvatars[uid];
  logAction('account_deleted', undefined, {}, null);
  setSession(null);
  save();
}

export async function markFeedbackReviewed(kind: FeedbackItem['kind'], id: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const row = kind === 'feedback' ? d.feedback.find((f) => f.id === id) : (d.suggestions.find((s) => s.id === id) as (typeof d.suggestions)[number] & { status?: string; reviewedBy?: string; reviewedAt?: string } | undefined);
  if (!row) return fail('not_found', 'That feedback no longer exists.');
  Object.assign(row, { status: 'reviewed', reviewedBy: admin.id, reviewedAt: now() });
  const target = d.users.find((u) => u.id === row.userId);
  logAction('feedback_reviewed', target, { kind, message: ('message' in row ? row.message : (row as { idea: string }).idea).slice(0, 120) }, admin);
  save();
}

// ───────────────────────────── quest extras (0009/0012): badges, wardrobe, Adventurer of the Month ─────────────────────────────
// SERVER RULE: my_badges(), my_unlocks(), equip_look() (0009) and monthly_shoutout() + the monthly_star badge (0012)
// mirror these rules. Everything counts for the current cycle only (the mock ledger IS the cycle).

const monthKey = (iso: string) => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).format(new Date(iso));
  } catch {
    return iso.slice(0, 7);
  }
};

/** 'YYYY-MM' shifted by n months. */
const shiftMonth = (key: string, n: number) => {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

interface MonthLeader {
  month: string;
  user: User;
  pts: number;
  /** When they reached that total (their last positive row that month). */
  reachedAt: number;
  /** The month is over (before the current America/New_York month). */
  final: boolean;
}

/**
 * SERVER RULE (monthly_standings, 0012): each America/New_York calendar month's leader among participants,
 * counting positive ledger rows only. Ties → reached the total first, then display name, then id.
 */
/** 0025: set while one call computes badges for everyone (Stats, participants export), so the month tally runs once. */
let leadersCache: Map<string, MonthLeader> | null = null;
/** Runs `fn` with the month leaders computed once. */
function withLeadersCached<T>(fn: () => T): T {
  leadersCache = monthLeaders();
  try {
    return fn();
  } finally {
    leadersCache = null;
  }
}

function monthLeaders(): Map<string, MonthLeader> {
  if (leadersCache) return leadersCache;
  const d = load();
  const people = new Map(d.users.filter((u) => u.role === 'participant').map((u) => [u.id, u]));
  const cur = monthKey(now());
  const tally = new Map<string, MonthLeader>();
  for (const l of d.ledger) {
    const user = people.get(l.userId);
    if (!user || l.amount <= 0) continue;
    const month = monthKey(l.createdAt);
    const at = new Date(l.createdAt).getTime();
    const k = `${month}|${l.userId}`;
    const row = tally.get(k);
    if (row) {
      row.pts += l.amount;
      row.reachedAt = Math.max(row.reachedAt, at);
    } else tally.set(k, { month, user, pts: l.amount, reachedAt: at, final: month < cur });
  }
  const beats = (a: MonthLeader, b: MonthLeader) =>
    a.pts !== b.pts ? a.pts > b.pts
    : a.reachedAt !== b.reachedAt ? a.reachedAt < b.reachedAt
    : a.user.displayName !== b.user.displayName ? a.user.displayName < b.user.displayName
    : a.user.id < b.user.id;
  const leaders = new Map<string, MonthLeader>();
  for (const row of tally.values()) {
    const best = leaders.get(row.month);
    if (!best || beats(row, best)) leaders.set(row.month, row);
  }
  return leaders;
}

/** Badge progress for any user (exported for tests via __test). */
function badgesFor(userId: string): BadgeProgress[] {
  const d = load();
  const mine = d.ledger.filter((l) => l.userId === userId);
  // Check-ins: one per event.
  const checkins = new Map<string, LedgerEntry>();
  for (const l of mine) if (l.source === 'checkin' && l.refId && !checkins.has(l.refId)) checkins.set(l.refId, l);
  const events = [...checkins.keys()].map((id) => d.events.find((e) => e.id === id)).filter((e): e is YacEvent => !!e);
  const campuses = new Set(events.map((e) => e.campus).filter((c) => c !== 'all'));
  const months = new Set([...checkins.values()].map((l) => monthKey(l.createdAt)));
  const approved = d.submissions.filter((s) => s.userId === userId && s.status === 'approved');
  const digital = approved.filter((s) => activityById(s.activityId)?.tier === 3).length;
  const photos = approved.filter((s) => s.activityId === 'event_photos').length;
  const gifts = approved.filter((s) => s.activityId === 'annual_fund').length;
  const recruits = mine.filter((l) => l.activityId === 'bring_new_alum' && l.amount > 0).length;
  const wins = mine.filter((l) => l.activityId === 'game_win' && l.amount > 0).length;
  const voices = d.feedback.filter((f) => f.userId === userId).length + d.suggestions.filter((x) => x.userId === userId).length;
  const highImpact = events.filter((e) => e.kind === 'high_impact').length;
  const points = Math.max(0, pointsOf(userId));
  const monthWins = [...monthLeaders().values()].filter((m) => m.final && m.user.id === userId).length;
  const bestStreak = streakFor(userId).best;
  const raw: Record<string, [number, number]> = {
    first_checkin: [checkins.size, 1],
    regular: [checkins.size, 5],
    veteran: [checkins.size, 10],
    explorer: [campuses.size, 3],
    big_moment: [highImpact, 1],
    seasons: [months.size, 3],
    digital: [digital, 3],
    shutterbug: [photos, 1],
    recruiter: [recruits, 1],
    giver: [gifts, 1],
    champion: [wins, 1],
    voice: [voices, 1],
    halfway: [points, Math.ceil(PRIZE.goal / 2)],
    legend: [points, PRIZE.goal],
    monthly_star: [monthWins, 1],
    hot_streak: [bestStreak, 3], // 0022
  };
  return BADGES.map((b) => {
    const [progress, goal] = raw[b.id] ?? [0, 1];
    return { id: b.id, earned: progress >= goal, progress: Math.min(progress, goal), goal };
  });
}

function unlocksFor(userId: string): string[] {
  const badges = badgesFor(userId);
  const earned = new Set([...badges, ...specialBadgesFor(userId)].filter((b) => b.earned).map((b) => b.id));
  const points = pointsOf(userId);
  // 0028: seasonal items once claimed (stay in the Collection; 0041: wearable only during their window, see equipLook)
  const owned = new Set((load().seasonalUnlocks ?? []).filter((x) => x.userId === userId).map((x) => x.itemId));
  // 0033: event outfit items (owned forever)
  const fromEvents = new Set((load().eventUnlocks ?? []).filter((x) => x.userId === userId).map((x) => x.itemId));
  const ok = (r: UnlockRule, id: string) =>
    r.type === 'free' || (r.type === 'points' && points >= r.min) || (r.type === 'badge' && earned.has(r.id)) || (r.type === 'badges' && earned.size >= r.min) || (r.type === 'seasonal' && owned.has(id)) || (r.type === 'event' && fromEvents.has(id));
  return COSMETICS.filter((c) => ok(c.rule, c.id)).map((c) => c.id);
}

/**
 * SERVER RULE (monthly_shoutout, 0012): last month's winner (final), or — if nobody earned points last
 * month — the current month's leader so far (not final). null if nobody earned points in either.
 */
function shoutoutSync(): Shoutout | null {
  const leaders = monthLeaders();
  const cur = monthKey(now());
  const top = leaders.get(shiftMonth(cur, -1)) ?? leaders.get(cur);
  if (!top) return null;
  const u = top.user;
  return { userId: u.id, displayName: u.displayName, campus: u.campus, avatar: u.avatar, look: u.look, pointsThisMonth: top.pts, month: top.month, final: top.final };
}

/**
 * SERVER RULE (checkin_streak, 0022): consecutive America/New_York calendar months (this cycle = the mock
 * ledger) with at least one event check-in. `current` counts back from this month, or from last month if
 * there's no check-in yet this month. `best` = longest run.
 */
function streakFor(userId: string): Streak {
  const idx = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return y * 12 + (m - 1);
  };
  const months = [...new Set(load().ledger.filter((l) => l.userId === userId && l.source === 'checkin' && l.amount > 0).map((l) => idx(monthKey(l.createdAt))))].sort((a, b) => a - b);
  const cur = idx(monthKey(now()));
  const has = new Set(months);
  let best = 0;
  let run = 0;
  for (let i = 0; i < months.length; i++) {
    run = i > 0 && months[i] === months[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const from = has.has(cur) ? cur : has.has(cur - 1) ? cur - 1 : null;
  let current = 0;
  if (from !== null) for (let m = from; has.has(m); m--) current++;
  return { current, best, checkedInThisMonth: has.has(cur) };
}

export async function myStreak(): Promise<Streak> {
  await delay(60);
  return streakFor(me().id);
}

/** SERVER RULE (my_recap, 0022): the caller's own stats only. Ranks for participants; Council badge count for staff. */
export async function myRecap(): Promise<QuestRecap> {
  await delay(120);
  const u = me();
  const d = load();
  const earnedIds = badgesFor(u.id).filter((b) => b.earned).map((b) => b.id);
  const st = streakFor(u.id);
  const recap: QuestRecap = {
    displayName: u.displayName,
    handle: u.handle,
    campus: u.campus,
    role: u.role,
    avatar: u.avatar,
    look: u.look,
    points: pointsOf(u.id),
    badgesEarned: earnedIds.length,
    badgeTotal: BADGES.length,
    earnedBadgeIds: earnedIds,
    eventsAttended: new Set(d.ledger.filter((l) => l.userId === u.id && l.source === 'checkin' && l.amount > 0 && l.refId).map((l) => l.refId)).size,
    currentStreak: st.current,
    bestStreak: st.best,
    monthWins: [...monthLeaders().values()].filter((m) => m.final && m.user.id === u.id).length,
    cycleName: CYCLE.name,
    cycleEndsAt: CYCLE.end,
  };
  if (u.role === 'participant') {
    const overall = rankedParticipants();
    const campus = rankedParticipants(u.campus);
    recap.rankOverall = overall.find((r) => r.userId === u.id)?.rank ?? overall.length;
    recap.rankCampus = campus.find((r) => r.userId === u.id)?.rank ?? campus.length;
    recap.participants = overall.length;
    recap.campusParticipants = campus.length;
  } else {
    recap.councilBadges = staffBadgesFor(u.id).filter((b) => b.earned).length;
  }
  return recap;
}

export async function myBadges(): Promise<BadgeProgress[]> {
  await delay(100);
  const id = me().id;
  return [...badgesFor(id), ...specialBadgesFor(id)];
}

/** 0033: special badges (badges_for's 17th row): Early Bird = holds any reward pass. */
function specialBadgesFor(userId: string): BadgeProgress[] {
  const has = (load().rewardPasses ?? []).some((p) => p.userId === userId);
  return SPECIAL_BADGES.map((b) => ({ id: b.id, earned: has, progress: has ? 1 : 0, goal: 1 }));
}

export async function myUnlocks(): Promise<string[]> {
  await delay(80);
  return unlocksFor(me().id);
}

/** Replaces the whole look; a missing/'' slot clears it. Errors: `look` (unknown item / wrong slot), `locked`. */
export async function equipLook(look: Look): Promise<User> {
  await delay();
  const user = me();
  // SERVER RULE (equip_look, 0028): claim any seasonal item whose window is open today first.
  if (claimSeasonalFor(user.id).length) save();
  const unlocked = new Set(unlocksFor(user.id));
  const next: Look = {};
  /** One item for one slot: the same checks as equip_look. */
  const check = (slot: 'hat' | 'accessory' | 'background', id: string) => {
    // SERVER RULE (equip_look, 0020): staff items only for staff who unlocked them; participants don't even learn they exist.
    const staffItem = staffCosmeticById(id);
    if (staffItem && !cosmeticById(id)) {
      if (user.role === 'participant' || staffItem.slot !== slot) fail('look', 'That item doesn’t fit there.');
      if (!staffUnlocksFor(user.id).includes(id)) fail('locked', `You haven’t unlocked the ${staffItem.name} yet.`);
      return;
    }
    const item = cosmeticById(id);
    if (!item || item.slot !== slot) fail('look', 'That item doesn’t fit there.');
    if (!unlocked.has(id)) fail('locked', `You haven’t unlocked the ${item!.name} yet.`);
    // SERVER RULE (equip_look, 0041): seasonal holiday items only while their holiday's window is open (New York).
    const h = holidayOfItem(id);
    if (h && !wearableNow(id)) fail('out_of_season', outOfSeasonMessage(h));
  };
  for (const slot of ['hat', 'background'] as const) {
    const id = look[slot]?.trim();
    if (!id) continue;
    check(slot, id);
    next[slot] = id;
  }
  // SERVER RULE (equip_look, 0042): several accessories, as long as no two clash (lib/accessories).
  const accs = accessoriesOf(look.accessory);
  if (accs.length > MAX_ACCESSORIES) fail('look', `You can wear up to ${MAX_ACCESSORIES} accessories at once.`);
  for (const id of accs) check('accessory', id);
  const clash = firstClash(accs);
  const nameOf = (id: string) => cosmeticById(id)?.name ?? staffCosmeticById(id)?.name ?? id;
  if (clash) fail('look', `${nameOf(clash[0])} and ${nameOf(clash[1])} can’t be worn together.`);
  const acc = joinAccessories(accs);
  if (acc) next.accessory = acc;
  // New object so React state holding the old user sees the change.
  const d = load();
  const updated: User = { ...user, look: Object.keys(next).length ? next : undefined };
  d.users[d.users.indexOf(user)] = updated;
  save();
  return updated;
}

export async function monthlyShoutout(): Promise<Shoutout | null> {
  await delay(100);
  return shoutoutSync();
}

// ───────────────────────────── staff-only rewards (0020) ─────────────────────────────
// Mirrors 0020_staff_rewards.sql. Participants get nothing: myStaffRewards() → null, everything else → forbidden.
// Staff work counts ALL-TIME (reviews, announcements, events hosted), never resets with the cycle.

const isStaff = (u?: User) => !!u && (u.role === 'admin' || u.role === 'chair');
const currentReign = () => load().heroReigns.find((r) => !r.endedAt);

/** All-time staff work + hero history for any user. */
function staffStats(userId: string) {
  const d = load();
  return {
    reviews: d.submissions.filter((s) => s.reviewerId === userId && s.status !== 'pending').length,
    announcements: Object.values(d.announcementSenders).filter((id) => id === userId).length,
    hosted: d.events.filter((e) => d.eventCreators[e.id] === userId && e.attendeeCount >= HOSTED_EVENT_MIN_CHECKINS).length,
    heroCount: d.heroReigns.filter((r) => r.userId === userId).length,
    isHero: currentReign()?.userId === userId,
  };
}

function staffBadgesFor(userId: string): BadgeProgress[] {
  const st = staffStats(userId);
  const raw: Record<string, [number, number]> = {
    gatekeeper: [st.reviews, 25],
    town_crier: [st.announcements, 5],
    event_host: [st.hosted, 3],
  };
  const list = STAFF_BADGES.map((b) => {
    if (b.id === 'hero_week') return { id: b.id, earned: st.heroCount >= 1, progress: st.heroCount, goal: 1 };
    if (b.id === 'council_legend') {
      const n = ['gatekeeper', 'town_crier', 'event_host'].filter((k) => raw[k][0] >= raw[k][1]).length + (st.heroCount >= 1 ? 1 : 0);
      return { id: b.id, earned: n >= 4, progress: n, goal: 4 };
    }
    const [progress, goal] = raw[b.id];
    return { id: b.id, earned: progress >= goal, progress: Math.min(progress, goal), goal };
  });
  return list;
}

const grantsOf = (userId: string) => load().staffGrants.filter((g) => g.userId === userId).map((g) => g.rewardId);

/** Staff cosmetic ids this user may equip right now ([] for participants). */
function staffUnlocksFor(userId: string): string[] {
  const user = load().users.find((u) => u.id === userId);
  if (!isStaff(user)) return [];
  const st = staffStats(userId);
  const grants = new Set(grantsOf(userId));
  const ok = (id: string, r: StaffRule) =>
    r.type === 'staff' ||
    (r.type === 'reviews' && st.reviews >= r.min) ||
    (r.type === 'announcements' && st.announcements >= r.min) ||
    (r.type === 'hosted' && st.hosted >= r.min) ||
    (r.type === 'grant' && grants.has(id)) ||
    (r.type === 'hero' && st.isHero);
  return STAFF_COSMETICS.filter((c) => ok(c.id, c.rule)).map((c) => c.id);
}

/** Golden Yak: staff with the Council Legend badge or a chair's Council MVP grant. */
function legendaryFor(userId: string): boolean {
  const user = load().users.find((u) => u.id === userId);
  if (!isStaff(user)) return false;
  return grantsOf(userId).includes('council_mvp') || staffBadgesFor(userId).some((b) => b.id === 'council_legend' && b.earned);
}

/** Replace a user object in place-by-identity with a fresh copy (so React state sees the change). */
function replaceUser(user: User, patch: Partial<User>): User {
  const d = load();
  const i = d.users.findIndex((u) => u.id === user.id);
  const updated = { ...d.users[i], ...patch };
  d.users[i] = updated;
  return updated;
}

/** Take off any staff items that are no longer allowed (role change, reign ended). */
function stripLook(user: User, keep: (id: string) => boolean): User {
  const look = filterLook(user.look, (id) => !staffCosmeticById(id) || keep(id));
  return look !== user.look ? replaceUser(user, { look: look && Object.keys(look).length ? look : undefined }) : user;
}

/** SERVER RULE (profiles role trigger, 0020): back to participant → staff looks + Golden Yak come off, reign ends. History is kept. */
function leaveStaffRewards(user: User, actor?: User | null) {
  let u = stripLook(user, () => false);
  if (isLegendaryAvatar(u.avatar)) u = replaceUser(u, { avatar: load().normalAvatars[u.id] ?? 'yak' });
  const reign = currentReign();
  if (reign && reign.userId === u.id) {
    reign.endedAt = now();
    logAction('hero_cleared', u, { reason: 'role_changed' }, actor);
  }
}

function endReign(reign: { userId: string; endedAt?: string }, keepUserId?: string) {
  reign.endedAt = now();
  if (reign.userId === keepUserId) return;
  const u = load().users.find((x) => x.id === reign.userId);
  if (u) stripLook(u, (id) => !HERO_ITEMS.includes(id));
}

function reignJson(r: Db['heroReigns'][number]): HeroReign {
  const d = load();
  const u = d.users.find((x) => x.id === r.userId);
  return {
    id: r.id,
    userId: r.userId,
    displayName: u?.displayName ?? 'Unknown',
    campus: u?.campus ?? 'duke',
    avatar: u?.avatar ?? 'yak',
    look: u?.look,
    note: r.note,
    crownedAt: r.crownedAt,
    crownedByName: d.users.find((x) => x.id === r.crownedBy)?.displayName ?? '',
    endedAt: r.endedAt,
  };
}

/** The caller's staff rewards; null for participants (they never see any of it). */
export async function myStaffRewards(): Promise<StaffRewards | null> {
  await delay(80);
  const user = me();
  if (!isStaff(user)) return null;
  const st = staffStats(user.id);
  return { isHero: st.isHero, heroCount: st.heroCount, unlocks: staffUnlocksFor(user.id), badges: staffBadgesFor(user.id), legendary: legendaryFor(user.id), grants: grantsOf(user.id) };
}

/** SERVER RULE (hero_board, 0020): admins + chairs. Current hero, Hall of Heroes (newest first), the team with perks. */
export async function heroBoard(): Promise<HeroBoard> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const cur = currentReign();
  const team: StaffRewardRow[] = d.users
    .filter(isStaff)
    .sort((a, b) => Number(b.role === 'chair') - Number(a.role === 'chair') || a.displayName.localeCompare(b.displayName))
    .map((u) => {
      const st = staffStats(u.id);
      return { userId: u.id, displayName: u.displayName, handle: u.handle, role: u.role, campus: u.campus, avatar: u.avatar, look: u.look, isHero: st.isHero, heroCount: st.heroCount, grants: grantsOf(u.id), legendary: legendaryFor(u.id) };
    });
  return { current: cur ? reignJson(cur) : null, history: d.heroReigns.slice().reverse().map(reignJson), team };
}

/** SERVER RULE (crown_hero, 0020): chairs only; target must be an admin or chair; note ≤ 120. Perks move to the new hero. */
export async function crownHero(userId: string, note = ''): Promise<void> {
  await delay();
  const chair = requireRole('chair');
  const d = load();
  const target = d.users.find((u) => u.id === userId);
  if (!target) return fail('not_found', 'That person wasn’t found.');
  if (!isStaff(target)) return fail('not_staff', 'Only admins and YACquest Chairs can be Hero of the Week.');
  const text = note.trim();
  if (text.length > 120) fail('note', 'Keep the note to 120 characters.');
  const cur = currentReign();
  if (cur) endReign(cur, userId);
  d.heroReigns.push({ id: nextId('hero'), userId, note: text, crownedAt: now(), crownedBy: chair.id });
  notify(userId, 'hero_crowned', 'You’re Hero of the Week!', text || `${chair.displayName} crowned you at the YAC meeting. Thank you!`);
  logAction('hero_crowned', target, { note: text || null }, chair);
  save();
}

/** SERVER RULE (clear_hero, 0020): chairs only. Ends the current reign; hero perks come off. */
export async function clearHero(): Promise<void> {
  await delay();
  const chair = requireRole('chair');
  const cur = currentReign();
  if (!cur) return fail('not_found', 'There’s no Hero of the Week right now.');
  endReign(cur);
  logAction('hero_cleared', load().users.find((u) => u.id === cur.userId), {}, chair);
  save();
}

/** SERVER RULE (grant_staff_reward, 0020): chairs only; target must be staff; once per reward. 'council_mvp' unlocks the Golden Yak. */
export async function grantStaffReward(userId: string, rewardId: string): Promise<void> {
  await delay();
  const chair = requireRole('chair');
  const d = load();
  const target = d.users.find((u) => u.id === userId);
  if (!target) return fail('not_found', 'That person wasn’t found.');
  if (!isStaff(target)) return fail('not_staff', 'Only admins and YACquest Chairs can get Council rewards.');
  const g = staffGrantById(rewardId);
  if (!g) return fail('reward', 'Pick one of the Council rewards.');
  if (d.staffGrants.some((x) => x.userId === userId && x.rewardId === rewardId)) return fail('already', `${target.displayName} already has the ${g.name}.`);
  d.staffGrants.push({ userId, rewardId, grantedBy: chair.id, grantedAt: now() });
  notify(userId, 'staff_reward', rewardId === 'council_mvp' ? 'Council MVP: the Golden Yak is yours!' : `New Council look: ${g.name}`,
    rewardId === 'council_mvp' ? 'Pick the Legendary Golden Yak under Me → Edit profile.' : `${chair.displayName} gave you the ${g.name}. Find it in the Wardrobe.`);
  logAction('staff_reward_granted', target, { reward: rewardId, name: g.name }, chair);
  save();
}

/** SERVER RULE (council_board, 0021): admins + chairs, view-only. Hero first, then chairs, then admins, then name. */
export async function councilBoard(): Promise<CouncilMember[]> {
  await delay();
  requireRole('admin', 'chair');
  return load()
    .users.filter(isStaff)
    .map((u) => {
      const st = staffStats(u.id);
      return {
        userId: u.id, displayName: u.displayName, handle: u.handle, role: u.role, campus: u.campus, avatar: u.avatar, look: u.look,
        isHero: st.isHero, heroCount: st.heroCount, badges: staffBadgesFor(u.id), unlockCount: staffUnlocksFor(u.id).length, legendary: legendaryFor(u.id),
      };
    })
    .sort((a, b) => Number(b.isHero) - Number(a.isHero) || Number(b.role === 'chair') - Number(a.role === 'chair') || a.displayName.localeCompare(b.displayName));
}

// ───────────────────────────── 0024: quick game-win award + RSVP reminders ─────────────────────────────

/**
 * SERVER RULE (award_game_win, 0024): admins + chairs; the person must have checked in to the event;
 * once per (event, person). Awards the game_win activity (Tier 2) with ref = the event, notifies, logs.
 */
export async function awardGameWin(eventId: string, userId: string, note = ''): Promise<{ points: number }> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const e = d.events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  const u = d.users.find((x) => x.id === userId);
  if (!u) return fail('not_found', 'That person wasn’t found.');
  if (!checkedInAt(userId, eventId)) fail('not_checked_in', `${u.displayName} didn’t check in to this event.`);
  if (d.ledger.some((l) => l.userId === userId && l.source === 'manual' && l.activityId === 'game_win' && l.refId === eventId))
    fail('duplicate', `${u.displayName} already got a game win for this event.`);
  const n = note.trim() || `Won a game at ${e.title}`;
  if (n.length > 120) fail('note', 'Keep the note under 120 characters.');
  const a = activityById('game_win')!;
  const points = TIER_POINTS[a.tier];
  const reason = `${a.title}: ${n}`;
  const ledgerId = addLedger({ userId, amount: points, source: 'manual', activityId: a.id, refId: e.id, reason, createdBy: admin.id });
  logAction('points_added', u, { amount: points, reason, activityId: a.id, ledgerId }, admin);
  notify(userId, 'points_adjusted', `+${points} pts — ${a.title}`, n);
  save();
  return { points };
}

/** Who already got a game win at this event (admins + chairs). */
export async function adminEventGameWins(eventId: string): Promise<string[]> {
  await delay(60);
  requireRole('admin', 'chair');
  return [...new Set(load().ledger.filter((l) => l.source === 'manual' && l.activityId === 'game_win' && l.refId === eventId).map((l) => l.userId))];
}

/**
 * SERVER RULE (queue_event_reminders, 0024): for every RSVP to an event starting within the next
 * 70 minutes, once per (event, person): an in-app notification, plus an email if they have email
 * updates on. Skips people who already checked in. Safe to call any number of times.
 */
function queueEventReminders(nowMs: number = Date.now()): number {
  const d = load();
  if (!d.remindersSent) d.remindersSent = [];
  let n = 0;
  for (const e of d.events) {
    const start = new Date(e.startsAt).getTime();
    if (!(start > nowMs && start <= nowMs + 70 * 60_000)) continue;
    const pts = TIER_POINTS[activityById(e.activityId)?.tier ?? 2];
    for (const r of d.rsvps) {
      if (r.eventId !== e.id) continue;
      const key = `${e.id}:${r.userId}`;
      if (d.remindersSent.includes(key) || checkedInAt(r.userId, e.id)) continue;
      const u = d.users.find((x) => x.id === r.userId);
      if (!u) continue;
      d.remindersSent.push(key);
      const time = fmtEventTime(e.startsAt);
      const body = `${e.title} starts at ${time} at ${e.location}. Check in at the event to earn ${pts} points.`;
      notify(u.id, 'event_reminder', reminderTitle(e, (start - nowMs) / 60_000), body);
      if (emailPrefsOf(u).events) {
        // 0039: "Event reminders and thank-yous"; the email names the time zone ("7:00 PM ET")
        const et = emailEventTime(e.startsAt);
        const subject = `Reminder: ${e.title} starts at ${et}`;
        const text = `${e.title} starts at ${et}.\nWhere: ${e.location}\n\nCheck in at the event to earn ${pts} points.\n\nYou get this because you RSVP'd in YACquest and have event emails on (turn them off in Me → Settings).`;
        const html = emailHtml(`Reminder: ${e.title}`, `<p style="font-size:16px;margin:0 0 8px"><b>${esc(e.title)}</b> starts at <b>${esc(et)}</b>.</p><p style="margin:0 0 8px">📍 ${esc(e.location)}</p><p style="margin:0 0 12px">Check in at the event to earn <b>${pts} points</b>.</p><p style="font-size:12px;color:#4a5672;margin:0">You get this because you RSVP’d in YACquest and have event emails on (turn them off in Me → Settings).</p>`);
        enqueueEmail('event_reminder', [u.email], subject, text, html, `reminder:${key}`);
      }
      n++;
    }
  }
  if (n) save();
  return n;
}

// ───────────────────────────── 0025: admin tools (staff) ─────────────────────────────

/** SERVER RULE (review_submissions_bulk, 0025): approve each id with review_submission's own rules; partial success is fine. */
export async function reviewSubmissionsBulk(ids: string[]): Promise<BulkReviewResult> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) fail('empty', 'Pick at least one submission.');
  if (unique.length > 100) fail('too_many', 'Approve at most 100 at a time.');
  const results: BulkReviewResult['results'] = [];
  for (const id of unique) {
    try {
      reviewSync(admin, id, 'approved');
      results.push({ id, ok: true });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('error', 'Something went wrong.');
      results.push({ id, ok: false, code: err.code, message: err.message });
    }
  }
  save();
  const approved = results.filter((r) => r.ok).length;
  return { approved, skipped: results.length - approved, results };
}

/** SERVER RULE (admin_event_checkins, 0025): staff; every check-in, oldest first, with email + avatar. */
export async function adminEventCheckins(eventId: string): Promise<EventCheckin[]> {
  await delay(60);
  requireRole('admin', 'chair');
  const d = load();
  if (!d.events.some((e) => e.id === eventId)) fail('not_found', 'That event no longer exists.');
  return d.ledger
    .filter((l) => l.source === 'checkin' && l.refId === eventId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((l) => {
      const u = d.users.find((x) => x.id === l.userId);
      return u ? [{ userId: u.id, displayName: u.displayName, handle: u.handle, email: u.email, campus: u.campus, avatar: u.avatar, look: u.look, checkedInAt: l.createdAt, points: l.amount }] : [];
    });
}

/** SERVER RULE (admin_stats, 0025): staff; participants only. Weeks start Monday (local time in the demo). */
export async function adminStats(): Promise<AdminStats> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const t = Date.now();
  const parts = d.users.filter((u) => u.role === 'participant');
  const isPart = new Set(parts.map((u) => u.id));
  const led = d.ledger.filter((l) => isPart.has(l.userId));
  const totals = pointsByUser();
  const pts = (id: string) => totals.get(id) ?? 0;
  const start = new Date(CYCLE.start).getTime();
  const DAY = 86_400_000;
  // Monday-start weeks from the cycle's first week to this week.
  const weeks: { week: string; count: number }[] = [];
  const iso = (ms: number) => { const x = new Date(ms); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (let w = weekStart(new Date(start).toISOString()); w <= Math.min(t, new Date(CYCLE.end).getTime()); w = weekStart(new Date(w + 8 * DAY).toISOString())) {
    weeks.push({ week: iso(w), count: 0 });
  }
  for (const u of parts) {
    const c = new Date(u.createdAt).getTime();
    if (c < start || c > t) continue;
    const row = weeks.find((x) => x.week === iso(weekStart(u.createdAt)));
    if (row) row.count++;
  }
  const active = (u: User) => led.some((l) => l.userId === u.id && l.amount > 0 && t - new Date(l.createdAt).getTime() < 30 * DAY);
  const half = Math.floor((PRIZE.goal + 1) / 2);
  const buckets: [string, number, number][] = [['0', 0, 0], ['1–49', 1, 49], ['50–99', 50, 99], [`100–${half - 1}`, 100, half - 1], [`${half}–249`, half, 249], [`250–${PRIZE.goal - 1}`, 250, PRIZE.goal - 1], [`${PRIZE.goal}+`, PRIZE.goal, Infinity]];
  const sum = (rows: LedgerEntry[]) => rows.reduce((n, l) => n + l.amount, 0);
  const pos = led.filter((l) => l.amount > 0);
  const badgeCounts = new Map<string, number>(BADGES.map((b) => [b.id, 0]));
  withLeadersCached(() => {
    for (const u of parts) for (const b of badgesFor(u.id)) if (b.earned) badgeCounts.set(b.id, (badgeCounts.get(b.id) ?? 0) + 1);
  });
  const campuses = CAMPUSES.map((c) => {
    const members = parts.filter((u) => u.campus === c.id);
    const points = members.reduce((n, u) => n + pts(u.id), 0);
    return { campus: c.id, members: members.length, active: members.filter(active).length, points, perMember: members.length ? Math.round((points / members.length) * 10) / 10 : 0 };
  });
  return {
    generatedAt: now(),
    goal: PRIZE.goal,
    cycle: { name: CYCLE.name, startsAt: CYCLE.start, endsAt: CYCLE.end },
    totals: {
      participants: parts.length,
      active30: parts.filter(active).length,
      points: parts.reduce((n, u) => n + pts(u.id), 0),
      checkins: pos.filter((l) => l.source === 'checkin').length,
      approvals: pos.filter((l) => l.source === 'submission').length,
    },
    signupsBefore: parts.filter((u) => new Date(u.createdAt).getTime() < start).length,
    signupsByWeek: weeks,
    events: d.events
      .filter((e) => new Date(e.startsAt).getTime() <= t)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((e) => {
        const came = pos.filter((l) => l.source === 'checkin' && l.refId === e.id).length;
        // Demo seed events carry a head count (attendeeCount) without check-in rows; staff check-ins never count.
        const staffRows = d.ledger.filter((l) => l.source === 'checkin' && l.refId === e.id && !isPart.has(l.userId)).length;
        return { id: e.id, title: e.title, campus: e.campus, kind: e.kind, startsAt: e.startsAt, going: d.rsvps.filter((r) => r.eventId === e.id && isPart.has(r.userId)).length, came: Math.max(came, e.attendeeCount - staffRows) };
      }),
    campuses,
    milestones: [50, 100, half, 250, PRIZE.goal].map((p) => ({ points: p, count: parts.filter((u) => pts(u.id) >= p).length })),
    distribution: buckets.map(([label, lo, hi]) => ({ label, min: lo, count: parts.filter((u) => { const p = Math.max(0, pts(u.id)); return p >= lo && p <= hi; }).length })),
    sources: {
      event: sum(pos.filter((l) => l.source === 'checkin')),
      digital: sum(pos.filter((l) => l.source === 'submission')),
      referral: sum(pos.filter((l) => l.source === 'referral')),
      staff: sum(pos.filter((l) => l.source === 'manual')),
      survey: sum(pos.filter((l) => l.source === 'survey')), // 0030
      removed: -sum(led.filter((l) => l.amount < 0)),
      // Demo only: points the seed gave out "earlier this cycle".
      other: sum(pos.filter((l) => l.source === 'seed')),
    },
    badges: [...badgeCounts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || BADGES.findIndex((x) => x.id === a.id) - BADGES.findIndex((x) => x.id === b.id)),
    // 0030 (admin_stats.ratings): started events with in-app survey answers, oldest first.
    ratings: d.events
      .filter((e) => new Date(e.startsAt).getTime() <= t && inActiveCycle(d, e.id))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
      .flatMap((e) => {
        const sv = (d.surveys ?? []).filter((s) => s.eventId === e.id);
        if (!sv.length) return [];
        const came = Math.max(pos.filter((l) => l.source === 'checkin' && l.refId === e.id).length, e.attendeeCount - d.ledger.filter((l) => l.source === 'checkin' && l.refId === e.id && !isPart.has(l.userId)).length);
        return [{ id: e.id, title: e.title, startsAt: e.startsAt, came, responses: sv.length, average: Math.round((sv.reduce((n, s) => n + s.rating, 0) / sv.length) * 10) / 10 }];
      }),
  };
}

/** SERVER RULE (admin_participants_export, 0025): YACquest Chairs only; every participant. */
export async function adminParticipantsExport(): Promise<ParticipantExportRow[]> {
  await delay();
  requireRole('chair');
  const d = load();
  const totals = pointsByUser();
  return withLeadersCached(() => d.users
    .filter((u) => u.role === 'participant')
    .sort((a, b) => a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()))
    .map((u) => ({
      displayName: u.displayName,
      handle: u.handle,
      email: u.email,
      campus: u.campus,
      points: totals.get(u.id) ?? 0,
      badges: badgesFor(u.id).filter((b) => b.earned).map((b) => b.id),
      eventsAttended: new Set(d.ledger.filter((l) => l.userId === u.id && l.source === 'checkin' && l.amount > 0).map((l) => l.refId)).size,
      joinedAt: u.createdAt,
      emailOptIn: u.emailOptIn,
    })));
}

const nameOf = (id: string) => load().users.find((u) => u.id === id)?.displayName ?? 'Former staff';

/** SERVER RULE (list_announcement_templates, 0025): staff see every template; delete your own, YACquest Chairs any. */
export async function listAnnouncementTemplates(): Promise<AnnouncementTemplate[]> {
  await delay(60);
  const u = requireRole('admin', 'chair');
  return (load().templates ?? [])
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((t) => ({ id: t.id, title: t.title, body: t.body, authorName: nameOf(t.createdBy), createdAt: t.createdAt, canDelete: t.createdBy === u.id || u.role === 'chair' }));
}

export async function saveAnnouncementTemplate(title: string, body: string): Promise<AnnouncementTemplate> {
  await delay();
  const u = requireRole('admin', 'chair');
  const ti = title.trim();
  const bo = body.trim();
  if (!ti || ti.length > 80) fail('title', 'Give the template a name (up to 80 characters).');
  if (!bo || bo.length > 1000) fail('body', 'The template message must be 1–1000 characters.');
  const d = load();
  const list = (d.templates ??= []);
  if (list.filter((t) => t.createdBy === u.id).length >= 30) fail('too_many', 'You have 30 saved templates. Delete one first.');
  const t = { id: nextId('tpl'), title: ti, body: bo, createdBy: u.id, createdAt: now() };
  list.push(t);
  save();
  return { id: t.id, title: ti, body: bo, authorName: u.displayName, createdAt: t.createdAt, canDelete: true };
}

export async function deleteAnnouncementTemplate(id: string): Promise<void> {
  await delay();
  const u = requireRole('admin', 'chair');
  const d = load();
  const t = (d.templates ?? []).find((x) => x.id === id);
  if (!t) return fail('not_found', 'That template was already deleted.');
  if (t.createdBy !== u.id && u.role !== 'chair') fail('forbidden', 'You can only delete your own templates.');
  d.templates = (d.templates ?? []).filter((x) => x.id !== id);
  save();
}

/** SERVER RULE (list_player_notes, 0025): staff only (participants never see notes, not even about themselves). */
export async function listPlayerNotes(userId: string): Promise<PlayerNote[]> {
  await delay(60);
  const u = requireRole('admin', 'chair');
  return (load().playerNotes ?? [])
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((n) => ({ id: n.id, body: n.body, authorName: nameOf(n.authorId), createdAt: n.createdAt, canDelete: n.authorId === u.id || u.role === 'chair' }));
}

export async function addPlayerNote(userId: string, body: string): Promise<PlayerNote> {
  await delay();
  const u = requireRole('admin', 'chair');
  const d = load();
  const target = d.users.find((x) => x.id === userId);
  if (!target) return fail('not_found', 'That person wasn’t found.');
  const b = body.trim();
  if (!b) fail('body', 'Write a note first.');
  if (b.length > 500) fail('body', 'Keep notes to 500 characters.');
  const n = { id: nextId('note'), userId, authorId: u.id, body: b, createdAt: now() };
  (d.playerNotes ??= []).push(n);
  logAction('player_note_added', target, { noteId: n.id, length: b.length }, u);
  save();
  return { id: n.id, body: b, authorName: u.displayName, createdAt: n.createdAt, canDelete: true };
}

export async function deletePlayerNote(id: string): Promise<void> {
  await delay();
  const u = requireRole('admin', 'chair');
  const d = load();
  const n = (d.playerNotes ?? []).find((x) => x.id === id);
  if (!n) return fail('not_found', 'That note was already deleted.');
  if (n.authorId !== u.id && u.role !== 'chair') fail('forbidden', 'You can only delete your own notes.');
  d.playerNotes = (d.playerNotes ?? []).filter((x) => x.id !== id);
  logAction('player_note_deleted', d.users.find((x) => x.id === n.userId), { noteId: n.id, authorName: nameOf(n.authorId) }, u);
  save();
}

/** SERVER RULE (undo_points_change, 0025): manual rows only, once each, current cycle; appends −amount. */
export async function undoPointsChange(ledgerId: string): Promise<{ amount: number }> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const o = d.ledger.find((l) => l.id === ledgerId);
  if (!o) return fail('not_found', 'That points change wasn’t found.');
  if (o.source !== 'manual') fail('not_manual', 'Only manual points changes (adjustments and awards) can be undone.');
  if (o.refId?.startsWith('undo:')) fail('not_manual', 'That row is already an undo.');
  if (d.ledger.some((l) => l.source === 'manual' && l.refId === `undo:${o.id}`)) fail('already_undone', 'That change was already undone.');
  const u = d.users.find((x) => x.id === o.userId);
  const reason = `Undo: ${o.reason || 'points change'}`;
  const amount = -o.amount;
  const newId = addLedger({ userId: o.userId, amount, source: 'manual', refId: `undo:${o.id}`, reason, createdBy: admin.id });
  logAction(amount > 0 ? 'points_added' : 'points_removed', u, { amount, reason, activityId: null, ledgerId: newId, undoOf: o.id }, admin);
  notify(o.userId, 'points_adjusted', `${amount > 0 ? '+' : ''}${amount} pts from ${admin.displayName}`, reason);
  save();
  return { amount };
}

// ───────────────────────────── 0026: participant extras ─────────────────────────────

function followupStatus(eventId: string): EventFollowupStatus | undefined {
  const f = load().followups?.[eventId];
  if (!f) return undefined;
  return { sentAt: f.sentAt, automatic: !f.sentBy, sentByName: f.sentBy ? nameOf(f.sentBy) : undefined, attended: f.attended, missed: f.missed, emailed: f.emailed };
}

/**
 * SERVER RULE (send_followup_for_event, 0026): once per event. Everyone who checked in gets "Thanks for
 * coming" (survey link + the Feedback Survey quest); everyone who RSVP'd but didn't check in gets "Sorry
 * we missed you" + the next event for their campus. Emails only for people with email updates on.
 */
function sendFollowup(e: YacEvent, nowMs: number, by?: User): EventFollowupStatus | null {
  const d = load();
  if (!d.followups) d.followups = {};
  if (d.followups[e.id]) return null;
  const quest = activityById('survey')!;
  const pts = TIER_POINTS[quest.tier];
  // 0030: the in-app survey link (#/survey/<id>; the email gets the full app address).
  const link = `${APP_URL}#/survey/${e.id}`;
  let attended = 0;
  let missed = 0;
  let emailed = 0;
  const footer = 'You get this because you have event emails on in YACquest (turn them off in Me → Settings).';
  const attendees = [...new Set(d.ledger.filter((l) => l.source === 'checkin' && l.refId === e.id).map((l) => l.userId))];
  for (const id of attendees) {
    const u = d.users.find((x) => x.id === id);
    if (!u) continue;
    notify(u.id, 'event_followup', thanksTitle(e.title), thanksBody(e.id, e.surveyUrl, quest.title, pts, SURVEY_POINTS));
    attended++;
    if (emailPrefsOf(u).events) {
      const external = e.surveyUrl ? `\n\nOr fill out the YAC survey here: ${e.surveyUrl}\nCompleting it counts as the "${quest.title}" digital quest: send a screenshot of the confirmation in YACquest → Quests for ${pts} points.` : '';
      const text = `Thanks for coming to ${e.title}!\n\nHow was it? Rate it in YACquest for +${SURVEY_POINTS} points (takes a minute):\n${link}${external}\n\n${footer}`;
      const button = `<p style="margin:0 0 6px">How was it? Rate it in YACquest for <b>+${SURVEY_POINTS} points</b> (takes a minute):</p><p style="margin:0 0 12px"><a href="${esc(link)}" style="display:inline-block;background:#f2b33d;color:#0b2a5b;font-weight:700;padding:10px 14px;text-decoration:none">⭐ Rate this event</a></p>`;
      const ext = e.surveyUrl ? `<p style="margin:0 0 12px">Or fill out the YAC survey here: <a href="${esc(e.surveyUrl)}">${esc(e.surveyUrl)}</a>. Completing it counts as the <b>${esc(quest.title)}</b> digital quest: send a screenshot of the confirmation in YACquest → Quests for <b>${pts} points</b>.</p>` : '';
      const html = emailHtml(`Thanks for coming to ${e.title}!`, `<p style="font-size:16px;margin:0 0 10px">Thanks for coming to <b>${esc(e.title)}</b>! 🐂</p>${button}${ext}<p style="font-size:12px;color:#4a5672;margin:0">${esc(footer)}</p>`);
      if (enqueueEmail('event_followup', [u.email], `Thanks for coming to ${e.title}!`, text, html, `followup:${e.id}:${u.id}`)) emailed++;
    }
  }
  for (const r of d.rsvps.filter((x) => x.eventId === e.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (attendees.includes(r.userId)) continue;
    const u = d.users.find((x) => x.id === r.userId);
    if (!u) continue;
    const next = nextEventFor(d.events, u.campus, nowMs, e.id);
    const body = missedBody(next);
    notify(u.id, 'event_followup', missedTitle(e.title), body);
    missed++;
    if (emailPrefsOf(u).events) {
      // 0039: same structure as the SQL email, time with ET
      const html = emailHtml(missedTitle(e.title), `<p style="font-size:16px;margin:0 0 10px">We missed you at <b>${esc(e.title)}</b>. Hope to see you next time!</p>${next ? `<p style="margin:0 0 12px">Next up: <b>${esc(next.title)}</b><br>🕒 ${esc(emailEventWhen(next.startsAt))}<br>📍 ${esc(next.location)}</p><p style="margin:0 0 12px">RSVP in YACquest → Quests.</p>` : '<p style="margin:0 0 12px">New events show up in YACquest → Quests.</p>'}<p style="font-size:12px;color:#4a5672;margin:0">${esc(footer)}</p>`);
      if (enqueueEmail('event_followup', [u.email], missedTitle(e.title), `${missedEmailText(e.title, next)}\n\n${footer}`, html, `followup:${e.id}:${u.id}`)) emailed++;
    }
  }
  const sentAt = new Date(nowMs).toISOString();
  d.followups[e.id] = { sentAt, sentBy: by?.id, attended, missed, emailed };
  logAction('event_followup_sent', undefined, { eventId: e.id, title: e.title, attended, missed, emailed, automatic: !by }, by ?? null);
  return followupStatus(e.id)!;
}

/** SERVER RULE (queue_event_followups, 0026): events whose check-in closed in the last 3 days, once each. */
function queueEventFollowups(nowMs: number = Date.now()): number {
  const d = load();
  let n = 0;
  for (const e of d.events.slice().sort((a, b) => a.endsAt.localeCompare(b.endsAt))) {
    if (d.followups?.[e.id] || !followupDue(e, nowMs)) continue;
    if (sendFollowup(e, nowMs)) n++;
  }
  if (n) save();
  return n;
}

/** SERVER RULE (send_event_followup_now, 0026): staff, after check-in closes, once per event. */
export async function sendEventFollowupNow(eventId: string): Promise<EventFollowupStatus> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const e = load().events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  if (load().followups?.[e.id]) fail('already_sent', 'The follow-up for this event was already sent.');
  if (checkInClosesAt(e) > Date.now()) fail('not_ended', 'Check-in for this event is still open. Send the follow-up after it closes.');
  const r = sendFollowup(e, Date.now(), admin)!;
  save();
  return r;
}

/** mark_tour_done (0026): the first time is kept. */
export async function markTourDone(): Promise<void> {
  await delay(40);
  const user = me();
  if (!user.tourDoneAt) user.tourDoneAt = now();
  save();
}

/** set_photo_wall_opt_out (0026): true hides ALL of my photos from every photo wall. */
export async function setPhotoWallOptOut(optOut: boolean): Promise<User> {
  await delay(80);
  const user = me();
  user.photoWallOptOut = optOut;
  save();
  return user;
}

/** SERVER RULE (photo_on_wall, 0026): approved + shared by the owner + not hidden by staff + owner not opted out. */
function onWall(s: Submission): boolean {
  const owner = load().users.find((u) => u.id === s.userId);
  return !!s.eventId && s.status === 'approved' && !!s.shareOnWall && !load().wallHidden?.[s.id] && !!owner && !owner.photoWallOptOut;
}

/** event_photos (0026): the photo wall for one event, oldest first. Any signed-in person. */
export async function eventPhotos(eventId: string): Promise<EventPhoto[]> {
  await delay();
  const user = me();
  const d = load();
  return d.submissions
    .filter((s) => s.eventId === eventId && onWall(s))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((s) => {
      const u = d.users.find((x) => x.id === s.userId)!;
      return { id: s.id, imageUrl: s.imageUrl, displayName: u.displayName, campus: u.campus, createdAt: s.createdAt, mine: u.id === user.id };
    });
}

/** event_photo_counts (0026): event id → photos on its wall. */
export async function eventPhotoCounts(): Promise<Record<string, number>> {
  await delay(60);
  me();
  const out: Record<string, number> = {};
  for (const s of load().submissions) if (s.eventId && onWall(s)) out[s.eventId] = (out[s.eventId] ?? 0) + 1;
  return out;
}

/** set_photo_wall_hidden (0026): staff moderation, logged. */
export async function hideEventPhoto(submissionId: string): Promise<void> {
  await delay();
  const admin = requireRole('admin', 'chair');
  const d = load();
  const s = d.submissions.find((x) => x.id === submissionId);
  if (!s || !s.eventId) return fail('not_found', 'That photo wasn’t found.');
  if (!d.wallHidden) d.wallHidden = {};
  if (!d.wallHidden[s.id]) d.wallHidden[s.id] = { at: now(), by: admin.id };
  const owner = d.users.find((u) => u.id === s.userId);
  logAction('photo_hidden', owner, { submissionId: s.id, eventId: s.eventId, title: d.events.find((e) => e.id === s.eventId)?.title }, admin);
  save();
}

/** my_friends (0026): people who joined with MY code. Safe fields only. */
export async function myFriends(): Promise<Friend[]> {
  await delay();
  const user = me();
  const d = load();
  return d.users
    .filter((u) => u.referredBy === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((u) => ({
      displayName: u.displayName,
      campus: u.campus,
      avatar: u.avatar,
      look: u.look,
      joinedAt: u.createdAt,
      came: d.ledger.some((l) => l.userId === u.id && l.source === 'checkin'),
      bonus: d.ledger.some((l) => l.userId === user.id && l.activityId === 'bring_new_alum' && l.refId === u.id),
    }));
}

// ───────────────────────────── 0028: pace, Wrapped + end-of-year, seasonal wardrobe ─────────────────────────────
// Mirrors 0028_pace_wrapped_seasonal.sql. Time comes from Date.now() (tests use fake timers).

/** 'YYYY-MM-DD' Monday (New York) of the week containing `ms`. */
const nyMonday = (ms: number) => {
  const ymd = nyDate(ms);
  const [y, m, dd] = ymd.split('-').map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7;
  return new Date(Date.UTC(y, m - 1, dd - dow)).toISOString().slice(0, 10);
};

/** SERVER RULE (admin_pace, 0028): staff only; participants only; ledger rows up to now. */
export async function adminPace(): Promise<PaceData> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const t = Date.now();
  const parts = new Map(d.users.filter((u) => u.role === 'participant').map((u) => [u.id, u]));
  const led = d.ledger.filter((l) => parts.has(l.userId) && Date.parse(l.createdAt) <= t);
  const weeks: string[] = [];
  const lastWeek = nyMonday(Math.min(t, Date.parse(CYCLE.end)));
  for (let w = nyMonday(Date.parse(CYCLE.start)); w <= lastWeek; ) {
    weeks.push(w);
    const [y, m, dd] = w.split('-').map(Number);
    w = new Date(Date.UTC(y, m - 1, dd + 7)).toISOString().slice(0, 10);
  }
  const idx = (iso: string) => Math.max(0, weeks.indexOf(nyMonday(Date.parse(iso))));
  const weeklyTotals = weeks.map(() => 0);
  const per = new Map<string, { pts: number; first: string | null; weekly: number[] }>();
  for (const l of led) {
    weeklyTotals[idx(l.createdAt)] += l.amount;
    const row = per.get(l.userId) ?? { pts: 0, first: null, weekly: weeks.map(() => 0) };
    row.pts += l.amount;
    row.weekly[idx(l.createdAt)] += l.amount;
    if (l.amount > 0 && (!row.first || l.createdAt < row.first)) row.first = l.createdAt;
    per.set(l.userId, row);
  }
  const players = [...per.entries()]
    .map(([id, r]) => ({ id, name: parts.get(id)!.displayName, campus: parts.get(id)!.campus, points: r.pts, firstAt: r.first }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const top = players.filter((p) => p.points > 0).slice(0, 10).map((p) => {
    let run = 0;
    return { ...p, cumulative: per.get(p.id)!.weekly.map((v) => (run += v)) };
  });
  return {
    generatedAt: new Date(t).toISOString(),
    goal: PRIZE.goal,
    prizeCount: PRIZE.count,
    cycle: { name: CYCLE.name, startsAt: CYCLE.start, endsAt: CYCLE.end },
    weeks,
    weeklyTotals,
    players,
    top: top.map(({ id, name, campus, points, cumulative }) => ({ id, name, campus, points, cumulative })),
  };
}

/**
 * SERVER RULE (claim_seasonal_for, 0028 + 0041): every item whose window is open today; one notification per holiday,
 * once. 0041: also records this season in seasonalCollections for every open item, even one already owned.
 */
function claimSeasonalFor(userId: string, nowMs: number = Date.now()): string[] {
  const d = load();
  d.seasonalUnlocks ??= [];
  backfillCollections(d);
  const have = new Set(d.seasonalUnlocks.filter((x) => x.userId === userId).map((x) => x.itemId));
  const fresh: string[] = [];
  const season = seasonOf(nyDate(nowMs));
  for (const h of activeHolidays(nowMs)) {
    for (const c of seasonalItems(h.id)) addCollection(d, userId, c.id, season, new Date(nowMs).toISOString());
    const items = seasonalItems(h.id).filter((c) => !have.has(c.id));
    if (!items.length) continue;
    for (const c of items) {
      d.seasonalUnlocks.push({ userId, itemId: c.id, at: new Date(nowMs).toISOString() });
      fresh.push(c.id);
    }
    notify(userId, 'seasonal', seasonalNoticeTitle(h),
      'Free in Prize → Wardrobe → Collection while it lasts. Yours to keep in your Collection, wearable every year during the holiday. Tap “About this item” to learn what it celebrates.');
  }
  return fresh.sort();
}

function addCollection(d: Db, userId: string, itemId: string, season: string, at: string): boolean {
  d.seasonalCollections ??= [];
  if (d.seasonalCollections.some((x) => x.userId === userId && x.itemId === itemId && x.season === season)) return false;
  d.seasonalCollections.push({ userId, itemId, season, at });
  return true;
}

/** SERVER RULE (0041 back-fill): every owned seasonal item has a row for the season it was unlocked in. */
function backfillCollections(d: Db): void {
  for (const u of d.seasonalUnlocks ?? []) addCollection(d, u.userId, u.itemId, seasonOf(nyDate(Date.parse(u.at))), u.at);
}

/** SERVER RULE (claim_seasonal_items, 0041): item id → seasons collected, oldest first (owned seasonal items only). */
function seasonsFor(userId: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const x of load().seasonalCollections ?? []) if (x.userId === userId) (out[x.itemId] ??= []).push(x.season);
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}

/**
 * SERVER RULE (clear_closed_seasonal_looks, 0041; runs inside enqueue_weekly_report_if_due at most once per New York
 * day): equipped seasonal items whose window has closed are taken off. Limited and regular items are never touched.
 * Nobody is notified. Returns how many people changed, or null when it already ran today.
 */
function clearClosedSeasonalLooks(nowMs: number = Date.now()): number | null {
  const d = load();
  const day = nyDate(nowMs);
  if (d.seasonalCleanupDay === day) return null;
  d.seasonalCleanupDay = day;
  let n = 0;
  d.users = d.users.map((u) => {
    if (!u.look) return u;
    const look = filterLook(u.look, (id) => !holidayOfItem(id) || wearableNow(id, nowMs));
    if (look === u.look) return u;
    n++;
    return { ...u, look: look && Object.keys(look).length ? look : undefined };
  });
  return n;
}

export async function claimSeasonalItems(): Promise<SeasonalClaim> {
  await delay(60);
  const user = me();
  const before = (load().seasonalCollections ?? []).length;
  const claimed = claimSeasonalFor(user.id);
  if (claimed.length || (load().seasonalCollections ?? []).length !== before) save();
  const today = nyDate();
  return {
    claimed,
    active: SEASONAL.map((h) => ({ h, w: openWindow(h, today) })).filter((x) => x.w).map((x) => ({ holiday: x.h.id, endsOn: x.w![1] })),
    seasons: seasonsFor(user.id),
  };
}

/** SERVER RULE (wrapped_for, 0028): the user's year; ranks + rarity among participants only; staff get staff stats. */
function wrappedFor(user: User): WrappedData {
  const d = load();
  const mine = d.ledger.filter((l) => l.userId === user.id);
  const pos = mine.filter((l) => l.amount > 0);
  const checkins = new Map<string, LedgerEntry>();
  for (const l of pos) if (l.source === 'checkin' && l.refId && !checkins.has(l.refId)) checkins.set(l.refId, l);
  const evs = [...checkins.keys()].map((id) => d.events.find((e) => e.id === id)).filter((e): e is YacEvent => !!e);
  const mode = <T extends string>(vals: T[], prefer?: (a: T) => number): T | null => {
    const n = new Map<T, number>();
    for (const v of vals) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || (prefer ? prefer(a[0]) - prefer(b[0]) : 0) || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  };
  const months = new Map<string, number>();
  for (const l of pos) months.set(monthKey(l.createdAt), (months.get(monthKey(l.createdAt)) ?? 0) + l.amount);
  const best = [...months.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const sumWhere = (f: (l: LedgerEntry) => boolean) => pos.filter(f).reduce((n, l) => n + l.amount, 0);
  const tier = (l: LedgerEntry) => activityById(l.activityId ?? '')?.tier;
  const badges = badgesFor(user.id);
  const earnedIds = badges.filter((b) => b.earned).map((b) => b.id);
  const out: WrappedData = {
    cycleName: CYCLE.name,
    cycleEndsAt: CYCLE.end,
    opensAt: WRAPPED.opensAt,
    preview: Date.now() < Date.parse(WRAPPED.opensAt),
    displayName: user.displayName,
    handle: user.handle,
    campus: user.campus,
    role: user.role,
    avatar: user.avatar,
    look: user.look,
    points: pointsOf(user.id),
    eventsAttended: checkins.size,
    favoriteCampus: mode(evs.map((e) => e.campus), (c) => (c === 'all' ? 1 : 0)),
    favoriteKind: mode(evs.map((e) => e.kind)),
    bestMonth: best ? { month: best[0], points: best[1] } : null,
    badgesEarned: earnedIds.length,
    badgeTotal: BADGES.length,
    earnedBadgeIds: earnedIds,
    bestStreak: streakFor(user.id).best,
    friendsBrought: pos.filter((l) => l.activityId === 'bring_new_alum').length,
    monthWins: [...monthLeaders().values()].filter((m) => m.final && m.user.id === user.id).length,
    mix: {
      event: sumWhere((l) => l.source === 'checkin'),
      digital: sumWhere((l) => l.source === 'submission' && tier(l) === 3),
      photos: sumWhere((l) => l.source === 'submission' && l.activityId === 'event_photos'),
      quests: sumWhere((l) => l.source === 'submission' && (tier(l) ?? 3) < 3 && l.activityId !== 'event_photos'),
      referral: sumWhere((l) => l.source === 'referral'),
      // demo seed rows count as staff-awarded points here
      staff: sumWhere((l) => l.source === 'manual' || l.source === 'seed'),
    },
  };
  if (user.role === 'participant') {
    const parts = d.users.filter((u) => u.role === 'participant');
    const holders = new Map<string, number>();
    withLeadersCached(() => {
      for (const u of parts) for (const b of badgesFor(u.id)) if (b.earned) holders.set(b.id, (holders.get(b.id) ?? 0) + 1);
    });
    const rare = earnedIds
      .map((id, i) => ({ id, i, n: holders.get(id) ?? 0 }))
      .sort((a, b) => a.n - b.n || b.i - a.i)[0];
    out.rarestBadge = rare ? { id: rare.id, holders: rare.n, pct: Math.max(1, Math.ceil((100 * Math.max(rare.n, 1)) / Math.max(parts.length, 1))) } : null;
    const overall = rankedParticipants();
    const campus = rankedParticipants(user.campus);
    out.rankOverall = overall.find((r) => r.userId === user.id)?.rank ?? overall.length;
    out.rankCampus = campus.find((r) => r.userId === user.id)?.rank ?? campus.length;
    out.participants = overall.length;
    out.campusParticipants = campus.length;
    out.topPctOverall = Math.max(1, Math.ceil((100 * out.rankOverall) / Math.max(1, overall.length)));
    out.topPctCampus = Math.max(1, Math.ceil((100 * out.rankCampus) / Math.max(1, campus.length)));
  } else {
    const start = Date.parse(CYCLE.start);
    const end = Date.parse(CYCLE.end);
    const hosted = d.events.filter((e) => d.eventCreators[e.id] === user.id);
    const sb = staffBadgesFor(user.id).filter((b) => b.earned);
    out.staff = {
      reviews: d.submissions.filter((x) => x.reviewerId === user.id && x.status !== 'pending').length,
      eventsHosted: hosted.length,
      checkinsAtHosted: hosted.reduce((n, e) => n + e.attendeeCount, 0),
      announcements: Object.values(d.announcementSenders).filter((id) => id === user.id).length,
      heroCrowns: d.heroReigns.filter((r) => r.userId === user.id && Date.parse(r.crownedAt) >= start && Date.parse(r.crownedAt) <= end).length,
      councilBadges: sb.length,
      councilBadgeIds: sb.map((b) => b.id),
    };
  }
  return out;
}

/** SERVER RULE (my_wrapped, 0028): 'not_open' before WRAPPED.opensAt except for YACquest Chairs (preview). */
export async function myWrapped(): Promise<WrappedData> {
  await delay(200);
  const user = me();
  if (!wrappedWindow(Date.now()).open && user.role !== 'chair' && !WRAPPED.mockAlwaysOpen) {
    const at = new Date(WRAPPED.opensAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/New_York' });
    fail('not_open', `Your YACquest Wrapped opens on ${at}. Keep questing!`);
  }
  return wrappedFor(user);
}

/** SERVER RULE (queue_wrapped_notifications, 0028): once per cycle, inside the wrap-up window; everyone; email if opted in. */
function queueWrappedNotifications(nowMs: number = Date.now()): number {
  const w = wrappedWindow(nowMs);
  if (!w.wrapUp) return 0;
  const d = load();
  d.wrappedSends ??= {};
  if (d.wrappedSends[CYCLE.name]) return 0;
  let n = 0;
  let mailed = 0;
  const badgeCount = new Map<string, number>();
  withLeadersCached(() => d.users.forEach((u) => badgeCount.set(u.id, badgesFor(u.id).filter((b) => b.earned).length)));
  for (const u of d.users) {
    const events = new Set(d.ledger.filter((l) => l.userId === u.id && l.source === 'checkin' && l.amount > 0).map((l) => l.refId)).size;
    const badges = badgeCount.get(u.id) ?? 0;
    const pts = pointsOf(u.id);
    const teaser = `${pts} ${pts === 1 ? 'point' : 'points'} · ${events} ${events === 1 ? 'event' : 'events'} · ${badges} ${badges === 1 ? 'badge' : 'badges'}`;
    notify(u.id, 'wrapped', 'Your YACquest Wrapped is here! 🎁',
      `Your ${CYCLE.name} in YACquest: ${teaser}. Open Wrapped from Home to see your best month, rarest badge, your YAC personality and a card to share.`);
    n++;
    if (emailPrefsOf(u).wrapped && u.email) {
      const link = 'https://ncssmyac.github.io/YACquest/#/wrapped';
      // 0039: "Yearly Wrapped"; no emoji in the subject (the in-app title above keeps it)
      if (enqueueEmail('wrapped', [u.email], 'Your YACquest Wrapped is here',
        `Your YACquest Wrapped is here!\n\nYour ${CYCLE.name} in a nutshell: ${teaser}.\n\nSee the whole story and a card to share: ${link}`,
        emailHtml('Your YACquest Wrapped is here', `<p>Your ${esc(CYCLE.name)} in a nutshell: <b>${esc(teaser)}</b>.</p><p><a href="${link}">Open my Wrapped 🎁</a></p>`),
        `wrapped:${CYCLE.name}:${u.id}`)) mailed++;
    }
  }
  d.wrappedSends[CYCLE.name] = { sentAt: new Date(nowMs).toISOString(), notified: n, emailed: mailed };
  logAction('wrapped_sent', undefined, { cycle: CYCLE.name, notified: n, emailed: mailed }, null);
  save();
  return n;
}

const EOY_ITEMS: EoyItemId[] = ['ledger_backup', 'confirm_winners', 'deliver_gift_cards', 'thank_you', 'reset'];

/** SERVER RULE (eoy_checklist, 0028): staff only. */
export async function eoyChecklist(): Promise<EoyChecklist> {
  await delay(80);
  requireRole('admin', 'chair');
  const d = load();
  const w = wrappedWindow(Date.now());
  const sent = d.wrappedSends?.[CYCLE.name];
  return {
    cycleName: CYCLE.name,
    opensAt: WRAPPED.opensAt,
    endsAt: CYCLE.end,
    windowEndsAt: new Date(w.wrapUpEndsAt).toISOString(),
    inWindow: w.wrapUp,
    cycleEnded: Date.now() >= Date.parse(CYCLE.end),
    fulfillBy: PRIZE.fulfillBy,
    wrapped: sent ? { ...sent } : null,
    items: EOY_ITEMS.map((id) => {
      const x = d.eoy?.[id];
      return { id, done: !!x?.done, doneAt: x?.done ? x.at ?? null : null, doneBy: x?.done && x.by ? nameOf(x.by) : null };
    }),
  };
}

/** SERVER RULE (set_eoy_item, 0028): staff; 'reset' = YACquest Chair, only after the cycle ends; 'wrapped_sent' is automatic. */
export async function setEoyItem(item: EoyItemId | 'wrapped_sent', done: boolean): Promise<void> {
  await delay(80);
  const u = requireRole('admin', 'chair');
  if (item === 'wrapped_sent') fail('auto', 'That one ticks itself when Wrapped goes out.');
  if (!EOY_ITEMS.includes(item as EoyItemId)) fail('unknown', 'That isn’t on the checklist.');
  if (item === 'reset') {
    if (u.role !== 'chair') fail('forbidden', 'Only a YACquest Chair can tick the reset.');
    if (Date.now() < Date.parse(CYCLE.end)) fail('too_early', 'Reset only after the cycle ends.');
  }
  const d = load();
  d.eoy ??= {};
  d.eoy[item as EoyItemId] = done ? { done: true, by: u.id, at: now() } : { done: false };
  logAction(done ? 'eoy_item_checked' : 'eoy_item_unchecked', undefined, { item, cycle: CYCLE.name });
  save();
}

// ───────────────────────────── 0030: in-app event feedback survey ─────────────────────────────

const hasCheckIn = (userId: string, eventId: string) =>
  load().ledger.some((l) => l.userId === userId && l.source === 'checkin' && l.refId === eventId);

/** SERVER RULE (my_survey_status, 0030): any signed-in user, about themselves. */
export async function mySurveyStatus(eventId: string): Promise<EventSurveyStatus> {
  await delay(80);
  const user = me();
  const d = load();
  const e = d.events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  const checkedIn = hasCheckIn(user.id, e.id);
  const done = (d.surveys ?? []).some((s) => s.eventId === e.id && s.userId === user.id);
  return {
    eventId: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, checkedIn, done,
    closesAt: new Date(surveyClosesAt(e.endsAt)).toISOString(),
    open: checkedIn && !done && surveyWindowOpen(e.endsAt, Date.now()),
    points: SURVEY_POINTS,
  };
}

/**
 * SERVER RULE (submit_event_survey, 0030): only people who checked in, from check-in until 14 days after the
 * event ends, once per event. Rating 1–5 + favorite part required; lengths limited. Saves the answer and
 * awards Tier 3 points together (ledger source 'survey', ref = event id). NOT counted toward the digital cap.
 */
export async function submitEventSurvey(input: EventSurveyInput): Promise<{ points: number }> {
  await delay();
  const user = me();
  const d = load();
  const e = d.events.find((x) => x.id === input.eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  if (!hasCheckIn(user.id, e.id)) fail('not_attended', 'Only people who checked in to this event can rate it.');
  if (!surveyWindowOpen(e.endsAt, Date.now())) fail('closed', 'This survey closed 14 days after the event. Thanks anyway!');
  const err = surveyError({ rating: input.rating, favorite: input.favorite, leastFavorite: input.leastFavorite, comments: input.comments });
  if (err) fail(err.code, err.message);
  const surveys = (d.surveys ??= []);
  if (surveys.some((s) => s.eventId === e.id && s.userId === user.id)) fail('duplicate', 'You already rated this event. Thanks!');
  const at = now();
  surveys.push({
    id: nextId('srv'), eventId: e.id, userId: user.id, rating: input.rating,
    favorite: cleanSurveyText(input.favorite).slice(0, SURVEY_LIMITS.favorite),
    leastFavorite: cleanSurveyText(input.leastFavorite).slice(0, SURVEY_LIMITS.leastFavorite),
    comments: cleanSurveyText(input.comments).slice(0, SURVEY_LIMITS.comments),
    anonymous: !!input.anonymous, createdAt: at,
  });
  addLedger({ userId: user.id, amount: SURVEY_POINTS, source: 'survey', activityId: 'event_survey', refId: e.id, reason: `Event feedback survey: ${e.title}` }, at);
  save();
  return { points: SURVEY_POINTS };
}

/** Staff view of one event's answers. Anonymous answers never carry a name, campus or id. */
function surveyRowsFor(eventId: string): EventSurveyResults['rows'] {
  const d = load();
  return (d.surveys ?? [])
    .filter((s) => s.eventId === eventId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => {
      const u = s.anonymous ? undefined : d.users.find((x) => x.id === s.userId);
      return {
        name: s.anonymous ? null : (u?.displayName ?? 'Former player'), ...(u ? { campus: u.campus } : {}), anonymous: s.anonymous,
        rating: s.rating, favorite: s.favorite, leastFavorite: s.leastFavorite, comments: s.comments, createdAt: s.createdAt,
      };
    });
}

/** SERVER RULE (admin_event_survey, 0030): admins + YACquest Chairs only. */
export async function adminEventSurvey(eventId: string): Promise<EventSurveyResults> {
  await delay();
  requireRole('admin', 'chair');
  const d = load();
  const e = d.events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  const rows = surveyRowsFor(e.id);
  const distribution = [1, 2, 3, 4, 5].map((n) => rows.filter((r) => r.rating === n).length);
  const came = new Set(d.ledger.filter((l) => l.source === 'checkin' && l.refId === e.id && l.amount > 0).map((l) => l.userId)).size;
  return {
    eventId: e.id, title: e.title, startsAt: e.startsAt,
    attendees: Math.max(e.attendeeCount, came),
    responses: rows.length,
    average: rows.length ? Math.round((rows.reduce((n, r) => n + r.rating, 0) / rows.length) * 10) / 10 : null,
    distribution, rows,
  };
}

// ───────────────────────────── 0034: quick start (email confirmation) ─────────────────────────────

const randomHex = (n: number) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

/** SERVER RULE (queue_verification_email, 0034): one single-use link, 7 days, through the email outbox. */
function queueVerification(user: User, reason: 'signup' | 'resend'): string | null {
  const d = load();
  if (isVerified(user)) return null;
  d.verifyTokens ??= [];
  const token = randomHex(48);
  const at = now();
  d.verifyTokens.push({ token, userId: user.id, email: user.email.toLowerCase(), reason, createdAt: at, expiresAt: new Date(Date.now() + VERIFY.linkDays * 86_400_000).toISOString() });
  const url = `${APP_URL}#/verify?t=${token}`;
  const first = user.displayName.trim().split(/\s+/)[0] || 'there';
  const text = `Hi ${first},\n\nWelcome to YACquest! You can already check in, earn points and play. Tap the link below to confirm this is your email. Confirming lets you hold a prize spot and get YACquest emails.\n\nConfirm my email: ${url}\n\nThe link works for 7 days. If you didn't sign up for YACquest, you can ignore this email.\n\n—\nYACquest · NCSSM Young Alumni Council`;
  const html = emailHtml('Confirm your YACquest email', `<p>Hi ${esc(first)},</p><p>Welcome to YACquest! You can already check in, earn points and play. Tap the button to confirm this is your email. Confirming lets you hold a prize spot and get YACquest emails.</p><p><a href="${esc(url)}">Confirm my email</a></p><p>The link works for 7 days.</p>`);
  enqueueEmail('verify_email', [user.email.toLowerCase()], 'Confirm your YACquest email', text, html, `verify:${token}`);
  return token;
}

/** SERVER RULE (verify_email_token, 0034): token only (works logged out); single use; 7 days. */
export async function verifyEmail(token: string): Promise<{ status: 'verified' | 'already' }> {
  await delay(250);
  const d = load();
  const t = (d.verifyTokens ?? []).find((x) => x.token === token.trim().toLowerCase());
  if (!/^[0-9a-f]{32,128}$/i.test(token.trim())) return fail('invalid', 'That confirmation link isn’t complete. Open the newest email from YACquest and tap the button again.');
  if (!t) return fail('invalid', 'That confirmation link isn’t valid. Open the newest email from YACquest, or send a new link from the app.');
  if (t.usedAt) return fail('used', 'This link was already used, so your email is confirmed. You’re all set!');
  if (Date.now() > new Date(t.expiresAt).getTime()) return fail('expired', 'This link expired (links work for 7 days). Log in and tap “Resend email” in the red bar at the top for a new one.');
  const u = d.users.find((x) => x.id === t.userId);
  if (!u || u.email.toLowerCase() !== t.email) return fail('invalid', 'This link was sent to a different email address. Log in and tap “Resend email” in the red bar at the top for a new one.');
  t.usedAt = now();
  if (isVerified(u)) {
    save();
    return { status: 'already' };
  }
  u.emailVerified = true;
  u.emailVerifiedAt = now();
  // SERVER RULE (0040 trigger on profiles.email_verified_at): a pre-approved participant becomes an admin
  promotePreapproved(u);
  notify(u.id, 'announcement', 'Email confirmed ✓', 'Your points are locked in and you’re eligible for a prize spot. Thanks!');
  refreshPrizeRace();
  save();
  return { status: 'verified' };
}

/** SERVER RULE (resend_verification_email, 0034): 3 per hour. */
export async function resendVerification(): Promise<{ sentTo: string; resendsLeft: number }> {
  await delay(200);
  const user = me();
  if (isVerified(user)) return fail('already_verified', 'Your email is already confirmed.');
  const hourAgo = Date.now() - 3_600_000;
  const used = (load().verifyTokens ?? []).filter((x) => x.userId === user.id && x.reason === 'resend' && new Date(x.createdAt).getTime() > hourAgo).length;
  if (used >= VERIFY.resendsPerHour) return fail('rate_limit', `You can resend ${VERIFY.resendsPerHour} times an hour. Check Spam or Promotions, or try again a bit later.`);
  queueVerification(user, 'resend');
  save();
  return { sentTo: user.email.toLowerCase(), resendsLeft: Math.max(0, VERIFY.resendsPerHour - used - 1) };
}

/** Admin → Stats: confirmed-email share among participants. */
export async function adminVerificationStats(): Promise<{ participants: number; verified: number } | null> {
  await delay(60);
  requireRole('admin', 'chair');
  const ps = load().users.filter((u) => u.role === 'participant');
  return { participants: ps.length, verified: ps.filter((u) => isVerified(u)).length };
}

// ───────────────────────────── 0034: campaigns + promo ─────────────────────────────

export async function listRewardCampaigns(): Promise<RewardCampaign[]> {
  await delay(40);
  me();
  return campaignsOf().map((c) => ({ ...c }));
}

/** SERVER RULE (save_reward_campaign, 0034): staff; one campaign per outfit set; logged. */
export async function saveRewardCampaign(input: Omit<RewardCampaign, 'id' | 'updatedAt'> & { id?: string }): Promise<RewardCampaign> {
  await delay(120);
  const admin = requireRole('admin', 'chair');
  const d = load();
  const list = campaignsOf(d);
  const id = (input.id?.trim() || campaignSlug(input.name)).toLowerCase();
  const err = campaignInputError(input, list, id);
  if (err) fail(/name/i.test(err) ? 'name' : /outfit/i.test(err) ? 'outfitSet' : /Pass/.test(err) ? 'passName' : /Emoji/.test(err) ? 'emoji' : /message/i.test(err) ? 'message' : 'itemLabel', err);
  const emoji = input.emoji.trim() || '🎁';
  const c: RewardCampaign = {
    id,
    name: input.name.trim(),
    itemLabel: input.itemLabel.trim() || 'free coffee',
    passName: input.passName.trim() || 'Coffee Pass',
    emoji,
    outfitSet: input.outfitSet,
    message: input.message.trim() || `First quest: meet us at {venue}! The first {limit} people to meet us get {item} on us ${emoji}`,
    updatedAt: now(),
  };
  d.campaigns = [...list.filter((x) => x.id !== id), c];
  logAction('reward_campaign_saved', undefined, { name: c.name, outfitSet: c.outfitSet }, admin);
  save();
  return c;
}

export async function deleteRewardCampaign(id: string): Promise<void> {
  await delay(80);
  const admin = requireRole('admin', 'chair');
  const d = load();
  const c = campaignsOf(d).find((x) => x.id === id);
  if (!c) return fail('not_found', 'That campaign wasn’t found.');
  if (Object.values(d.eventRewards ?? {}).some((r) => r.outfitSet === c.outfitSet)) return fail('in_use', 'Events use this campaign, so it can’t be deleted.');
  d.campaigns = campaignsOf(d).filter((x) => x.id !== id);
  logAction('reward_campaign_deleted', undefined, { name: c.name }, admin);
  save();
}

/** SERVER RULE (reward_teaser, 0034): anon OK; series whose next event starts within 14 days. No venue, no secret, no counts. */
export async function rewardTeaser(): Promise<RewardTeaser[]> {
  await delay(60);
  const d = load();
  const t = Date.now();
  const evs = d.events.filter((e) => inActiveCycle(d, e.id) && d.eventRewards?.[e.id] && new Date(e.endsAt).getTime() > t);
  const sets = [...new Set(evs.map((e) => d.eventRewards![e.id].outfitSet))];
  return sets
    .map((set) => {
      const list = evs.filter((e) => d.eventRewards![e.id].outfitSet === set).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      return { outfitSet: set, name: list[0].title.split(/\s+@\s+/)[0], emoji: campaignOfSet(set)?.emoji ?? '🎁', startsAt: list[0].startsAt, events: list.map((e) => ({ campus: e.campus, startsAt: e.startsAt })) };
    })
    .filter((x) => new Date(x.startsAt).getTime() <= t + PROMO.teaserDays * 86_400_000)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** SERVER RULE (reward_scoreboard, 0034): the live series (3 days before → 1 day after); participants' check-ins per campus. */
export async function rewardScoreboard(): Promise<RewardScoreboard | null> {
  await delay(60);
  me();
  const d = load();
  const t = Date.now();
  const evs = d.events.filter((e) => inActiveCycle(d, e.id) && d.eventRewards?.[e.id]);
  const sets = [...new Set(evs.map((e) => d.eventRewards![e.id].outfitSet))]
    .map((set) => {
      const list = evs.filter((e) => d.eventRewards![e.id].outfitSet === set).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const last = list.map((e) => e.endsAt).sort().slice(-1)[0];
      return { set, list, first: list[0].startsAt, last };
    })
    .filter((x) => seriesWindowOpen(x.first, x.last, t))
    .sort((a, b) => a.first.localeCompare(b.first));
  const s = sets[0];
  if (!s) return null;
  const ids = new Set(s.list.map((e) => e.id));
  const counts = new Map<CampusId, number>();
  for (const l of d.ledger) {
    if (l.source !== 'checkin' || !ids.has(l.refId ?? '')) continue;
    const u = d.users.find((x) => x.id === l.userId);
    if (!u || u.role !== 'participant') continue;
    counts.set(u.campus, (counts.get(u.campus) ?? 0) + 1);
  }
  const c = campaignOfSet(s.set);
  return {
    outfitSet: s.set, name: s.list[0].title.split(/\s+@\s+/)[0], ...(c ? { campaign: c.name } : {}), emoji: c?.emoji ?? '🎁',
    startsAt: s.first, endsAt: s.last, events: s.list.length,
    campuses: CAMPUSES.map((x) => ({ campus: x.id, count: counts.get(x.id) ?? 0 })),
  };
}

/** SERVER RULE (admin_event_recap, 0034): staff; counts + the first 12 characters to check in (never names). */
export async function adminEventRecap(eventId: string): Promise<EventRecap> {
  await delay(80);
  requireRole('admin', 'chair');
  const d = load();
  const e = d.events.find((x) => x.id === eventId);
  if (!e) return fail('not_found', 'That event no longer exists.');
  const r = d.eventRewards?.[e.id];
  const c = r ? campaignOfSet(r.outfitSet) : undefined;
  const rows = d.ledger.filter((l) => l.source === 'checkin' && l.refId === e.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const venue = r && r.venue !== 'TBD' ? r.venue : e.location.trim() && e.location.trim().toUpperCase() !== 'TBD' ? e.location : e.campus === 'all' ? 'YAC' : CAMPUSES.find((x) => x.id === e.campus)!.name;
  return {
    eventId: e.id, title: e.title, location: e.location, venue, campus: e.campus, startsAt: e.startsAt, endsAt: e.endsAt,
    attendees: Math.max(rows.length, e.attendeeCount),
    ...(r ? { reward: { itemLabel: r.itemLabel, limit: r.limit, outfitSet: r.outfitSet, given: (d.rewardPasses ?? []).filter((p) => p.eventId === e.id).length, passName: c?.passName ?? 'Coffee Pass', emoji: c?.emoji ?? '☕', ...(c ? { campaign: c.name } : {}) } } : {}),
    characters: rows.slice(0, 12).flatMap((l) => {
      const u = d.users.find((x) => x.id === l.userId);
      return u ? [{ avatar: u.avatar, look: u.look }] : [];
    }),
  };
}
