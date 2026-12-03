/**
 * Pixel art for wardrobe cosmetics (hats + accessories) and where they sit on each character.
 * Grids use the Sprite palette chars (see PALETTE in ../Sprite.tsx) plus EXTRA_PALETTE below.
 * '.' is transparent. Coordinates are in the 32×32 character grid.
 */
import type { AvatarId } from '../../types';
import { SEASONAL_ACCESSORY_ART, SEASONAL_HAT_ART, SEASONAL_PALETTE, type SeasonalArt } from './seasonalArt';
import type { VecArt } from './vector';
import { LIMITED_ACCESSORY_ART, LIMITED_HAT_ART, LIMITED_PALETTE } from './limitedArt';
import { WINTER_ACCESSORY_ART, WINTER_HAT_ART, newYearHatArt } from './winterArt';

/** Extra colors used by cosmetics/backgrounds (chars unused by the characters). */
export const EXTRA_PALETTE: Record<string, string> = {
  '0': '#bfe3ff', // sky
  '1': '#e4f4ff', // pale sky
  '2': '#7cc56b', // grass
  '3': '#4f9e57', // dark grass
  '4': '#ffd27a', // sunset gold
  '5': '#ffa36b', // sunset orange
  '6': '#f27a86', // sunset coral
  '7': '#b866b0', // sunset magenta
  '8': '#6c4fb0', // sunset violet
  '9': '#fff1b0', // sun
  D: '#071a3a', // deep night
  A: '#13306b', // night blue
  K: '#3b2f63', // silhouette
  J: '#5a4a8c', // silhouette light
  O: '#f39c3b', // orange
  T: '#8a5a12', // dark coin shadow
  Z: '#3a2414', // cave
  W: '#5c3a1e', // cave light
  R: '#a3282a', // deep red (Hero's Cape, staff-only art)
  // 0028 seasonal items use symbol chars (seasonalArt.ts)
  ...SEASONAL_PALETTE,
  // 0033 limited edition (limitedArt.ts)
  ...LIMITED_PALETTE,
};

export interface Art {
  grid: string[];
  /** Rows to push the art down past the anchor (e.g. a crown band sits lower on the head). */
  sink?: number;
  /** 0034: drawn as vector art instead of `grid` (same units; the grid stays as the pixel fallback). */
  vec?: VecArt;
}

export const HAT_ART: Record<string, Art> = {
  party_hat: {
    grid: [
      '....g....',
      '...gyg...',
      '....g....',
      '...kIk...',
      '...kwk...',
      '..kIwIk..',
      '..kwIwk..',
      '.kIIwIIk.',
      '.kwwIwwk.',
      'kIIIwIIIk',
      'kkkkkkkkk',
    ],
    sink: 1,
  },
  flower_crown: {
    grid: [
      '.kk...kk...kk.',
      'kqqk.kyyk.kIIk',
      'kqyqkeyGeekIyI',
      'ekqkeekkeeekIk',
      '.eeEeeEeeEeee.',
    ],
    sink: 2,
  },
  explorer_cap: {
    grid: [
      '....kkkkk....',
      '...kfFFFfk...',
      '..kfFFFFFFk..',
      '..kFFFFFFFk..',
      '..kbbbbbbbk..',
      'kkFFFFFFFFFkk',
      'kFFFFFFFFFFFk',
      '.kkkkkkkkkkk.',
    ],
    sink: 2,
  },
  wizard_hat: {
    grid: [
      '........kk..',
      '.......kNNk.',
      '......kNNk..',
      '.....kNNNk..',
      '.....kNyNk..',
      '....kNyyyNk.',
      '....kNNyNNk.',
      '...kNNNNNNNk',
      '...kNNNNyNNk',
      '..kggggggggk',
      'kkNNNNNNNNNNk',
      '.kkkkkkkkkkk.',
    ].map((r) => r.padEnd(13, '.')),
    sink: 2,
  },
  crown: {
    grid: [
      '.k...k...k.',
      'kyk.kyk.kyk',
      'kgkkkgkkkgk',
      'kgggggggggk',
      'kgrgyNygrgk',
      'kGGGGGGGGGk',
      'kkkkkkkkkkk',
    ],
    sink: 2,
  },
  // 0028 seasonal
  ...SEASONAL_HAT_ART,
  // 0033 limited edition
  ...LIMITED_HAT_ART,
  // 0035 winter seasonal (vector)
  ...WINTER_HAT_ART,
};
// 0035: the New Year's Party Hat shows the year it celebrates ("2027" during the 2026–27 window), so it is a getter.
Object.defineProperty(HAT_ART, 'new_year_hat', { get: () => newYearHatArt(), enumerable: true });

