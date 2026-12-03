/**
 * Builds the pixel layers for a character wearing a look: background → character → items, back to front
 * (torso < neck < face < head-top < held; see REGION_Z in pieces.ts). The character layer leaves out any
 * built-in piece (knight's helmet, mage's hat, ranger's hood, yak's collar…) whose region a drawn item covers,
 * so the item replaces it instead of stacking on top (visibleBaseLayers()).
 * Every avatar (Avatar.tsx and the canvas share/recap/Wrapped/quest cards) is drawn from these layers.
 * Pure data (no React) so tests and the art preview script can use it too.
 */
import { CAMPUSES, type CampusId } from '../../config';
import type { AvatarId, Look } from '../../types';
import { GRIDS, PALETTE } from '../Sprite';
import { ACCESSORY_ART, EXTRA_PALETTE, HAT_ANCHOR, HAT_ART, HAT_FIT, NECK_ANCHOR, SPARKLES, nudge } from './art';
import { REGION_Z, characterGrid, drawnItems, itemRegions, visibleBaseLayers } from './pieces';
import { FRAME, backgroundGrid, backgroundVec, campusPalette } from './backgrounds';
import { drawVec, type VecArt } from './vector';
import { EYE_ANCHOR, SIDE_ANCHOR, STAFF_ACCESSORY_ART, STAFF_HAT_ART } from './staffArt';
import { wearableLook } from '../../lib/seasonal';
import { accessoriesOf, joinAccessories } from '../../lib/accessories';

export { FRAME };

export interface Layer {
  grid: string[];
  x: number;
  y: number;
  /** Seconds of delay for a twinkling layer (sparkles); undefined = static. */
  twinkle?: number;
  /** 0034: draw this vector art (same units, top-left at x/y) instead of `grid`; `grid` is the pixel fallback. */
  vec?: VecArt;
  /** Vector layers only: stretch the art by [sx, sy] (HAT_FIT). */
  vs?: [number, number];
  /** The character layer: the built-in pieces drawn in it (pieces.ts). */
  pieces?: string[];
  /** A wardrobe item's layer: its id. */
  item?: string;
}

export const ALL_COLORS: Record<string, string> = { ...PALETTE, ...EXTRA_PALETTE };

export function paletteFor(campus?: CampusId): Record<string, string> {
  const color = CAMPUSES.find((c) => c.id === campus)?.color ?? '#0b2a5b';
  return { ...ALL_COLORS, ...campusPalette(color) };
}

const width = (g: string[]) => Math.max(...g.map((r) => r.length));
const artW = (a: { grid: string[]; vec?: VecArt }) => a.vec?.w ?? width(a.grid);
const artH = (a: { grid: string[]; vec?: VecArt }) => a.vec?.h ?? a.grid.length;

/**
 * 0041: seasonal holiday items are only drawn while their holiday's window is open at `at` (wearableLook()), so a
 * stale saved outfit never shows them: that slot is simply empty. Pass `at = null` to draw everything (art previews).
 */
