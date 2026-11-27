/** Compact Collection: now / soon / later / past buckets (America/New_York days), ordering, labels, session state. */
import { describe, expect, it } from 'vitest';
import { SEASONAL } from '../config';
import { collectionGroups } from '../lib/collection';
import {
  DEFAULT_UI, UI_KEY, bucketChip, bucketCollection, dayDiff, eventBucket, focusKey, focusUi, holidayBucket, readUi, rowWhen, seasonEnd, writeUi,
} from '../lib/collectionBuckets';
import { holidayById, holidayFromNotice, seasonalNoticeTitle } from '../lib/seasonal';

/** Noon in New York on a date (EST/EDT handled by the offset-free local parse below). */
const ny = (date: string, time = '12:00') => {
  // pick the right offset for the date (EDT Mar–Nov, EST otherwise) by trying both
  for (const off of ['-05:00', '-04:00']) {
    const t = Date.parse(`${date}T${time}:00${off}`);
    const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
    if (s.replace(',', '') === `${date} ${time}`) return t;
  }
  throw new Error(`bad date ${date}`);
};
const H = (id: string) => holidayById(id)!;
const ids = (list: { group: { key: string } }[]) => list.map((e) => e.group.key.replace(/^\w+:/, ''));
const sections = (date: string, timing = {}) => bucketCollection(collectionGroups(new Set(), [], ny(date)), timing, ny(date));

describe('helpers', () => {
  it('season runs Jul 1 → Jun 30', () => {
    expect(seasonEnd('2026-12-10')).toBe('2027-07-01');
    expect(seasonEnd('2027-03-15')).toBe('2027-07-01');
    expect(seasonEnd('2027-06-30')).toBe('2027-07-01');
    expect(seasonEnd('2027-07-01')).toBe('2028-07-01');
    expect(dayDiff('2026-11-20', '2026-12-01')).toBe(11);
  });
});

describe('Dec 10, 2026 — winter open', () => {
  const s = sections('2026-12-10');
  it('every winter holiday is open, soonest-closing first', () => {
    expect(ids(s.now)).toEqual(['christmas', 'hanukkah', 'winter_solstice', 'new_year', 'kwanzaa', 'three_kings_day', 'lunar_new_year']);
    expect(s.now.find((e) => e.group.key === 'seasonal:hanukkah')!.info.days).toBe(22);
    expect(bucketChip(s.now[0].info)).toBe('Closes in 22 days');
    expect(rowWhen(s.now.find((e) => e.group.key === 'seasonal:kwanzaa')!.info)).toBe('Dec 1 – Jan 8');
  });
  it('fall holidays are past; nothing soon or later', () => {
    expect(ids(s.past).sort()).toEqual(['dia_de_muertos', 'diwali', 'heritage_month', 'indigenous_peoples_day', 'latte_night_scholar', 'thanksgiving'].sort());
    expect(s.soon).toEqual([]);
    expect(s.later).toEqual([]);
    expect(rowWhen(s.past.find((e) => e.group.key === 'seasonal:diwali')!.info)).toBe('Returns October');
  });
});

describe('Nov 20, 2026 — fall open, winter opening soon', () => {
  const s = sections('2026-11-20');
  it('open now: the November holidays (close Nov 30 → 11 days)', () => {
    expect(ids(s.now).sort()).toEqual(['diwali', 'heritage_month', 'thanksgiving']);
    expect(bucketChip(s.now[0].info)).toBe('Closes in 11 days');
  });
  it('opening soon: Hanukkah (Nov 30) first, then the Dec 1 windows, the one ending first first', () => {
    expect(ids(s.soon)).toEqual(['hanukkah', 'christmas', 'winter_solstice', 'new_year', 'kwanzaa', 'three_kings_day', 'lunar_new_year']);
    expect(bucketChip(s.soon[0].info)).toBe('Opens in 10 days');
    expect(bucketChip(s.soon[1].info)).toBe('Opens in 11 days');
  });
  it('past: Indigenous Peoples’ Day and Día de los Muertos (+ the limited outfit when no series is live)', () => {
    expect(ids(s.past)).toEqual(['indigenous_peoples_day', 'dia_de_muertos', 'latte_night_scholar']);
  });
});

