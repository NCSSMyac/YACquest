/**
 * Built-in costume pieces (the knight's helmet, the mage's hat, the ranger's hood, the yak's bell collar…) as
 * named layers, and the one rule that decides which of them a wardrobe item replaces.
 *
 * Every character is drawn as a plain BODY (a complete head/neck/torso underneath: the knight has hair, the
 * ranger's hood is pushed back) plus its PIECES on top. Body + every piece is exactly the classic sprite
 * (GRIDS in ../Sprite), so a character wearing nothing looks the way it always has.
 *
 * Each piece and each wardrobe item names the body REGIONS it occupies. When an item that is actually drawn
 * covers a region, the built-in pieces in that region are left out, so the item replaces them instead of
 * stacking on top. Pure data (no React): compose.ts, the tests and the art preview all use it.
 */
import type { AvatarId, Look } from '../../types';
import { GRIDS, goldenYak } from '../Sprite';
import { wearableLook } from '../../lib/seasonal';

/** Where on the character something sits. 'off-hand' = the hand that holds the character's own prop (staff, bow, sword). */
export type Region = 'head-top' | 'face' | 'neck' | 'torso' | 'hand' | 'off-hand';

/** Draw order of wardrobe items, back to front: background < body < torso < neck < face < head-top < held. */
export const REGION_Z: Record<Region, number> = { torso: 1, neck: 2, face: 3, 'head-top': 4, hand: 5, 'off-hand': 5 };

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

// ─────────────────────────────── bodies (what's under the pieces) ───────────────────────────────

const K = GRIDS.knight;
const R = GRIDS.ranger;

/** The knight without helmet, gorget or shield: golden hair, the same face, a blue tunic and a free left hand. */
const KNIGHT_BODY: string[] = [
  '................................',
  '................................',
  '................................',
  '................................',
  '..........kkkkkkkkkkkk..........',
  '.........kgggyggggggGk..........',
  '........kggyyggggggggGk.........',
  '.......kggyggggggggggGGk........',
  '.......kgggggggggggggGGk........',
  '.......kgggmgggggmgggGGk........',
  '.......kgm' + K[10].slice(10, 22) + 'mGk.......',
  '.......kg' + K[11].slice(9, 23) + 'Gk.......',
  '.......km' + K[12].slice(9, 23) + 'mk.......',
  '.......km' + K[13].slice(9, 23) + 'mk.......',
  '.......km' + K[14].slice(9, 23) + 'mk.......',
  '.......km' + K[15].slice(9, 23) + 'mk.......',
  '.......km' + K[16].slice(9, 23) + 'mk.......',
  '........k' + K[17].slice(9, 23) + 'k........',
  '.......kNNNNNNkmmkNNNNNNk.......',
  '......kNNNNNNNNkkNNNNNNNNk......',
  '.....kNNNkNNNNNNNNNNNNNNNNk.....',
  '.....kNNNkN' + K[21].slice(11),
  '.....kNNNkN' + K[22].slice(11),
  '.....kNNNkN' + K[23].slice(11),
  '.....kmmmkN' + K[24].slice(11),
  '.....kmMmkN' + K[25].slice(11),
  '......kkkk' + K[26].slice(10),
  '.........k' + K[27].slice(10),
  '.........kNNNNNNNNNNNNNk........',
  '.........knnnnkkkknnnnk.........',
  K[30],
  K[31],
];

/** The ranger with the hood pushed back: brown hair, the same face, the hood bunched at the neck, bow and quiver unchanged. */
const RANGER_BODY: string[] = R.map((row, y) => {
  const keep = row.slice(26); // bow + quiver
  const left: Record<number, string> = {
    4: '..........kkkkkkkkkkkk....',
    5: '.........kooBBoooooobbk...',
    6: '........kooBBoooooooobbk..',
    7: '.......koBBoooooooooooobk.',
    8: '.......koBoooooooooooobbk.',
    9: '.......kooooooooooooooobk.',
    10: '.......koovvvovvvvovvvobk.',
    11: '.......ko' + 'v'.repeat(14) + 'ok.',
    12: '.......kv' + row.slice(9, 23) + 'vk.',
    13: '.......kv' + row.slice(9, 23) + 'vk.',
    14: '.......kv' + row.slice(9, 23) + 'vk.',
    15: '.......kv' + row.slice(9, 23) + 'vk.',
    16: '........k' + row.slice(9, 23) + 'k..',
    17: '........kv' + row.slice(10, 22) + 'vk..',
    18: '.........k' + row.slice(10, 22) + 'k...',
    19: '.......keeeekvvvvvvkeeeek.',
  };
  if (y < 4) return '.'.repeat(26) + keep;
  return (left[y] ?? row.slice(0, 26)) + keep;
});

/** The yak with no bell collar (plain fur where the collar and tag were). */
const YAK_BODY: string[] = GRIDS.yak.map((row, y) => (y >= 20 && y <= 24 ? row.replace(/g/g, 'B') : row));