export function composeLayers(id: AvatarId, lookIn?: Look, at: Date | number | null = Date.now()): Layer[] {
  const look = at === null ? lookIn : wearableLook(lookIn, at);
  const layers: Layer[] = [];
  const char = GRIDS[id] ? id : 'yak';
  const bg = look?.background ? backgroundGrid(look.background) : null;
  if (bg) layers.push({ grid: bg, x: FRAME.x, y: FRAME.y, vec: backgroundVec(look!.background!) });

  // Staff-only items (0020) are looked up after the participant ones; the server decides who may wear them.
  const hat = look?.hat ? HAT_ART[look.hat] ?? STAFF_HAT_ART[look.hat] : undefined;
  // 0042: several accessories, as long as they don't clash (lib/accessories); each one is drawn
  const accs = accessoriesOf(look?.accessory);
  const isDrawn = (a: string) => a === 'sparkles' || !!(STAFF_ACCESSORY_ART[a] ?? ACCESSORY_ART[a]);
  const drawnAccs = accs.filter(isDrawn);
  // only items that are really drawn here can replace a built-in piece (look is already wearable at `at`)
  const pieces = visibleBaseLayers(char, drawnItems({ hat: hat ? look!.hat : undefined, accessory: joinAccessories(drawnAccs) }, null));
  layers.push({ grid: characterGrid(char, pieces, hat ? look!.hat : undefined), x: 0, y: 0, pieces });

  const items: (Layer & { z: number })[] = [];
  const z = (item: string) => Math.max(0.5, ...itemRegions(item).map((r) => REGION_Z[r]));
  for (const acc of drawnAccs) {
    if (acc === 'sparkles') {
      for (const s of SPARKLES) items.push({ grid: s.grid, x: s.x, y: s.y, twinkle: s.delay, item: acc, z: z(acc) });
    } else if (STAFF_ACCESSORY_ART[acc]) {
      const art = STAFF_ACCESSORY_ART[acc];
      const w = width(art.grid);
      const n = nudge(char, acc);
      let at: { x: number; y: number };
      if (art.anchor === 'eye') {
        const e = EYE_ANCHOR[char];
        at = { x: e.x - 2, y: e.y - 2 };
      } else if (art.anchor === 'side') {
        at = SIDE_ANCHOR[char];
      } else {
        const a = NECK_ANCHOR[char];
        at = { x: a.x - Math.floor(w / 2), y: a.y + (art.sink ?? 0) };
      }
      items.push({ grid: art.grid, x: at.x + (n.x ?? 0), y: at.y + (n.y ?? 0), item: acc, z: z(acc) });
    } else if (ACCESSORY_ART[acc]) {
      const art = ACCESSORY_ART[acc];
      const n = nudge(char, acc);
      if (art.anchor === 'side') {
        // 0028 Diya and the other held pieces: beside the character, on the left
        const e = SIDE_ANCHOR[char];
        items.push({ grid: art.grid, x: e.x + (n.x ?? 0), y: e.y + (art.sink ?? 0) + (n.y ?? 0), vec: art.vec, item: acc, z: z(acc) });
      } else {
        const a = NECK_ANCHOR[char];
        items.push({ grid: art.grid, x: a.x - Math.floor(artW(art) / 2) + (n.x ?? 0), y: a.y + (art.sink ?? 0) + (n.y ?? 0), vec: art.vec, item: acc, z: z(acc) });
      }
    }
  }

  if (hat && look?.hat) {
    const a = HAT_ANCHOR[char];
    const n = nudge(char, look.hat);
    // vector hats center exactly on the anchor column (x + 0.5 = middle of that pixel); HAT_FIT scales + seats a few
    const fit = hat.vec ? HAT_FIT[char]?.[look.hat] : undefined;
    if (fit && hat.vec) {
      const w = hat.vec.w * fit.sx;
      const h = hat.vec.h * fit.sy;
      items.push({ grid: hat.grid, x: a.x + 0.5 - w / 2, y: fit.bottom - h, vec: hat.vec, vs: [fit.sx, fit.sy], item: look.hat, z: z(look.hat) });
    } else {
      const x = hat.vec ? a.x + 0.5 - hat.vec.w / 2 : a.x - Math.floor(width(hat.grid) / 2);
      items.push({ grid: hat.grid, x: x + (n.x ?? 0), y: a.y - artH(hat) + 1 + (hat.sink ?? 0) + (n.y ?? 0), vec: hat.vec, item: look.hat, z: z(look.hat) });
    }
  }
  // back to front; sort is stable, so equal z keeps the order above
  items.sort((p, q) => p.z - q.z);
  for (const { z: _z, ...l } of items) layers.push(l);
  return layers;
}

/** Flattens layers into a FRAME-sized grid of colors (null = transparent). Used by the preview script/tests.
 * Vector layers contribute their pixel fallback grid here; real renderers draw them with drawLayers(). */
export function flatten(layers: Layer[], palette: Record<string, string>): (string | null)[][] {
  const out: (string | null)[][] = Array.from({ length: FRAME.h }, () => Array(FRAME.w).fill(null));
  for (const l of layers)
    l.grid.forEach((row, dy) =>
      [...row].forEach((ch, dx) => {
        const fx = Math.floor(l.x) + dx - FRAME.x; // vector hats may sit on a half pixel
        const fy = Math.floor(l.y) + dy - FRAME.y;
        const c = palette[ch];
        if (c && fy >= 0 && fy < FRAME.h && fx >= 0 && fx < FRAME.w) out[fy][fx] = c;
      }),
    );
  return out;
}

/**
 * Paints layers on a canvas (share cards): the FRAME's top-left at (x, y), `scale` px per pixel.
 * Pixel layers become crisp squares; vector layers (0034) are drawn as smooth paths.
 */
export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[], palette: Record<string, string>, x: number, y: number, scale: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, FRAME.w * scale, FRAME.h * scale);
  ctx.clip();
  for (const l of layers) {
    const ox = x + (l.x - FRAME.x) * scale;
    const oy = y + (l.y - FRAME.y) * scale;
    if (l.vec) {
      drawVec(ctx, l.vec, ox, oy, scale, l.vs);
      continue;
    }
    l.grid.forEach((row, dy) =>
      [...row].forEach((ch, dx) => {
        const fx = l.x + dx - FRAME.x;
        const fy = l.y + dy - FRAME.y;
        const c = palette[ch];
        if (!c || fx < 0 || fy < 0 || fx >= FRAME.w || fy >= FRAME.h) return;
        ctx.fillStyle = c;
        ctx.fillRect(ox + dx * scale, oy + dy * scale, scale, scale);
      }),
    );
  }
  ctx.restore();
}