describe('Mar 15, 2027 — everything this season is past', () => {
  const s = sections('2027-03-15');
  it('all past, in the order they return', () => {
    expect(s.now).toEqual([]);
    expect(s.soon).toEqual([]);
    expect(s.later).toEqual([]);
    expect(ids(s.past).slice(0, 3)).toEqual(['indigenous_peoples_day', 'diwali', 'dia_de_muertos']);
    expect(s.past).toHaveLength(SEASONAL.length + 1);
    expect(rowWhen(s.past[0].info)).toBe('Returns October');
    expect(rowWhen(s.past.find((e) => e.group.key === 'seasonal:lunar_new_year')!.info)).toBe('Returns December');
  });
});

describe('later this year (summer → fall)', () => {
  it('Aug 20, 2027: fall holidays are "later", with their opening date', () => {
    const b = holidayBucket(H('indigenous_peoples_day'), ny('2027-08-20'));
    expect(b).toMatchObject({ bucket: 'later', window: ['2027-10-04', '2027-10-18'], days: 45 });
    expect(bucketChip(b)).toBe('Opens Oct 4');
    expect(rowWhen(b)).toBe('Oct 4 – Oct 18');
    expect(holidayBucket(H('lunar_new_year'), ny('2027-08-20')).bucket).toBe('later');
  });
  it('Jun 30 → past, Jul 1 → later (season boundary)', () => {
    expect(holidayBucket(H('diwali'), ny('2027-06-30')).bucket).toBe('past');
    expect(holidayBucket(H('diwali'), ny('2027-07-01')).bucket).toBe('later');
  });
});

describe('year wrap (Dec → Jan windows)', () => {
  it('Kwanzaa: open through Jan 8 (last day), past on Jan 9', () => {
    const last = holidayBucket(H('kwanzaa'), ny('2027-01-08'));
    expect(last).toMatchObject({ bucket: 'now', days: 1, window: ['2026-12-01', '2027-01-08'] });
    expect(bucketChip(last)).toBe('Last day!');
    expect(bucketChip(holidayBucket(H('kwanzaa'), ny('2027-01-07')))).toBe('Closes tomorrow');
    const after = holidayBucket(H('kwanzaa'), ny('2027-01-09'));
    expect(after.bucket).toBe('past');
    expect(rowWhen(after)).toBe('Returns December');
  });
  it('Three Kings Day (windows keyed by the year they end): open Dec 1 2026 → Jan 13 2027', () => {
    expect(holidayBucket(H('three_kings_day'), ny('2026-12-01')).bucket).toBe('now');
    expect(holidayBucket(H('three_kings_day'), ny('2027-01-13'))).toMatchObject({ bucket: 'now', days: 1 });
    expect(holidayBucket(H('three_kings_day'), ny('2027-01-14')).bucket).toBe('past');
  });
  it('New Year’s on Dec 31 is still open (crosses into January)', () => {
    expect(holidayBucket(H('new_year'), ny('2026-12-31'))).toMatchObject({ bucket: 'now', days: 8 });
  });
});

describe('Lunar New Year (Dec 1 – Feb 20)', () => {
  const h = H('lunar_new_year');
  it('31 days out → later; 30 → soon; the day before → "Opens tomorrow"', () => {
    expect(holidayBucket(h, ny('2026-10-31')).bucket).toBe('later');
    expect(holidayBucket(h, ny('2026-11-01'))).toMatchObject({ bucket: 'soon', days: 30 });
    expect(bucketChip(holidayBucket(h, ny('2026-11-30')))).toBe('Opens tomorrow');
  });
  it('open Dec 1 → Feb 20 (82 days on opening day), past Feb 21', () => {
    expect(holidayBucket(h, ny('2026-12-01'))).toMatchObject({ bucket: 'now', days: 82 });
    expect(holidayBucket(h, ny('2027-02-20'))).toMatchObject({ bucket: 'now', days: 1 });
    expect(holidayBucket(h, ny('2027-02-21')).bucket).toBe('past');
  });
});

