/**
 * Compact Collection (Wardrobe → ⭐ Collection): which section each holiday / limited outfit goes in, by date
 * (America/New_York calendar days). Pure; unit tested in src/__tests__/collectionBuckets.test.ts.
 *
 *   now   "Open now"                    window open today (soonest-closing first), expanded
 *   soon  "Opening soon"                next window opens within SOON_DAYS (soonest first), expanded
 *   later "Coming later this year"      next window opens later this season, collapsed
 *   past  "Past · returns next year"    this season's window already closed (or no date known), collapsed
 *
 * A "season" runs Jul 1 → Jun 30, so the winter windows that cross New Year (Kwanzaa, Three Kings Day,
 * Lunar New Year: Dec 1 → Feb 20) stay in one season, and in spring everything that already happened is "past".
 */
import type { SeasonalHoliday } from '../config';
import { daysLeft, nextWindow, nyDate, openWindow, shortDate } from './seasonal';
import type { CollectionGroup } from './collection';

export type Bucket = 'now' | 'soon' | 'later' | 'past';
export const BUCKETS: readonly Bucket[] = ['now', 'soon', 'later', 'past'];
/** "Opening soon" = opens within this many days (inclusive). */
export const SOON_DAYS = 30;

export const BUCKET_TITLES: Record<Bucket, string> = {
  now: 'Open now',
  soon: 'Opening soon',
  later: 'Coming later this year',
  past: 'Past · returns next year',
};

export interface BucketInfo {
  bucket: Bucket;
  /** now: the open window · soon/later: the next one · past: the next one if known, else null. */
  window: [string, string] | null;
  /** now: days left counting today (1 = last day) · soon/later: days until it opens · past: 0. */
  days: number;
}

/** Days from `from` to `to` ('YYYY-MM-DD'). */
export const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** First day of the NEXT season after `date`: Jul 1. '2026-12-10' → '2027-07-01'; '2027-03-15' → '2027-07-01'; '2027-07-01' → '2028-07-01'. */
export function seasonEnd(date: string): string {
  const y = Number(date.slice(0, 4));
  return date.slice(5) >= '07-01' ? `${y + 1}-07-01` : `${y}-07-01`;
}

export function holidayBucket(h: SeasonalHoliday, at: Date | number = Date.now()): BucketInfo {
  const today = nyDate(at);
  const open = openWindow(h, today);
  if (open) return { bucket: 'now', window: open, days: daysLeft(open[1], at) };
  const next = nextWindow(h, today);
  if (next) {
    const days = dayDiff(today, next[0]);
    if (days <= SOON_DAYS) return { bucket: 'soon', window: next, days };
    if (next[0] < seasonEnd(today)) return { bucket: 'later', window: next, days };
  }
  return { bucket: 'past', window: next, days: 0 };
}

/** What the Wardrobe knows about limited reward series (reward_scoreboard + reward_teaser). */
export interface SeriesTiming {
  /** The live series: 3 days before its first event → 1 day after its last. */
  live?: { outfitSet: string; endsAt: string } | null;
  /** Teased series (first event within 14 days). Before that a series is a secret, so it stays "past". */
  upcoming?: readonly { outfitSet: string; startsAt: string }[] | null;
}

export function eventBucket(outfitSet: string, timing: SeriesTiming, at: Date | number = Date.now()): BucketInfo {
  const today = nyDate(at);
  if (timing.live?.outfitSet === outfitSet) {
    const end = nyDate(Date.parse(timing.live.endsAt));
    return { bucket: 'now', window: [today, end], days: daysLeft(end, at) };
  }
  const up = (timing.upcoming ?? []).filter((t) => t.outfitSet === outfitSet).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  if (up) {
    const start = nyDate(Date.parse(up.startsAt));
    const days = Math.max(0, dayDiff(today, start));
    return { bucket: days === 0 ? 'now' : 'soon', window: [start, start], days: days === 0 ? 1 : days };
  }
  return { bucket: 'past', window: null, days: 0 };
}

