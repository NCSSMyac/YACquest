import { describe, expect, it } from 'vitest';
import { GRIDS } from '../components/Sprite';
import { ACCESSORY_ART, HAT_ART } from '../components/cosmetics/art';
import { STAFF_ACCESSORY_ART, STAFF_HAT_ART } from '../components/cosmetics/staffArt';
import { composeLayers } from '../components/cosmetics/compose';
import {
  BODIES, CHARACTER_PIECES, ITEM_REGIONS, REGION_Z, characterGrid, drawnItems, itemRegions, visibleBaseLayers,
} from '../components/cosmetics/pieces';
import type { AvatarId } from '../types';

const CHARS: AvatarId[] = ['yak', 'unicorn', 'dragon', 'knight', 'mage', 'ranger', 'golden_yak'];
const HATS = [...Object.keys(HAT_ART), ...Object.keys(STAFF_HAT_ART)];
const ACCS = [...Object.keys(ACCESSORY_ART), ...Object.keys(STAFF_ACCESSORY_ART), 'sparkles'];
const t = (s: string) => Date.parse(s);

describe('visibleBaseLayers: costumes replace built-in pieces', () => {
  it('knight + hat hides the helmet; + scarf hides the gorget; + held item hides the shield; nothing = all shown', () => {
    expect(visibleBaseLayers('knight', [])).toEqual(['shield', 'gorget', 'helmet']);
    expect(visibleBaseLayers('knight', ['holiday_hat'])).toEqual(['shield', 'gorget']);
    expect(visibleBaseLayers('knight', ['harvest_scarf'])).toEqual(['shield', 'helmet']);
    expect(visibleBaseLayers('knight', ['kwanzaa_scarf'])).toEqual(['shield', 'helmet']);
    expect(visibleBaseLayers('knight', ['latte_aplus'])).toEqual(['gorget', 'helmet']);
    expect(visibleBaseLayers('knight', ['cozy_beanie', 'latte_aplus'])).toEqual(['gorget']);
    expect(visibleBaseLayers('knight', ['sparkles'])).toEqual(['shield', 'gorget', 'helmet']);
    expect(visibleBaseLayers('mage', ['new_year_hat'])).toEqual(['robe-collar']);
    expect(visibleBaseLayers('ranger', ['crown'])).toEqual([]);
    expect(visibleBaseLayers('yak', ['bowtie'])).toEqual([]);
    expect(visibleBaseLayers('dragon', ['crown', 'medal'])).toEqual([]);
  });

  it('an out-of-season hat is not drawn, so it does not hide the helmet', () => {
    const look = { hat: 'holiday_hat' };
    const july = t('2027-07-04T12:00:00-04:00');
    const dec = t('2026-12-10T12:00:00-05:00');
    expect(visibleBaseLayers('knight', drawnItems(look, july))).toContain('helmet');
    expect(visibleBaseLayers('knight', drawnItems(look, dec))).not.toContain('helmet');
    const off = composeLayers('knight', look, july);
    expect(off).toHaveLength(1);
    expect(off[0].pieces).toContain('helmet');
    expect(off[0].grid).toEqual(GRIDS.knight);
    expect(composeLayers('knight', look, dec)[0].pieces).not.toContain('helmet');
  });

  it('every wearable item has a region entry that matches where it is drawn', () => {
    for (const id of [...HATS, ...ACCS]) expect(ITEM_REGIONS[id], id).toBeDefined();
    for (const id of HATS) expect(itemRegions(id), id).toEqual(['head-top']);
    for (const [id, a] of Object.entries({ ...ACCESSORY_ART, ...STAFF_ACCESSORY_ART }) as [string, { anchor?: string }][]) {
      const want = a.anchor === 'side' ? 'hand' : a.anchor === 'eye' ? 'face' : 'neck';
      expect(itemRegions(id), id).toContain(want);
    }
  });
});

describe('character bodies and pieces', () => {
  it('body + every piece is exactly the classic sprite (wearing nothing looks unchanged)', () => {
    for (const c of CHARS) {
      expect(BODIES[c], c).toHaveLength(32);
      for (const row of BODIES[c]) expect(row, c).toHaveLength(32);
      const all = CHARACTER_PIECES[c].map((p) => p.name);
      expect(characterGrid(c, all), c).toEqual(GRIDS[c]);
      expect(composeLayers(c, {})[0].grid, c).toEqual(GRIDS[c]);
    }
  });

  it('every character keeps a non-empty head and torso with all pieces removed', () => {
    const ink = (g: string[], y0: number, y1: number) => g.slice(y0, y1 + 1).join('').replace(/\./g, '').length;
    for (const c of CHARS) {
      const bare = characterGrid(c, []);
      expect(ink(bare, 4, 17), `${c} head`).toBeGreaterThan(120);
      expect(ink(bare, 18, 30), `${c} torso`).toBeGreaterThan(120);
      // the face is still there (eyes = the 'w' highlight next to dark pupils)
      expect(bare.slice(8, 18).join(''), c).toMatch(/w/);
    }
  });

  it('every piece actually draws something and names a known region', () => {
    for (const c of CHARS)
      for (const p of CHARACTER_PIECES[c]) {
        expect(REGION_Z[p.region], `${c} ${p.name}`).toBeDefined();
        expect(p.grid.join('').replace(/\./g, '').length, `${c} ${p.name}`).toBeGreaterThan(0);
      }
  });
});

describe('composeLayers: no item drawn together with the piece it replaces', () => {
  it('each character × hat/accessory: covered pieces are gone, the item layer is there, z-order holds', () => {
    for (const c of CHARS)
      for (const [slot, ids] of [['hat', HATS], ['accessory', ACCS]] as const)
        for (const id of ids) {
          const layers = composeLayers(c, { [slot]: id, background: 'meadow' }, null);
          const char = layers.find((l) => l.pieces)!;
          const regions = new Set(itemRegions(id));
          const clash = CHARACTER_PIECES[c].filter((p) => char.pieces!.includes(p.name) && regions.has(p.region));
          expect(clash, `${c} ${id}`).toEqual([]);
          expect(layers.some((l) => l.item === id), `${c} ${id}`).toBe(true);
          expect(layers.indexOf(char), `${c} ${id}`).toBe(1); // background, then the character
        }
  });

  it('draws background < body < neck/face < head-top < held', () => {
    const order = (look: Record<string, string>) => composeLayers('knight', look, null).map((l) => l.item ?? (l.pieces ? 'body' : 'bg'));
    expect(order({ background: 'castle', hat: 'crown', accessory: 'medal' })).toEqual(['bg', 'body', 'medal', 'crown']);
    expect(order({ background: 'castle', hat: 'crown', accessory: 'gatekeeper_monocle' })).toEqual(['bg', 'body', 'gatekeeper_monocle', 'crown']);
    expect(order({ background: 'moonlit_nook', hat: 'cozy_beanie', accessory: 'latte_aplus' })).toEqual(['bg', 'body', 'cozy_beanie', 'latte_aplus']);
  });

  it('hats sit on the bare head: their bottom edge reaches the hair, not above the old helmet', () => {
    for (const c of ['knight', 'ranger'] as const) {
      const bare = characterGrid(c, []);
      const top = bare.findIndex((r) => /[^.]/.test(r.slice(6, 26)));
      const hat = composeLayers(c, { hat: 'crown' }, null).find((l) => l.item === 'crown')!;
      expect(hat.y + hat.grid.length - 1, c).toBeGreaterThanOrEqual(top + 1);
    }
  });
});
