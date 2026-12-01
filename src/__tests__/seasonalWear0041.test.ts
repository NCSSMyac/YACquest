/**
 * 0041: seasonal holiday items are wearable only during their holiday's window (America/New_York), the
 * "NEW THIS YEAR" tag (newInSeason) and edition stars (seasonal_collections). Fixed dates only.
 * The mock mirrors 0041_seasonal_wear_windows.sql.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/mock';
import { COSMETICS, DEMO_NEW_IN_SEASON, type CosmeticDef } from '../lib/cosmetics';
import {
  backChip, collectedText, editionStars, holidayById, isNewThisYear, newThisYearCount, outOfSeasonMessage, seasonOf, wearAgainText, wearUntil, wearableLook, wearableNow,
} from '../lib/seasonal';
import { collectionGroups } from '../lib/collection';
import { HAT_ART } from '../components/cosmetics/art';
import { composeLayers } from '../components/cosmetics/compose';

const { load, setSession, claimSeasonalFor, clearClosedSeasonalLooks, seasonsFor, backfillCollections } = api.__test;
const asUser = (handle: string) => setSession(load().users.find((u) => u.handle === handle)!.id);
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code);
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const t = (iso: string) => Date.parse(iso);
const SQL41 = readFileSync(new URL('../../supabase/migrations/0041_seasonal_wear_windows.sql', import.meta.url), 'utf8');

describe('wearableNow (New York calendar days)', () => {
  it('Christmas: Dec 1 00:00 → Dec 31 23:59 New York, not a minute outside', () => {
    expect(wearableNow('holiday_hat', t('2026-12-01T04:59:00Z'))).toBe(false); // 11:59 PM Nov 30 in New York
    expect(wearableNow('holiday_hat', t('2026-12-01T05:00:00Z'))).toBe(true); // midnight Dec 1
    expect(wearableNow('holiday_hat', t('2027-01-01T04:59:00Z'))).toBe(true); // 11:59 PM Dec 31
    expect(wearableNow('holiday_hat', t('2027-01-01T05:00:00Z'))).toBe(false); // midnight Jan 1
  });
  it('Hanukkah opens Nov 30; Dec→Jan wrap: Kwanzaa to Jan 8, Three Kings Day to Jan 13, Lunar New Year to Feb 20', () => {
    expect(wearableNow('dreidel', t('2026-11-30T12:00:00-05:00'))).toBe(true);
    expect(wearableNow('dreidel', t('2027-01-01T12:00:00-05:00'))).toBe(false);
    expect(wearableNow('kwanzaa_scarf', t('2027-01-08T23:30:00-05:00'))).toBe(true);
    expect(wearableNow('kwanzaa_scarf', t('2027-01-09T00:00:00-05:00'))).toBe(false);
    expect(wearableNow('rosca_de_reyes', t('2027-01-13T23:59:00-05:00'))).toBe(true);
    expect(wearableNow('rosca_de_reyes', t('2027-01-14T00:00:00-05:00'))).toBe(false);
    expect(wearableNow('red_envelope', t('2027-01-20T12:00:00-05:00'))).toBe(true);
    expect(wearableNow('red_envelope', t('2027-02-20T23:59:00-05:00'))).toBe(true);
    expect(wearableNow('red_envelope', t('2027-02-21T00:00:00-05:00'))).toBe(false);
    // the 2027–28 windows come back the same way
    expect(wearableNow('kwanzaa_scarf', t('2027-12-01T00:00:00-05:00'))).toBe(true);
    expect(wearableNow('red_envelope', t('2028-02-20T12:00:00-05:00'))).toBe(true);
  });
  it('everything that is not a seasonal holiday item is always wearable', () => {
    for (const id of ['party_hat', 'crown', 'meadow', 'sparkles', 'cozy_beanie', 'latte_aplus', 'moonlit_nook', 'hero_crown', 'council_chamber', 'nope', undefined])
      expect(wearableNow(id, t('2027-07-04T12:00:00-04:00')), String(id)).toBe(true);
  });
  it('wearableLook drops only the closed seasonal slots (and keeps the object when nothing changes)', () => {
    const look = { hat: 'holiday_hat', accessory: 'red_envelope', background: 'moonlit_nook' };
    expect(wearableLook(look, t('2027-01-20T12:00:00-05:00'))).toEqual({ accessory: 'red_envelope', background: 'moonlit_nook' });
    expect(wearableLook(look, t('2026-12-10T12:00:00-05:00'))).toBe(look);
    expect(wearableLook(undefined)).toBeUndefined();
  });
  it('wording: Wear until / Back Dec 1 / the server message / the Collection row', () => {
    const jan20 = t('2027-01-20T12:00:00-05:00');
    expect(wearUntil('holiday_hat', t('2026-12-10T12:00:00-05:00'))).toBe('2026-12-31');
    expect(wearUntil('holiday_hat', jan20)).toBeNull();
    expect(wearUntil('party_hat', jan20)).toBeNull();
    expect(backChip(holidayById('christmas')!, jan20)).toBe('Back Dec 1');
    expect(backChip(holidayById('hanukkah')!, jan20)).toBe('Back Nov 30');
    expect(outOfSeasonMessage(holidayById('hanukkah')!, jan20)).toBe('Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!');
    expect(wearAgainText(holidayById('christmas')!, jan20)).toBe('Yours: wear it again Dec 1 – Dec 31');
    // the server builds the same sentence
    expect(SQL41).toContain("' items can be worn '");
    expect(SQL41).toContain("'. They’ll be back next season!'");
  });
});

describe('compose hides out-of-window seasonal items', () => {
  it('a stale saved holiday hat is not drawn after its window; limited and regular items are', () => {
    const look = { hat: 'holiday_hat', accessory: 'latte_aplus', background: 'snowy_pine' };
    const dec = composeLayers('yak', look, t('2026-12-10T12:00:00-05:00'));
    const jan = composeLayers('yak', look, t('2027-01-20T12:00:00-05:00'));
    expect(dec.some((l) => l.vec === HAT_ART.holiday_hat.vec)).toBe(true);
    expect(jan.some((l) => l.vec === HAT_ART.holiday_hat.vec)).toBe(false);
    expect(jan.length).toBe(dec.length - 2); // hat + background gone; the A+ Latte (limited) stays
    expect(composeLayers('yak', { hat: 'crown' }, t('2027-07-04T12:00:00-04:00')).length).toBe(2);
    // null = art preview (any date)
    expect(composeLayers('yak', look, null).length).toBe(dec.length);
  });
});

describe('"NEW THIS YEAR" (newInSeason)', () => {
  it('seasons run Jul 1 – Jun 30', () => {
    expect(seasonOf('2026-12-10')).toBe('2026-27');
    expect(seasonOf('2027-06-30')).toBe('2026-27');
    expect(seasonOf('2027-07-01')).toBe('2027-28');
    expect(seasonOf('2099-08-01')).toBe('2099-00');
  });
  it('current items have no newInSeason, so nothing is new this year', () => {
    expect(COSMETICS.filter((c) => c.newInSeason)).toEqual([]);
    expect(Object.keys(DEMO_NEW_IN_SEASON)).toEqual([]); // demo fixture only with the demo backend (api/index.ts)
    expect(COSMETICS.filter((c) => isNewThisYear(c, t('2026-12-10T12:00:00-05:00')))).toEqual([]);
  });
  it('fixture: an item new in 2027–28 shows the tag only during that season', () => {
    const fixture: CosmeticDef = { id: 'test_menorah_mittens', slot: 'accessory', name: 'Test Mittens', rule: { type: 'seasonal', id: 'hanukkah' }, newInSeason: '2027-28' };
    expect(isNewThisYear(fixture, t('2027-06-30T23:00:00-04:00'))).toBe(false);
    expect(isNewThisYear(fixture, t('2027-07-01T00:00:00-04:00'))).toBe(true);
    expect(isNewThisYear(fixture, t('2027-12-05T12:00:00-05:00'))).toBe(true);
    expect(isNewThisYear(fixture, t('2028-07-01T00:00:00-04:00'))).toBe(false);
    const dreidel = COSMETICS.find((c) => c.id === 'dreidel')!;
    expect(newThisYearCount([dreidel, fixture], t('2027-12-05T12:00:00-05:00'))).toBe(1);
  });
  it('the demo override counts on the holiday row ("3 new" for Kwanzaa in the demo)', () => {
    Object.assign(DEMO_NEW_IN_SEASON, { kikombe_cha_umoja: '2026-27', zawadi: '2026-27', kwanzaa_scarf: '2026-27' });
    try {
      const g = collectionGroups(new Set(), [], t('2026-12-10T12:00:00-05:00'));
      expect(g.find((x) => x.key === 'seasonal:kwanzaa')?.newCount).toBe(3);
      expect(g.find((x) => x.key === 'seasonal:christmas')?.newCount).toBe(0);
      expect(collectionGroups(new Set(), [], t('2027-12-10T12:00:00-05:00')).find((x) => x.key === 'seasonal:kwanzaa')?.newCount).toBe(0);
    } finally {
      for (const k of Object.keys(DEMO_NEW_IN_SEASON)) delete DEMO_NEW_IN_SEASON[k];
    }
  });
});

describe('edition stars', () => {
  it('★ 26 / ★ 26 ★ 27 / up to 3, then ★×4', () => {
    expect(editionStars(undefined)).toBe('');
    expect(editionStars([])).toBe('');
    expect(editionStars(['2026-27'])).toBe('★ 26');
    expect(editionStars(['2027-28', '2026-27'])).toBe('★ 26 ★ 27');
    expect(editionStars(['2026-27', '2027-28', '2028-29'])).toBe('★ 26 ★ 27 ★ 28');
    expect(editionStars(['2026-27', '2027-28', '2028-29', '2029-30'])).toBe('★×4');
    expect(editionStars(['2026-27', '2026-27', 'junk'])).toBe('★ 26');
    expect(collectedText(['2027-28', '2026-27'])).toBe('Collected: 2026–27 · 2027–28');
    expect(collectedText([])).toBe('');
  });
});

describe('mock mirror of 0041 (fixed dates)', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-10T12:00:00-05:00');
    await api.resetDemoData();
  });
  afterEach(() => vi.useRealTimers());

  it('equip: allowed inside the window, out_of_season outside it (with the friendly message), limited items any time', async () => {
    asUser('yak001');
    await api.claimSeasonalItems();
    expect((await api.equipLook({ hat: 'holiday_hat', accessory: 'dreidel' })).look).toEqual({ hat: 'holiday_hat', accessory: 'dreidel' });
    at('2027-01-20T12:00:00-05:00');
    await expect(api.equipLook({ accessory: 'dreidel' })).rejects.toMatchObject({ code: 'out_of_season', message: 'Hanukkah items can be worn Nov 30 – Dec 31. They’ll be back next season!' });
    expect(await code(api.equipLook({ hat: 'holiday_hat' }))).toBe('out_of_season');
    expect((await api.equipLook({ accessory: 'red_envelope', background: 'lanterns_fireworks' })).look).toEqual({ accessory: 'red_envelope', background: 'lanterns_fireworks' });
    expect(await code(api.equipLook({ hat: 'crown' }))).toBe('locked'); // unowned → still 'locked' first
  });

  it('claims record one row per season; a second season adds a second row; the claim returns the seasons', async () => {
    asUser('yak001');
    const r1 = await api.claimSeasonalItems();
    expect(r1.seasons.holiday_hat).toEqual(['2026-27']);
    expect((await api.claimSeasonalItems()).seasons.holiday_hat).toEqual(['2026-27']); // same season → no new row
    at('2027-12-10T12:00:00-05:00');
    const r2 = await api.claimSeasonalItems();
    expect(r2.claimed).toEqual([]); // already owned: no "new item" toast / notification
    expect(r2.seasons.holiday_hat).toEqual(['2026-27', '2027-28']);
    expect(r2.seasons.three_sisters).toBeUndefined(); // November items weren't collected
    const me = load().users.find((u) => u.handle === 'yak001')!;
    expect(load().seasonalCollections!.filter((x) => x.userId === me.id && x.itemId === 'holiday_hat').length).toBe(2);
    expect(load().notifications.find((n) => n.userId === me.id && n.kind === 'seasonal')?.body).toContain('Yours to keep in your Collection, wearable every year during the holiday');
  });

  it('back-fill: an unlock without a collection row gets one for its own season', () => {
    const d = load();
    const me = d.users.find((u) => u.handle === 'yak001')!;
    d.seasonalUnlocks = [{ userId: me.id, itemId: 'diya', at: '2026-11-05T17:00:00.000Z' }, { userId: me.id, itemId: 'red_envelope', at: '2027-02-01T17:00:00.000Z' }];
    d.seasonalCollections = [];
    backfillCollections(d);
    backfillCollections(d); // idempotent
    expect(seasonsFor(me.id)).toEqual({ diya: ['2026-27'], red_envelope: ['2026-27'] });
  });

  it('daily cleanup: takes off closed seasonal items only, never limited or regular ones, once per New York day', async () => {
    asUser('yak001');
    await api.claimSeasonalItems();
    await api.equipLook({ hat: 'holiday_hat', accessory: 'red_envelope', background: 'snowy_pine' });
    const d = load();
    const other = d.users.find((u) => u.handle === 'alum002')!;
    d.users[d.users.indexOf(other)] = { ...other, look: { hat: 'cozy_beanie', accessory: 'gold_chain', background: 'moonlit_nook' } };
    expect(clearClosedSeasonalLooks(t('2026-12-20T12:00:00-05:00'))).toBe(0); // all open
    expect(clearClosedSeasonalLooks(t('2026-12-20T18:00:00-05:00'))).toBeNull(); // same day
    expect(clearClosedSeasonalLooks(t('2027-01-20T00:05:00-05:00'))).toBe(1);
    const me = load().users.find((u) => u.handle === 'yak001')!;
    expect(me.look).toEqual({ accessory: 'red_envelope' }); // Lunar New Year still open
    expect(load().users.find((u) => u.handle === 'alum002')!.look).toEqual({ hat: 'cozy_beanie', accessory: 'gold_chain', background: 'moonlit_nook' });
    expect(clearClosedSeasonalLooks(t('2027-01-20T22:00:00-05:00'))).toBeNull();
    expect(load().notifications.filter((n) => n.userId === me.id && n.createdAt > '2027-01-01').length).toBe(0); // nobody is notified
  });

  it('claimSeasonalFor still returns only newly unlocked ids', () => {
    const me = load().users.find((u) => u.handle === 'yak001')!;
    expect(claimSeasonalFor(me.id, t('2026-12-10T12:00:00-05:00')).length).toBe(17);
    expect(claimSeasonalFor(me.id, t('2027-12-10T12:00:00-05:00'))).toEqual([]);
    expect(seasonsFor(me.id).dreidel).toEqual(['2026-27', '2027-28']);
  });
});