/** "Last day!" · "Closes tomorrow" · "Closes in 21 days" / "Opens tomorrow" · "Opens in 11 days" / "Opens Oct 5". */
export function bucketChip(info: BucketInfo): string {
  if (info.bucket === 'now') return info.days <= 1 ? 'Last day!' : info.days === 2 ? 'Closes tomorrow' : `Closes in ${info.days} days`;
  if (info.bucket === 'soon') return info.days <= 1 ? 'Opens tomorrow' : `Opens in ${info.days} days`;
  if (info.bucket === 'later' && info.window) return `Opens ${shortDate(info.window[0])}`;
  return '';
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Compact row line: "Dec 1 – Jan 8" (open / soon / later) or "Returns October" (past; "Returns next year" when unknown). */
export function rowWhen(info: BucketInfo, kind: 'event' | 'seasonal' = 'seasonal'): string {
  if (info.bucket === 'past') {
    if (kind === 'event') return 'Event exclusive';
    return info.window ? `Returns ${MONTHS_LONG[Number(info.window[0].slice(5, 7)) - 1]}` : 'Returns next year';
  }
  if (!info.window) return '';
  const [a, b] = info.window;
  return a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`;
}

export interface CollectionEntry {
  group: CollectionGroup;
  info: BucketInfo;
}

export type CollectionSections = Record<Bucket, CollectionEntry[]>;

/**
 * Splits the Collection into the four sections, each in relevance order:
 * now (soonest-closing first, live events first on ties) · soon (soonest first) · later (by opening date) ·
 * past (by when it returns; unknown last).
 */
export function bucketCollection(groups: readonly CollectionGroup[], timing: SeriesTiming, at: Date | number = Date.now()): CollectionSections {
  const out: CollectionSections = { now: [], soon: [], later: [], past: [] };
  for (const g of groups) {
    const info = g.kind === 'event' ? eventBucket(g.set?.id ?? '', timing, at) : g.holiday ? holidayBucket(g.holiday, at) : { bucket: 'past' as const, window: null, days: 0 };
    out[info.bucket].push({ group: g, info });
  }
  const start = (e: CollectionEntry) => e.info.window?.[0] ?? '9999';
  const end = (e: CollectionEntry) => e.info.window?.[1] ?? '9999';
  const kind = (e: CollectionEntry) => (e.group.kind === 'event' ? 0 : 1);
  const name = (a: CollectionEntry, b: CollectionEntry) => a.group.title.localeCompare(b.group.title);
  out.now.sort((a, b) => a.info.days - b.info.days || kind(a) - kind(b) || end(a).localeCompare(end(b)) || name(a, b));
  out.soon.sort((a, b) => a.info.days - b.info.days || end(a).localeCompare(end(b)) || name(a, b));
  out.later.sort((a, b) => start(a).localeCompare(start(b)) || end(a).localeCompare(end(b)) || name(a, b));
  out.past.sort((a, b) => start(a).localeCompare(start(b)) || kind(a) - kind(b) || name(a, b));
  return out;
}

/** The section a group key ('seasonal:diwali' / 'event:latte_night_scholar') is in, or null. */
export function bucketOf(sections: CollectionSections, key: string): Bucket | null {
  return BUCKETS.find((b) => sections[b].some((e) => e.group.key === key)) ?? null;
}

// ───────────── open / closed sections (per browser session) ─────────────

export interface CollectionUiState {
  /** Which sections are expanded. */
  open: Record<Bucket, boolean>;
  /** The one holiday row expanded in a collapsed-style section (accordion), or null. */
  row: string | null;
}

export const DEFAULT_UI: CollectionUiState = { open: { now: true, soon: true, later: false, past: false }, row: null };
export const UI_KEY = 'yacquest-collection-ui';

type MiniStorage = Pick<Storage, 'getItem' | 'setItem'>;
const session = (): MiniStorage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

/** Reads the remembered state (sessionStorage; anything odd → defaults). */
export function readUi(store: MiniStorage | null = session()): CollectionUiState {
  try {
    const raw = store?.getItem(UI_KEY);
    if (!raw) return { open: { ...DEFAULT_UI.open }, row: null };
    const v = JSON.parse(raw) as Partial<CollectionUiState>;
    const open = { ...DEFAULT_UI.open };
    for (const b of BUCKETS) if (typeof v.open?.[b] === 'boolean') open[b] = v.open[b];
    return { open, row: typeof v.row === 'string' ? v.row : null };
  } catch {
    return { open: { ...DEFAULT_UI.open }, row: null };
  }
}

export function writeUi(state: CollectionUiState, store: MiniStorage | null = session()): void {
  try {
    store?.setItem(UI_KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota: just don't remember */
  }
}

/**
 * Deep link / NEW item → the state to show it: its section opened and its row expanded. Groups in "Open now"
 * are always shown in full, so only the section is opened for them.
 */
export function focusUi(state: CollectionUiState, sections: CollectionSections, key: string | null | undefined): CollectionUiState {
  if (!key) return state;
  const b = bucketOf(sections, key);
  if (!b) return state;
  return { open: { ...state.open, [b]: true }, row: b === 'now' ? state.row : key };
}

/** Deep-link key from the URL: ?holiday=diwali → 'seasonal:diwali'; ?set=latte_night_scholar → 'event:latte_night_scholar'. */
export function focusKey(params: { get(name: string): string | null }): string | null {
  const h = params.get('holiday');
  if (h && /^[a-z0-9_]{1,40}$/.test(h)) return `seasonal:${h}`;
  const s = params.get('set');
  if (s && /^[a-z0-9_]{1,40}$/.test(s)) return `event:${s}`;
  return null;
}
