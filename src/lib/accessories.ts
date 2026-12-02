/**
 * 0042: several accessories at once, as long as they don't get in each other's way.
 *
 * A look's `accessory` holds one id or a comma list ("kwanzaa_scarf,zawadi"). Old single-id looks are still valid,
 * and every server function that passes the look through needs no change. Two accessories CLASH when they cover
 * a body region in common (two held items, two neck items…). Wearing a new one takes off whatever it clashes with.
 * The server (equip_look, 0042) applies the same rule with the same table (accessory_regions; a test keeps them in sync).
 *
 * Pure data, no React: the Wardrobe, compose, the mock API and the tests all use it.
 */
import type { Look } from '../types';

/** Where on the character something sits. 'off-hand' = the hand that holds the character's own prop (staff, bow, sword). */
export type Region = 'head-top' | 'face' | 'neck' | 'torso' | 'hand' | 'off-hand';

// ─────────────────────────────── item → regions (the one table) ───────────────────────────────

/**
 * Every wearable hat/accessory and the regions it covers. A new item MUST be added here (a test checks it).
 * Backgrounds cover nothing. Sparkles float around the character and cover nothing either.
 */
export const ITEM_REGIONS: Record<string, Region[]> = {
  // hats → the top of the head
  party_hat: ['head-top'],
  flower_crown: ['head-top'],
  explorer_cap: ['head-top'],
  wizard_hat: ['head-top'],
  crown: ['head-top'],
  cempasuchil_crown: ['head-top'],
  cozy_beanie: ['head-top'],
  holiday_hat: ['head-top'],
  new_year_hat: ['head-top'],
  host_top_hat: ['head-top'],
  wizard_council_hat: ['head-top'],
  hero_crown: ['head-top'],
  // worn at the neck
  bowtie: ['neck'],
  pearls: ['neck'],
  medal: ['neck'],
  gold_chain: ['neck'],
  harvest_scarf: ['neck'],
  kwanzaa_scarf: ['neck'],
  heralds_horn: ['neck'],
  // over the shoulders and chest
  hero_cape: ['neck', 'torso'],
  // over an eye
  gatekeeper_monocle: ['face'],
  // held in the hand (SIDE_ANCHOR)
  diya: ['hand'],
  latte_aplus: ['hand'],
  dreidel: ['hand'],
  candy_cane: ['hand'],
  starlight_lantern: ['hand'],
  party_popper: ['hand'],
  red_envelope: ['hand'],
  kikombe_cha_umoja: ['hand'],
  zawadi: ['hand'],
  royal_scepter: ['hand'],
  // an aura around the character
  sparkles: [],
};

export const itemRegions = (id: string): Region[] => ITEM_REGIONS[id] ?? [];

/** Most accessories worn at once (neck + face + hand + aura). */
export const MAX_ACCESSORIES = 4;

/** "a,b" → ['a', 'b'] (trimmed, no blanks, no repeats, order kept). Also takes an array. */
export function accessoriesOf(acc: string | string[] | undefined | null): string[] {
  const parts = Array.isArray(acc) ? acc : (acc ?? '').split(',');
  const out: string[] = [];
  for (const p of parts) {
    const id = p.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** ['a', 'b'] → "a,b" (undefined when empty), the stored form. */
export const joinAccessories = (ids: string[]): string | undefined => (ids.length ? accessoriesOf(ids).join(',') : undefined);

/** Do these two accessories get in each other's way? Same item, or a body region in common. An item missing from the table clashes with everything. */
export function accessoriesClash(a: string, b: string): boolean {
  if (a === b) return true;
  const ra = ITEM_REGIONS[a];
  const rb = ITEM_REGIONS[b];
  if (!ra || !rb) return true;
  return ra.some((r) => rb.includes(r));
}

/** The worn accessories that `id` would push off. */
export const clashesWith = (id: string, worn: string[]): string[] => worn.filter((w) => w !== id && accessoriesClash(id, w));

/** The first clashing pair in a list, or null when they all fit together. */
export function firstClash(ids: string[]): [string, string] | null {
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (accessoriesClash(ids[i], ids[j])) return [ids[i], ids[j]];
  return null;
}

/**
 * Tap an accessory: worn → take it off; not worn → put it on and take off whatever it clashes with.
 * Returns the new list and what came off to make room.
 */
export function toggleAccessory(worn: string[], id: string): { ids: string[]; removed: string[] } {
  if (worn.includes(id)) return { ids: worn.filter((w) => w !== id), removed: [] };
  const removed = clashesWith(id, worn);
  let ids = [...worn.filter((w) => !removed.includes(w)), id];
  // never more than MAX_ACCESSORIES (can't happen with today's regions; drop the oldest if it ever does)
  while (ids.length > MAX_ACCESSORIES) removed.push(ids.shift()!);
  return { ids, removed };
}

/** Is this item on in the look (any slot)? */
export function wears(look: Look | undefined, slot: 'hat' | 'accessory' | 'background', id: string): boolean {
  if (!look) return false;
  return slot === 'accessory' ? accessoriesOf(look.accessory).includes(id) : look[slot] === id;
}

/** Every item id worn in the look: hat, each accessory, background. */
export const lookItems = (look: Look | undefined): string[] =>
  look ? [look.hat, ...accessoriesOf(look.accessory), look.background].filter((x): x is string => !!x) : [];

/** The look keeping only items where keep(id) is true (the same object when nothing changes). Accessories are filtered one by one. */
export function filterLook(look: Look | undefined, keep: (id: string) => boolean): Look | undefined {
  if (!look) return look;
  const out: Look = { ...look };
  let changed = false;
  for (const s of ['hat', 'background'] as const) {
    if (out[s] && !keep(out[s]!)) {
      delete out[s];
      changed = true;
    }
  }
  if (look.accessory) {
    const all = accessoriesOf(look.accessory);
    const kept = all.filter(keep);
    if (kept.length !== all.length) {
      changed = true;
      const j = joinAccessories(kept);
      if (j) out.accessory = j;
      else delete out.accessory;
    }
  }
  return changed ? out : look;
}