describe('boundary days use the New York date, not UTC', () => {
  it('Nov 30 11:30 PM in New York (Dec 1 in UTC) is still "opening soon"', () => {
    const t = ny('2026-11-30', '23:30');
    expect(new Date(t).toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(holidayBucket(H('christmas'), t)).toMatchObject({ bucket: 'soon', days: 1 });
    expect(holidayBucket(H('christmas'), ny('2026-12-01', '00:00')).bucket).toBe('now');
  });
  it('Dec 31 11:59 PM New York: Christmas still open (last day); 12:00 AM Jan 1 → past', () => {
    expect(holidayBucket(H('christmas'), ny('2026-12-31', '23:59'))).toMatchObject({ bucket: 'now', days: 1 });
    expect(holidayBucket(H('christmas'), ny('2027-01-01', '00:00')).bucket).toBe('past');
  });
  it('Indigenous Peoples’ Day (EDT): Oct 19 last day, Oct 20 past', () => {
    expect(holidayBucket(H('indigenous_peoples_day'), ny('2026-10-19', '23:00')).bucket).toBe('now');
    expect(holidayBucket(H('indigenous_peoples_day'), ny('2026-10-20', '00:30')).bucket).toBe('past');
  });
});

describe('limited outfits (Brew & Quest)', () => {
  const at = ny('2026-12-03');
  it('live series → open now (top), teased → opening soon, else past', () => {
    expect(eventBucket('latte_night_scholar', { live: { outfitSet: 'latte_night_scholar', endsAt: '2026-12-06T02:00:00Z' } }, at)).toMatchObject({ bucket: 'now', days: 3 });
    expect(eventBucket('latte_night_scholar', { upcoming: [{ outfitSet: 'latte_night_scholar', startsAt: '2026-12-10T23:00:00Z' }] }, at)).toMatchObject({ bucket: 'soon', days: 7 });
    expect(eventBucket('latte_night_scholar', { upcoming: [{ outfitSet: 'other', startsAt: '2026-12-10T23:00:00Z' }] }, at).bucket).toBe('past');
    expect(rowWhen(eventBucket('latte_night_scholar', {}, at), 'event')).toBe('Event exclusive');
  });
  it('a live series sits at the top of "Open now" (ties go to the event)', () => {
    const s = bucketCollection(collectionGroups(new Set(), [], ny('2026-12-29')), { live: { outfitSet: 'latte_night_scholar', endsAt: new Date(ny('2026-12-31', '20:00')).toISOString() } }, ny('2026-12-29'));
    expect(s.now[0].group.key).toBe('event:latte_night_scholar');
  });
});

describe('open/closed state (sessionStorage)', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  it('defaults: now + soon open, later + past closed', () => {
    expect(readUi(mem())).toEqual(DEFAULT_UI);
    expect(readUi(null)).toEqual(DEFAULT_UI);
  });
  it('round trip, and junk / throwing storage → defaults', () => {
    const st = mem();
    writeUi({ open: { now: false, soon: true, later: true, past: false }, row: 'seasonal:diwali' }, st);
    expect(readUi(st)).toEqual({ open: { now: false, soon: true, later: true, past: false }, row: 'seasonal:diwali' });
    st.m.set(UI_KEY, '{nope');
    expect(readUi(st)).toEqual(DEFAULT_UI);
    const boom = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(readUi(boom)).toEqual(DEFAULT_UI);
    expect(() => writeUi(DEFAULT_UI, boom)).not.toThrow();
  });
  it('deep link to a past holiday opens Past and expands its row; an open-now one just opens Open now', () => {
    const s = sections('2027-03-15');
    expect(focusUi(DEFAULT_UI, s, 'seasonal:diwali')).toEqual({ open: { ...DEFAULT_UI.open, past: true }, row: 'seasonal:diwali' });
    const d = sections('2026-12-10');
    expect(focusUi({ ...DEFAULT_UI, open: { ...DEFAULT_UI.open, now: false } }, d, 'seasonal:kwanzaa')).toEqual({ open: { ...DEFAULT_UI.open, now: true }, row: null });
    expect(focusUi(DEFAULT_UI, d, 'seasonal:nope')).toBe(DEFAULT_UI);
  });
  it('deep-link params', () => {
    expect(focusKey(new URLSearchParams('tab=wardrobe&cat=collection&holiday=kwanzaa'))).toBe('seasonal:kwanzaa');
    expect(focusKey(new URLSearchParams('set=latte_night_scholar'))).toBe('event:latte_night_scholar');
    expect(focusKey(new URLSearchParams('holiday=<script>'))).toBeNull();
    expect(focusKey(new URLSearchParams('cat=collection'))).toBeNull();
  });
  it('a seasonal notification links to its holiday', () => {
    expect(holidayFromNotice(seasonalNoticeTitle(H('hanukkah')))?.id).toBe('hanukkah');
    expect(holidayFromNotice('Something else')).toBeUndefined();
  });
});