/** `anchor: 'side'` (0028 Diya) sits beside the character (SIDE_ANCHOR) instead of at the neck. */
export const ACCESSORY_ART: Record<string, SeasonalArt> = {
  bowtie: {
    grid: [
      'kk...kk',
      'krkkkrk',
      'krrQrrk',
      'krkkkrk',
      'kk...kk',
    ],
  },
  pearls: {
    grid: [
      'k...........k',
      'wk.........kw',
      'kwk.......kwk',
      '.kwkk...kkwk.',
      '..kwkwkwkwk..',
      '...kk.I.kk...',
      '.....kIk.....',
      '......k......',
    ],
  },
  medal: {
    grid: [
      'kNk...krk',
      '.kNk.krk.',
      '..kNkrk..',
      '...kGk...',
      '..kgggk..',
      '.kgyggGk.',
      '.kggrgGk.',
      '.kgggGGk.',
      '..kGGGk..',
      '...kkk...',
    ],
  },
  gold_chain: {
    grid: [
      'g...........g',
      'Gk.........kG',
      'kgk.......kgk',
      '.kGkk...kkGk.',
      '..kgGgGgGgk..',
      '...kkkgkkk...',
      '....kgygk....',
      '....kGgGk....',
      '.....kkk.....',
    ],
  },
  // 0028 seasonal
  ...SEASONAL_ACCESSORY_ART,
  // 0033 limited edition
  ...LIMITED_ACCESSORY_ART,
  // 0035 winter seasonal (vector, held at the side)
  ...WINTER_ACCESSORY_ART,
};

/** Sparkle aura: twinkling stars placed around the character (frame coords, 32×32 grid). */
const SPARK_BIG = ['..g..', '..y..', 'gywyg', '..y..', '..g..'];
const SPARK_SMALL = ['.g.', 'gwg', '.g.'];
export const SPARKLES: { grid: string[]; x: number; y: number; delay: number }[] = [
  { grid: SPARK_BIG, x: -1, y: -3, delay: 0 },
  { grid: SPARK_SMALL, x: 28, y: 3, delay: 0.4 },
  { grid: SPARK_BIG, x: 28, y: 15, delay: 0.8 },
  { grid: SPARK_SMALL, x: 0, y: 17, delay: 0.2 },
  { grid: SPARK_SMALL, x: 26, y: -3, delay: 0.6 },
  { grid: SPARK_SMALL, x: 2, y: 8, delay: 1.0 },
];

/** Where a hat's bottom-center lands (x = center column, y = bottom row before sink). */
export const HAT_ANCHOR: Record<AvatarId, { x: number; y: number }> = {
  yak: { x: 16, y: 5 },
  golden_yak: { x: 16, y: 6 },
  unicorn: { x: 18, y: 4 },
  dragon: { x: 16, y: 4 },
  knight: { x: 16, y: 4 },
  mage: { x: 16, y: 9 },
  ranger: { x: 16, y: 4 },
};

/** Where an accessory's top-center lands. */
export const NECK_ANCHOR: Record<AvatarId, { x: number; y: number }> = {
  yak: { x: 16, y: 20 },
  golden_yak: { x: 16, y: 20 },
  unicorn: { x: 20, y: 17 },
  dragon: { x: 16, y: 19 },
  knight: { x: 16, y: 18 },
  mage: { x: 16, y: 21 },
  ranger: { x: 16, y: 20 },
};

/** Per character × item nudges, for the few spots that need it. */
const NUDGE: Partial<Record<AvatarId, Record<string, { x?: number; y?: number }>>> = {
  // 0034 A+ Latte (vector cup + saucer): a step left so it reads as held, and up where the side anchor is low
  // and the Cozy Knit Beanie pulled down a little where its pom-pom would poke out of the frame
  yak: { latte_aplus: { x: -1 } },
  golden_yak: { latte_aplus: { x: -1 } },
  // 0035 winter hats: same idea (the party hat's pom-pom and the holiday hat stay inside the frame)
  unicorn: { latte_aplus: { x: -1 }, cozy_beanie: { y: 1 }, new_year_hat: { y: 1 }, holiday_hat: { y: 1 } },
  // the knight's free hand (its shield is replaced by held items) grips the scepter
  knight: { latte_aplus: { x: -1 }, royal_scepter: { x: 2, y: 1 }, cozy_beanie: { y: 1 }, new_year_hat: { y: 1 }, holiday_hat: { y: 1 } },
  dragon: { latte_aplus: { x: -1, y: -1 }, cozy_beanie: { y: 1 }, new_year_hat: { y: 1 }, holiday_hat: { y: 1 } },
  mage: { latte_aplus: { x: -1, y: -1 } },
  ranger: { latte_aplus: { x: -1, y: -1 }, cozy_beanie: { y: 1 }, new_year_hat: { y: 1 }, holiday_hat: { y: 1 } },
};

/**
 * Per character × hat: draw the vector hat scaled (sx, sy) with its bottom edge on row `bottom`, centered on the
 * hat anchor. For the knight's afro: the New Year’s Party Hat perches on top like the party hat, and the Cozy Knit
 * Beanie is pulled down over the whole head (wide enough to cover it).
 */
export const HAT_FIT: Partial<Record<AvatarId, Record<string, { sx: number; sy: number; bottom: number }>>> = {
  knight: {
    new_year_hat: { sx: 0.76, sy: 0.76, bottom: 6.7 },
    cozy_beanie: { sx: 1.3, sy: 1.05, bottom: 10.5 },
  },
};

export function nudge(id: AvatarId, item: string) {
  return NUDGE[id]?.[item] ?? {};
}

// The mage's own hat, the knight's helmet, the ranger's hood… are built-in pieces (pieces.ts): a worn hat replaces them.
