/**
 * 0042: several accessories at once, as long as they don't clash (same body region). The mock API mirrors
 * 0042_multi_accessories.sql; the SQL table accessory_regions must match ITEM_REGIONS here.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/mock';
import { COSMETICS } from '../lib/cosmetics';
import { STAFF_COSMETICS } from '../lib/staffRewards';
import {
  ITEM_REGIONS, MAX_ACCESSORIES, accessoriesClash, accessoriesOf, filterLook, firstClash, joinAccessories, lookItems, toggleAccessory, wears,
} from '../lib/accessories';
import { wearableLook } from '../lib/seasonal';
import { composeLayers } from '../components/cosmetics/compose';

const { load, setSession } = api.__test;
const asUser = (handle: string) => setSession(load().users.find((u) => u.handle === handle)!.id);
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code);
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const SQL = readFileSync(new URL('../../supabase/migrations/0042_multi_accessories.sql', import.meta.url), 'utf8');

const ACCESSORY_IDS = [...COSMETICS, ...STAFF_COSMETICS].filter((c) => c.slot === 'accessory').map((c) => c.id);

describe('0042 accessories: the rules', () => {
  it('parses and joins the stored comma list', () => {
    expect(accessoriesOf(' a, b,,a ,c')).toEqual(['a', 'b', 'c']);
    expect(accessoriesOf(undefined)).toEqual([]);
    expect(accessoriesOf('medal')).toEqual(['medal']);
    expect(joinAccessories([])).toBeUndefined();
    expect(joinAccessories(['kwanzaa_scarf', 'zawadi'])).toBe('kwanzaa_scarf,zawadi');
  });

  it('a scarf and a gift fit together; two held items or two neck items clash', () => {
    expect(accessoriesClash('kwanzaa_scarf', 'zawadi')).toBe(false);
    expect(accessoriesClash('candy_cane', 'dreidel')).toBe(true);
    expect(accessoriesClash('medal', 'pearls')).toBe(true);
    expect(accessoriesClash('hero_cape', 'kwanzaa_scarf')).toBe(true); // the cape covers the neck
    expect(accessoriesClash('sparkles', 'gatekeeper_monocle')).toBe(false);
    expect(accessoriesClash('sparkles', 'nope')).toBe(true); // unknown → clashes with everything
    expect(firstClash(['kwanzaa_scarf', 'zawadi', 'sparkles'])).toBeNull();
    expect(firstClash(['kwanzaa_scarf', 'candy_cane', 'dreidel'])).toEqual(['candy_cane', 'dreidel']);
  });

  it('tapping swaps off only what clashes', () => {
    expect(toggleAccessory(['kwanzaa_scarf'], 'zawadi')).toEqual({ ids: ['kwanzaa_scarf', 'zawadi'], removed: [] });
    expect(toggleAccessory(['kwanzaa_scarf', 'candy_cane'], 'dreidel')).toEqual({ ids: ['kwanzaa_scarf', 'dreidel'], removed: ['candy_cane'] });
    expect(toggleAccessory(['kwanzaa_scarf', 'zawadi'], 'zawadi')).toEqual({ ids: ['kwanzaa_scarf'], removed: [] });
    expect(toggleAccessory(['medal', 'zawadi'], 'hero_cape')).toEqual({ ids: ['zawadi', 'hero_cape'], removed: ['medal'] });
    // the most that fit at once: neck + face + hand + aura
    let ids: string[] = [];
    for (const id of ['medal', 'gatekeeper_monocle', 'zawadi', 'sparkles']) ids = toggleAccessory(ids, id).ids;
    expect(ids).toHaveLength(MAX_ACCESSORIES);
    expect(firstClash(ids)).toBeNull();
  });

  it('every accessory is in the region table, and the SQL table matches it exactly', () => {
    for (const id of ACCESSORY_IDS) expect(ITEM_REGIONS[id], id).toBeDefined();
    const rows = [...SQL.matchAll(/\('([a-z_]+)', (?:array\[([^\]]*)\]::text\[\]|'\{\}'::text\[\])\)/g)].map((m) => [
      m[1],
      (m[2] ?? '').split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean),
    ]);
    expect(Object.fromEntries(rows)).toEqual(Object.fromEntries(ACCESSORY_IDS.map((id) => [id, ITEM_REGIONS[id]])));
  });

  it('look helpers work item by item inside the list', () => {
    const look = { hat: 'holiday_hat', accessory: 'kwanzaa_scarf,zawadi', background: 'meadow' };
    expect(wears(look, 'accessory', 'zawadi')).toBe(true);
    expect(wears(look, 'accessory', 'kwanzaa')).toBe(false);
    expect(lookItems(look)).toEqual(['holiday_hat', 'kwanzaa_scarf', 'zawadi', 'meadow']);
    expect(filterLook(look, (id) => id !== 'zawadi')).toEqual({ ...look, accessory: 'kwanzaa_scarf' });
    expect(filterLook(look, (id) => !id.startsWith('kwanzaa') && id !== 'zawadi')).toEqual({ hat: 'holiday_hat', background: 'meadow' });
    expect(filterLook(look, () => true)).toBe(look);
  });

  it('0041 still applies per item: out of season, only that accessory is hidden', () => {
    const look = { accessory: 'medal,zawadi' };
    expect(wearableLook(look, Date.parse('2027-07-04T12:00:00-04:00'))).toEqual({ accessory: 'medal' });
    expect(wearableLook(look, Date.parse('2026-12-27T12:00:00-05:00'))).toBe(look);
  });

  it('compose draws every accessory, and each replaces the knight piece in its region', () => {
    const layers = composeLayers('knight', { accessory: 'kwanzaa_scarf,zawadi' }, null);
    expect(layers.filter((l) => l.item).map((l) => l.item).sort()).toEqual(['kwanzaa_scarf', 'zawadi']);
    expect(layers.find((l) => l.pieces)!.pieces).toEqual(['helmet']); // shield (hand) and gorget (neck) are replaced
    const one = composeLayers('knight', { accessory: 'zawadi' }, null);
    expect(one.find((l) => l.pieces)!.pieces).toEqual(['gorget', 'helmet']);
  });
});

describe('0042 accessories: equip_look (mock mirrors the SQL)', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-27T12:00:00-05:00');
    await api.resetDemoData();
  });
  afterEach(() => vi.useRealTimers());

  it('saves a scarf + a gift, refuses a candy cane + a dreidel', async () => {
    asUser('yak001');
    await api.claimSeasonalItems();
    const u = await api.equipLook({ accessory: 'kwanzaa_scarf,zawadi' });
    expect(u.look?.accessory).toBe('kwanzaa_scarf,zawadi');
    expect(await code(api.equipLook({ accessory: 'candy_cane,dreidel' }))).toBe('look');
    expect(load().users.find((x) => x.handle === 'yak001')!.look?.accessory).toBe('kwanzaa_scarf,zawadi'); // a refused save changes nothing
    expect((await api.equipLook({ accessory: ' zawadi , kwanzaa_scarf, zawadi' })).look?.accessory).toBe('zawadi,kwanzaa_scarf');
    expect(await code(api.equipLook({ accessory: 'zawadi,party_hat' }))).toBe('look'); // a hat in the accessory list
  });

  it('the daily cleanup takes off only the closed holiday accessory', async () => {
    asUser('yak001');
    await api.claimSeasonalItems();
    await api.equipLook({ accessory: 'kwanzaa_scarf,zawadi' });
    const id = load().users.find((x) => x.handle === 'yak001')!.id;
    const d = load();
    d.users.find((x) => x.id === id)!.look = { accessory: 'zawadi,medal' };
    at('2027-07-04T12:00:00-04:00');
    expect(api.__test.clearClosedSeasonalLooks(Date.now())).toBe(1);
    expect(load().users.find((x) => x.id === id)!.look).toEqual({ accessory: 'medal' });
  });
});