/** The mage with no wizard hat (white hair; staff + orb kept) and no gold clasp at the collar. */
const MAGE_HAIR: Record<number, string> = {
  9: '...........kkkkkkkkkk..',
  10: '..........khhhhhhhhhhk.',
  11: '.........khhhhhhhhhhhhk',
  12: '.........khhHhhhhhhHhhk',
  13: '.........khhhiiiiiihhhk',
  14: '.........khhiiiiiiiihhk',
};
const MAGE_BODY: string[] = GRIDS.mage.map((row, y) => {
  if (y >= 22 && y <= 24) return row.slice(0, 15) + 'pp' + row.slice(17);
  if (y > 14) return row;
  const left = (MAGE_HAIR[y] ?? '').padEnd(23, '.');
  let right = row.slice(23).replace(/[pPg]/g, '.');
  if (y >= 11 && right[2] === '.') right = right.slice(0, 2) + 'k' + right.slice(3);
  return left + right;
});

export const BODIES: Record<AvatarId, string[]> = {
  yak: YAK_BODY,
  golden_yak: goldenYak(YAK_BODY, false),
  unicorn: GRIDS.unicorn,
  dragon: GRIDS.dragon,
  knight: KNIGHT_BODY,
  mage: MAGE_BODY,
  ranger: RANGER_BODY,
};

// ─────────────────────────────── pieces ───────────────────────────────

type Rect = [x0: number, y0: number, x1: number, y1: number]; // inclusive
interface PieceDef {
  name: string;
  region: Region;
  /** Where the piece lives; its pixels are the classic sprite's pixels there that differ from the body. */
  rects: Rect[];
}

/**
 * The rule table: each character's built-in pieces and the region each one occupies.
 * Unicorn and dragon have none (horn, wings and belly are the creature itself, not a costume).
 * The mage's staff, the ranger's bow and the knight's sword are in the other hand, so held items don't replace them.
 */
export const CHARACTER_PIECE_DEFS: Record<AvatarId, PieceDef[]> = {
  yak: [{ name: 'bell-collar', region: 'neck', rects: [[0, 20, 31, 24]] }],
  golden_yak: [{ name: 'royal-collar', region: 'neck', rects: [[0, 20, 31, 24]] }],
  unicorn: [],
  dragon: [],
  knight: [
    // listed first so the shield keeps its own pixels where it overlaps the helmet's rows
    { name: 'shield', region: 'hand', rects: [[0, 16, 8, 20], [0, 21, 10, 31]] },
    { name: 'gorget', region: 'neck', rects: [[9, 18, 22, 20]] },
    { name: 'helmet', region: 'head-top', rects: [[0, 0, 31, 17], [23, 18, 31, 20]] },
  ],
  mage: [
    { name: 'hat', region: 'head-top', rects: [[0, 0, 31, 14]] },
    { name: 'robe-collar', region: 'neck', rects: [[0, 21, 31, 24]] },
  ],
  ranger: [{ name: 'hood', region: 'head-top', rects: [[0, 0, 31, 19]] }],
};

export interface Piece {
  name: string;
  region: Region;
  /** 32×32 overlay ('.' = transparent). */
  grid: string[];
}

function buildPieces(id: AvatarId): Piece[] {
  const full = GRIDS[id];
  const body = BODIES[id];
  const taken = new Set<string>();
  return CHARACTER_PIECE_DEFS[id].map((p) => {
    const rows = full.map((row, y) =>
      [...row]
        .map((ch, x) => {
          const inside = p.rects.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
          if (!inside || taken.has(`${x},${y}`) || ch === '.' || ch === body[y][x]) return '.';
          taken.add(`${x},${y}`);
          return ch;
        })
        .join(''),
    );
    return { name: p.name, region: p.region, grid: rows };
  });
}

/** CHARACTER_PIECES[character] = its built-in pieces as overlay grids (built once). */
export const CHARACTER_PIECES = Object.fromEntries((Object.keys(CHARACTER_PIECE_DEFS) as AvatarId[]).map((id) => [id, buildPieces(id)])) as Record<
  AvatarId,
  Piece[]
>;

// ─────────────────────────────── the rule ───────────────────────────────

/**
 * The names of `character`'s built-in pieces that stay visible with these items drawn on top.
 * Pass only items that are actually drawn (see drawnItems()): an item that isn't shown never hides anything.
 */
export function visibleBaseLayers(character: AvatarId, equippedItems: (string | undefined)[]): string[] {
  const covered = new Set(equippedItems.flatMap((i) => (i ? itemRegions(i) : [])));
  return (CHARACTER_PIECES[character] ?? []).filter((p) => !covered.has(p.region)).map((p) => p.name);
}

/** The hat/accessory ids of a look that are drawn at `at` (0041: out-of-window seasonal items are not). null = any date. */
export function drawnItems(look: Look | undefined, at: Date | number | null = Date.now()): string[] {
  const l = at === null ? look : wearableLook(look, at);
  return [l?.hat, l?.accessory].filter((x): x is string => !!x);
}

const cache = new Map<string, string[]>();
/** The character's body with the given pieces painted on, as one 32×32 grid (cached). */
export function characterGrid(character: AvatarId, visible: string[]): string[] {
  const key = `${character}|${visible.join(',')}`;
  let g = cache.get(key);
  if (!g) {
    const rows = BODIES[character].map((r) => [...r]);
    for (const p of CHARACTER_PIECES[character]) {
      if (!visible.includes(p.name)) continue;
      p.grid.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && (rows[y][x] = ch)));
    }
    g = rows.map((r) => r.join(''));
    cache.set(key, g);
  }
  return g;
}
