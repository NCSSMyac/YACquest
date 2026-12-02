import { useEffect, useRef, useState } from 'react';
import * as api from '../../api';
import type { SeasonalHoliday } from '../../config';
import { aboutFor, backChip, collectedText, editionStars, holidayOfItem, holidayState, isNewThisYear, outOfSeasonMessage, returnsLabel, seasonalItems, shortDate, untilText, wearAgainText, wearUntil, wearableLook, wearableNow, type SeasonalState } from '../../lib/seasonal';
import { BUCKETS, BUCKET_TITLES, bucketChip, bucketCollection, bucketOf, focusUi, readUi, rowWhen, writeUi, type Bucket, type CollectionEntry, type CollectionUiState, type SeriesTiming } from '../../lib/collectionBuckets';
import { useAuth } from '../../lib/auth';
import { badgeById } from '../../lib/badges';
import { COSMETICS, cosmeticById, type CosmeticDef, type UnlockRule } from '../../lib/cosmetics';
import { errorMessage } from '../../lib/useAsync';
import { STAFF_COSMETICS, staffCosmeticById, staffRequirementText } from '../../lib/staffRewards';
import { accessoriesOf, joinAccessories, toggleAccessory, wears } from '../../lib/accessories';
import type { CosmeticSlot, Look, StaffRewards } from '../../types';
import { Avatar, CosmeticIcon } from '../Avatar';
import { ErrorText, Loading, Modal, Panel, useToast } from '../ui';
import { useEventRewards } from '../../lib/useEventRewards';
import { collectionGroups, collectionProgress, type CollectionGroup } from '../../lib/collection';
import { useAsync } from '../../lib/useAsync';

const SECTIONS: { slot: CosmeticSlot; title: string }[] = [
  { slot: 'hat', title: 'Hats' },
  { slot: 'accessory', title: 'Jewelry' },
  { slot: 'background', title: 'Backgrounds' },
];

export function requirementText(rule: UnlockRule): string {
  switch (rule.type) {
    case 'free':
      return 'Free for everyone';
    case 'points':
      return `Reach ${rule.min} points`;
    case 'badge':
      return `Earn the ${badgeById(rule.id)?.name ?? rule.id} badge`;
    case 'badges':
      return `Collect ${rule.min} badges`;
    case 'seasonal':
      return 'Limited time';
    case 'event':
      return 'Event exclusive';
  }
}

// 0034: limited-edition event outfits + seasonal items share ONE "Collection" tab (first).
type Cat = CosmeticSlot | 'collection' | 'council' | 'hero';
const CAT_IDS: string[] = ['collection', 'hat', 'accessory', 'background', 'council', 'hero', 'limited', 'seasonal'];
/** Deep link: /prize?tab=wardrobe&cat=collection (old links ?cat=limited / ?cat=seasonal open Collection too). */
export const isWardrobeCat = (v: string | null): boolean => !!v && CAT_IDS.includes(v);
const toCat = (v: string | null | undefined): Cat | null => (!v || !CAT_IDS.includes(v) ? null : v === 'limited' || v === 'seasonal' ? 'collection' : (v as Cat));
const REGULAR = COSMETICS.filter((c) => c.rule.type !== 'seasonal' && c.rule.type !== 'event');
/** Seasonal + limited items: OWNED ones also appear in their slot tab (Hats / Jewelry / Backgrounds), after the regular items. */
const COLLECTIBLES = COSMETICS.filter((c) => c.rule.type === 'seasonal' || c.rule.type === 'event');

/** 0041: item id → seasons it was collected in ('2026-27'), from claim_seasonal_items(). */
type Seasons = Record<string, string[]>;

const sameLook = (a?: Look, b?: Look) =>
  (a?.hat ?? '') === (b?.hat ?? '') && [...accessoriesOf(a?.accessory)].sort().join(',') === [...accessoriesOf(b?.accessory)].sort().join(',') && (a?.background ?? '') === (b?.background ?? '');
/** 0042: draft + one item tapped → the new draft and the accessories that came off to make room. */
function wearToggle(d: Look, c: Pick<CosmeticDef, 'id' | 'slot'>): { look: Look; removed: string[] } {
  if (c.slot !== 'accessory') return { look: { ...d, [c.slot]: d[c.slot] === c.id ? undefined : c.id }, removed: [] };
  const { ids, removed } = toggleAccessory(accessoriesOf(d.accessory), c.id);
  return { look: { ...d, accessory: joinAccessories(ids) }, removed };
}
const itemNameOf = (id: string) => cosmeticById(id)?.name ?? staffCosmeticById(id)?.name ?? id;
/** "Candy Cane" / "Candy Cane and Diya" */
const namesText = (ids: string[]) => (ids.length > 1 ? `${ids.slice(0, -1).map(itemNameOf).join(', ')} and ${itemNameOf(ids[ids.length - 1])}` : ids.map(itemNameOf).join(''));

/** `staff` (0020): the caller's staff rewards — only ever non-null for admins/chairs; adds the Council + Hero sections. */
export function WardrobePanel({ unlocks, error, staff, initialCat, focus }: {
  unlocks: string[] | null;
  error?: string | null;
  staff?: StaffRewards | null;
  initialCat?: string | null;
  /** Collection deep link: 'seasonal:<holiday id>' / 'event:<set id>' (?holiday= / ?set=): opens and expands it. */
  focus?: string | null;
}) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  // 0041: out-of-window seasonal items are never in the draft (a stale saved outfit just drops them).
  const [draft, setDraft] = useState<Look>(wearableLook(user?.look) ?? {});
  const [seasons, setSeasons] = useState<Seasons>({});
  /** 0041: the gentle "can be worn Nov 30 – Dec 31" note under a slot list (after tapping an out-of-window item). */
  const [note, setNote] = useState<{ itemId: string; text: string } | null>(null);
  /** 0042: "Took off the Candy Cane to make room for the Dreidel." after a swap. */
  const [swap, setSwap] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 0033: NEW limited items → open on the Limited tab; remember which were new for the NEW tags, then mark them seen.
  const rewards = useEventRewards();
  const fresh = useRef<Set<string> | null>(null);
  if (fresh.current === null && rewards.unseen.length) fresh.current = new Set(rewards.unseen);
  // Default stays Hats, unless there are NEW items (then the Collection).
  const [cat, setCat] = useState<Cat>(toCat(initialCat) ?? (focus || rewards.unseen.length ? 'collection' : 'hat'));
  const campaigns = useAsync(() => api.listRewardCampaigns().catch(() => []), []);
  // Compact Collection: is a limited series live (scoreboard window) or teased (≤ 14 days)? Older servers → neither.
  const timing = useAsync<SeriesTiming>(
    () => Promise.all([api.rewardScoreboard().catch(() => null), api.rewardTeaser().catch(() => [])]).then(([live, upcoming]) => ({ live, upcoming })),
    [],
  );
  const markSeen = rewards.markSeen;
  const hasUnseen = rewards.unseen.length > 0;
  // NEW items can arrive a moment after the Wardrobe opens: jump to the Collection unless a tab was picked.
  const picked = useRef(!!toCat(initialCat));
  useEffect(() => {
    if (hasUnseen && !picked.current) setCat('collection');
    if (hasUnseen) markSeen();
  }, [hasUnseen, markSeen]);
  const [about, setAbout] = useState<SeasonalHoliday | null>(null);
  const saved = wearableLook(user?.look);
  // 0028: opening the Wardrobe claims any seasonal item whose window is open today (the list reloads itself).
  const claimed = useRef(false);
  useEffect(() => {
    if (claimed.current || !user) return;
    claimed.current = true;
    api.claimSeasonalItems().then((r) => setSeasons(r.seasons ?? {}), () => {});
  }, [user]);
  useEffect(() => {
    setDraft(saved ?? {});
  }, [saved?.hat, saved?.accessory, saved?.background]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return null;
  if (!unlocks) return error ? <ErrorText error={error} /> : <Loading lines={4} />;
  const have = new Set([...unlocks, ...(staff?.unlocks ?? [])]);
  const dirty = !sameLook(draft, saved);

  const toggle = (c: Pick<CosmeticDef, 'id' | 'slot'>) => {
    if (!have.has(c.id)) return;
    // 0041: an owned seasonal item outside its holiday's window can't be tried on: explain instead.
    const h = holidayOfItem(c.id);
    if (h && !wearableNow(c.id)) {
      setNote({ itemId: c.id, text: outOfSeasonMessage(h) });
      return;
    }
    setNote(null);
    setErr(null);
    const { look, removed } = wearToggle(draft, c);
    setDraft(look);
    // 0042: accessories that clash with the new one come off; say so in one line
    setSwap(removed.length ? `Took off ${namesText(removed)} to make room for ${itemNameOf(c.id)}.` : null);
  };

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await api.equipLook(draft);
      await refresh();
      toast('Looking sharp! Your new look is saved.', 'success');
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }

  const council = STAFF_COSMETICS.filter((c) => c.rule.type !== 'hero');
  const heroItems = STAFF_COSMETICS.filter((c) => c.rule.type === 'hero');
  const groups = collectionGroups(have, campaigns.data);
  const progress = collectionProgress(groups);
  // A NEW item's group (or the deep link) gets opened in the Collection.
  const freshGroup = fresh.current ? groups.find((g) => g.items.some((c) => fresh.current!.has(c.id)))?.key ?? null : null;
  const focusTarget = focus ?? freshGroup;
  const cats: { id: Cat; label: string; got: number; total: number }[] = [
    // 0034: Limited (event outfits) + Seasonal on one collectible shelf, first
    { id: 'collection' as Cat, label: '⭐ Collection', got: progress.got, total: progress.total },
    ...SECTIONS.map((sec) => {
      const items = REGULAR.filter((c) => c.slot === sec.slot);
      return { id: sec.slot as Cat, label: sec.title, got: items.filter((c) => have.has(c.id)).length, total: items.length };
    }),
    ...(staff
      ? [
          { id: 'council' as Cat, label: '🏛️ Council', got: council.filter((c) => have.has(c.id)).length, total: council.length },
          { id: 'hero' as Cat, label: '🦸 Hero', got: heroItems.filter((c) => have.has(c.id)).length, total: heroItems.length },
        ]
      : []),
  ];
  const current = cats.some((c) => c.id === cat) ? cat : 'hat';
  const section = SECTIONS.find((sec) => sec.slot === current);

  return (
    <div className="stack">
      <Panel tone="gold" className="adm-item">
        <div className="row" style={{ alignItems: 'center', gap: 14 }}>
          <div style={{ border: 'var(--px) solid var(--navy-900)', background: 'var(--paper)', boxShadow: 'var(--shadow)', lineHeight: 0, flex: 'none' }}>
            <Avatar id={user.avatar} look={draft} campus={user.campus} size={112} hero={!!staff?.isHero} />
          </div>
          <div className="stack" style={{ gap: 8, minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 14 }}>Tap an item to try it on. Tap it again to take it off.</span>
            <button className="btn green" onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : dirty ? 'Save look' : 'Saved'}</button>
            {dirty && (
              <button className="btn ghost small" onClick={() => { setSwap(null); setDraft(saved ?? {}); }} disabled={busy}>Undo</button>
            )}
          </div>
        </div>
        <p className="wd-swap-note" role="status" aria-live="polite">{swap ?? ''}</p>
        <ErrorText error={err} />
      </Panel>

      <div className="chip-tabs" role="tablist" aria-label="Wardrobe categories">
        {cats.map((c) => (
          <button key={c.id} type="button" role="tab" id={`wd-tab-${c.id}`} aria-selected={current === c.id} aria-controls="wd-panel" onClick={() => { picked.current = true; setCat(c.id); }}>
            {c.label} <span className="count">{c.got}/{c.total}</span>
          </button>
        ))}
      </div>

      <div id="wd-panel" role="tabpanel" aria-labelledby={`wd-tab-${current}`}>
        {section && (
          <Panel>
            {section.slot === 'accessory' && (
              <p className="muted wd-multi-tip">Wear a few at once: one at your neck, one in your hand, plus an aura. Picking one that’s in the same spot swaps it.</p>
            )}
            <div role={section.slot === 'accessory' ? 'group' : 'radiogroup'} aria-label={section.title} className="tile-grid">
              <Tile multi={section.slot === 'accessory'} selected={!draft[section.slot]} onClick={() => { setNote(null); setSwap(null); setDraft((d) => ({ ...d, [section.slot]: undefined })); }} label={section.slot === 'accessory' ? 'None (take all off)' : 'None'}>
                <div style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', fontSize: 26, fontWeight: 800, color: 'var(--text-soft)' }} aria-hidden>∅</div>
              </Tile>
              {[...REGULAR.filter((c) => c.slot === section.slot), ...COLLECTIBLES.filter((c) => c.slot === section.slot && have.has(c.id))].map((c) => {
                const locked = !have.has(c.id);
                const h = holidayOfItem(c.id);
                // 0041: owned seasonal items outside their window: greyed, "Back Dec 1", tap = explanation
                const away = !locked && !!h && !wearableNow(c.id);
                const until = !locked && h ? wearUntil(c.id) : null;
                const hint = locked ? requirementText(c.rule) : away && h ? backChip(h) : until ? `Wear until ${shortDate(until)}` : c.rule.type === 'event' ? '★ Collection' : undefined;
                return (
                  <Tile key={c.id} multi={c.slot === 'accessory'} selected={!away && wears(draft, c.slot, c.id)} locked={locked} away={away} onClick={() => toggle(c)} label={c.name} hint={hint}
                    isNew={isNewThisYear(c)} stars={h && !locked ? seasons[c.id] : undefined}>
                    <span style={{ position: 'relative', display: 'inline-block', lineHeight: 0 }}>
                      <CosmeticIcon id={c.id} size={44} campus={user.campus} locked={locked || away} />
                      {locked && <LockGlyph />}
                    </span>
                  </Tile>
                );
              })}
            </div>
            {note && cosmeticById(note.itemId)?.slot === section.slot && (
              <div className="wear-note" role="status">
                <span aria-hidden="true" className="wear-note-icon">🗓️</span>
                <p>
                  <b>{cosmeticById(note.itemId)?.name}</b> is safe in your Collection. {note.text}
                </p>
                <div className="wear-note-actions">
                  {holidayOfItem(note.itemId) && (
                    <button type="button" className="btn small ghost" onClick={() => setAbout(holidayOfItem(note.itemId)!)}>
                      <span aria-hidden="true">ⓘ </span>About<span className="sr-only"> {holidayOfItem(note.itemId)!.name}</span>
                    </button>
                  )}
                  <button type="button" className="btn small" onClick={() => setNote(null)}>OK</button>
                </div>
              </div>
            )}
          </Panel>
        )}
        {current === 'collection' && (
          <CollectionSection groups={groups} progress={progress} timing={timing.data ?? {}} focus={focusTarget} have={have} draft={draft} campus={user.campus} fresh={fresh.current} seasons={seasons} onToggle={toggle} onAbout={setAbout}
            onWearAll={(g) => { setSwap(null); setDraft((d) => g.items.filter((c) => have.has(c.id) && wearableNow(c.id)).reduce((l, c) => (wears(l, c.slot, c.id) ? l : wearToggle(l, c).look), d)); }} />
        )}
        {staff && current === 'council' && (
          <StaffSection
            title="🏛️ Council wardrobe"
            note="Staff only. Earned from your YAC staff work (all-time) or granted by a YACquest Chair."
            items={council}
            have={have}
            draft={draft}
            campus={user.campus}
            onToggle={toggle}
          />
        )}
        {staff && current === 'hero' && (
          <StaffSection
            title="🦸 Hero of the Week"
            note={staff.isHero ? 'You’re the reigning Hero of the Week! These are yours until the next hero is crowned.' : 'Only for the reigning Hero of the Week. YACquest Chairs crown a hero at YAC meetings.'}
            items={heroItems}
            have={have}
            draft={draft}
            campus={user.campus}
            onToggle={toggle}
            gold={staff.isHero}
          />
        )}
      </div>
      {about && <AboutModal holiday={about} have={have} campus={user.campus} seasons={seasons} onClose={() => setAbout(null)} />}
    </div>
  );
}

// ───────────── 0034 Collection (limited event outfits + seasonal) ─────────────

function StateChip({ st, holiday }: { st: SeasonalState; holiday?: SeasonalHoliday }) {
  if (st.kind === 'available') return <span className="chip seasonal-chip">Limited time!</span>;
  if (st.kind === 'owned') return <span className="chip neutral">In your Collection</span>;
  return <span className="chip neutral seasonal-returns">{returnsLabel(st, Date.now(), holiday)}</span>;
}

type Campus = Parameters<typeof CosmeticIcon>[0]['campus'];

interface ShelfProps {
  have: Set<string>;
  draft: Look;
  campus: Campus;
  fresh: Set<string> | null;
  /** 0041: edition stars. */
  seasons: Seasons;
  onToggle: (c: Pick<CosmeticDef, 'id' | 'slot'>) => void;
  onAbout: (h: SeasonalHoliday) => void;
  onWearAll: (g: CollectionGroup) => void;
}

/**
 * Compact Collection: "Open now" (full cards) and "Opening soon" (rows) first, expanded; "Coming later this year"
 * and "Past · returns next year" collapsed into one header row each (count + thumbnails). Inside a section each
 * holiday is one row; tapping it expands its items + About (one at a time). Open/closed state is remembered for
 * the browser session. Owned items are also in the Hats / Jewelry / Backgrounds tabs, so equipping never needs
 * this list.
 */
function CollectionSection({ groups, progress, timing, focus, ...shelf }: ShelfProps & {
  groups: CollectionGroup[];
  progress: { got: number; total: number };
  timing: SeriesTiming;
  /** Deep link (?holiday= / ?set=) or the group of a NEW item. */
  focus: string | null;
}) {
  const pct = progress.total ? Math.round((100 * progress.got) / progress.total) : 0;
  const sections = bucketCollection(groups, timing);
  const [ui, setUi] = useState<CollectionUiState>(() => focusUi(readUi(), sections, focus));
  const update = (fn: (u: CollectionUiState) => CollectionUiState) =>
    setUi((u) => {
      const next = fn(u);
      writeUi(next);
      return next;
    });
  // Deep link / NEW item: open its section + row once, then scroll to it.
  const focused = useRef<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const focusBucket = focus ? bucketOf(sections, focus) : null;
  useEffect(() => {
    if (!focus || !focusBucket || focused.current === focus) return;
    focused.current = focus;
    update((u) => focusUi(u, sections, focus));
    setFlash(focus);
    const t = setTimeout(() => document.getElementById(`coll-${focus}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 120);
    const t2 = setTimeout(() => setFlash(null), 2400);
    return () => { clearTimeout(t); clearTimeout(t2); };
  }, [focus, focusBucket]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSection = (b: Bucket) => update((u) => ({ ...u, open: { ...u.open, [b]: !u.open[b] } }));
  const toggleRow = (key: string) => update((u) => ({ ...u, row: u.row === key ? null : key }));

  return (
    <div className="stack collection">
      <Panel tone="gold" className="coll-progress compact">
        <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>🏆</span>
        <p className="coll-progress-title">Collected {progress.got} / {progress.total}</p>
        <div className="coll-meter" role="progressbar" aria-label="Collection progress" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.got}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </Panel>
      {BUCKETS.map((b) => {
        const list = sections[b];
        if (!list.length) return null;
        const open = ui.open[b];
        const got = list.reduce((n, e) => n + e.group.owned, 0);
        const total = list.reduce((n, e) => n + e.group.total, 0);
        const thumbs = list.flatMap((e) => e.group.items).slice(0, 7);
        return (
          <section key={b} className={`coll-sec ${b}${open ? ' open' : ''}`} aria-labelledby={`coll-sec-${b}`}>
            <h2 className="coll-sec-h">
              <button type="button" id={`coll-sec-${b}`} className="coll-sec-head" aria-expanded={open} aria-controls={`coll-sec-body-${b}`} onClick={() => toggleSection(b)}>
                <span className="coll-sec-title">{BUCKET_TITLES[b]}</span>
                <span className="coll-sec-count chip neutral" aria-label={`${list.length} ${list.length === 1 ? 'set' : 'sets'}, ${got} of ${total} items collected`}>{list.length}</span>
                {!open && (
                  <span className="coll-sec-thumbs" aria-hidden="true">
                    {thumbs.map((c) => <CosmeticIcon key={c.id} id={c.id} size={22} campus={shelf.campus} locked={!shelf.have.has(c.id)} />)}
                  </span>
                )}
                <span className="coll-chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
              </button>
            </h2>
            {open && (
              <div id={`coll-sec-body-${b}`} className={b === 'now' ? 'stack coll-now' : 'coll-rows'}>
                {b === 'now'
                  ? (
                    <>
                      {list.filter((e) => e.group.kind === 'event').map((e) => <OpenCard key={e.group.key} entry={e} flash={flash === e.group.key} {...shelf} />)}
                      {list.some((e) => e.group.kind !== 'event') && (
                        <div className="coll-rows coll-open-list">
                          {list.filter((e) => e.group.kind !== 'event').map((e) => <OpenCard key={e.group.key} entry={e} flash={flash === e.group.key} flat {...shelf} />)}
                        </div>
                      )}
                    </>
                  )
                  : (
                    <ul className="coll-row-list">
                      {list.map((e) => (
                        <HolidayRow key={e.group.key} entry={e} expanded={ui.row === e.group.key} flash={flash === e.group.key} onExpand={() => toggleRow(e.group.key)} {...shelf} />
                      ))}
                    </ul>
                  )}
              </div>
            )}
          </section>
        );
      })}
      <p className="muted seasonal-tip">Limited outfits are yours to keep. Holiday items are yours to keep in your Collection, wearable every year during the holiday. Items you own are also under Hats, Jewelry and Backgrounds. Tip: press and hold an item to read what it honors.</p>
    </div>
  );
}

/** The wooden shelf of tiles: owned → tap to try on; locked → About (seasonal). */
function Shelf({ g, have, draft, campus, fresh, seasons, onToggle, onAbout, compact }: ShelfProps & { g: CollectionGroup; compact?: boolean }) {
  const st = g.holiday ? holidayState(g.holiday, g.owned > 0) : null;
  // 0041: owned holiday items outside their window stay on the shelf, greyed with "Back Dec 1"; tap = About.
  const away = !!g.holiday && st?.kind !== 'available';
  return (
    <div role="group" aria-label={`${g.title} items`} className={`coll-shelf${compact ? ' compact' : ''}`}>
      {g.items.map((c) => {
        const locked = !have.has(c.id);
        const out = !locked && away;
        const hint = locked ? (g.kind === 'event' ? 'Event exclusive' : st?.kind === 'available' ? 'Opening…' : 'Locked') : out && g.holiday ? backChip(g.holiday) : undefined;
        return (
          <SeasonalTile key={c.id} selected={!out && wears(draft, c.slot, c.id)} locked={locked} away={out} label={c.name} hint={hint}
            isNew={isNewThisYear(c)} stars={g.holiday && !locked ? seasons[c.id] : undefined}
            onTap={() => (locked || out ? (g.holiday ? onAbout(g.holiday) : undefined) : onToggle(c))} onLongPress={() => g.holiday && onAbout(g.holiday)}
            lockedNote={g.holiday ? ' (opens About this item)' : ' (locked: event exclusive)'}>
            <span aria-hidden="true" style={{ position: 'relative', display: 'inline-block', lineHeight: 0 }}>
              <CosmeticIcon id={c.id} size={compact ? 36 : 44} campus={campus} locked={locked || out} />
              {locked && <LockGlyph />}
              {!locked && fresh?.has(c.id) && <span className="new-dot tile" aria-hidden="true">NEW</span>}
            </span>
          </SeasonalTile>
        );
      })}
    </div>
  );
}

/** 0041: tiny gold edition stars ("★ 26", "★ 26 ★ 27", "★×4") under an owned holiday item. */
function EditionStars({ seasons }: { seasons?: string[] }) {
  const text = editionStars(seasons);
  if (!text) return null;
  return (
    <span className="ed-stars">
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{collectedText(seasons)}</span>
    </span>
  );
}

/** 0041: gold "NEW THIS YEAR" ribbon on a tile (items whose newInSeason is this season). */
function NewRibbon() {
  return <span className="new-year-ribbon">NEW THIS YEAR</span>;
}

/** 0041: "1 new" next to a holiday's name. */
function NewCount({ n }: { n?: number }) {
  return n ? <span className="chip new-count">{n} new</span> : null;
}

function AboutButton({ h, onAbout }: { h: SeasonalHoliday; onAbout: (h: SeasonalHoliday) => void }) {
  return (
    <button type="button" className="btn small ghost seasonal-about-btn" onClick={() => onAbout(h)} data-holiday={h.id}>
      <span aria-hidden="true">ⓘ </span>About<span className="sr-only"> this item: {h.name}</span>
    </button>
  );
}

/** "Open now": one compact card per holiday / live campaign, items ready to try on. ⓘ = About. */
function OpenCard({ entry, flash, flat, ...shelf }: ShelfProps & { entry: CollectionEntry; flash: boolean; flat?: boolean }) {
  const { group: g, info } = entry;
  const chip = bucketChip(info);
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutId = `coll-about-${g.key.replace(/[^a-z0-9_-]/gi, '-')}`;
  return (
    <div className={`${flat ? 'coll-open-item' : 'panel coll-group'} coll-card ${g.kind}${flash ? ' coll-flash' : ''}`} id={`coll-${g.key}`}>
      {g.kind === 'event' && <span className="limited-ribbon">LIMITED EDITION · {g.set?.edition}</span>}
      <div className="coll-head">
        <h3 className="coll-title">
          <span aria-hidden="true">{g.emoji} </span>{g.kind === 'event' ? g.set?.name ?? g.title : g.title}
          <span className="coll-mini-count" aria-label={`, ${g.owned} of ${g.total} collected`}> {g.owned}/{g.total}</span>
          {g.kind === 'seasonal' && info.window && <span className="coll-wear-until">Wear until {shortDate(info.window[1])}</span>}
        </h3>
        <NewCount n={g.newCount} />
        {chip && <span className={`chip coll-close ${info.days <= 3 ? 'seasonal-chip urgent' : 'seasonal-chip'}`} title={g.kind === 'seasonal' ? rowWhen(info) : undefined}>{chip}</span>}
        {g.holiday ? (
          <button type="button" className="coll-info seasonal-about-btn" onClick={() => shelf.onAbout(g.holiday!)} data-holiday={g.holiday.id}>
            <span aria-hidden="true">ⓘ</span><span className="sr-only">About this item: {g.holiday.name}</span>
          </button>
        ) : (
          <button type="button" className="coll-info" aria-expanded={aboutOpen} aria-controls={aboutId} onClick={() => setAboutOpen((v) => !v)}>
            <span aria-hidden="true">ⓘ</span><span className="sr-only">About {g.title}</span>
          </button>
        )}
      </div>
      <Shelf g={g} compact {...shelf} />
      {g.kind === 'event' && g.owned > 1 && (
        <div className="coll-about-row">
          <button type="button" className="btn small blue" onClick={() => shelf.onWearAll(g)}>Try on the full set</button>
        </div>
      )}
      {g.kind === 'event' && aboutOpen && <p className="limited-about" id={aboutId}><b>About:</b> {g.about}</p>}
    </div>
  );
}

/** One compact row (emoji, name, dates / "Returns October", owned "2/3"); tap → its items + About. */
function HolidayRow({ entry, expanded, flash, onExpand, ...shelf }: ShelfProps & { entry: CollectionEntry; expanded: boolean; flash: boolean; onExpand: () => void }) {
  const { group: g, info } = entry;
  const chip = bucketChip(info);
  // 0041: an owned holiday that's closed: "Yours: wear it again Nov 30 – Dec 31".
  const when = g.holiday && g.owned > 0 ? wearAgainText(g.holiday) : rowWhen(info, g.kind);
  const bodyId = `coll-body-${g.key.replace(/[^a-z0-9_-]/gi, '-')}`;
  return (
    <li className={`coll-row ${info.bucket}${expanded ? ' expanded' : ''}${flash ? ' coll-flash' : ''}`} id={`coll-${g.key}`}>
      <button type="button" className="coll-row-head" aria-expanded={expanded} aria-controls={bodyId} onClick={onExpand}>
        <span className="coll-row-emoji" aria-hidden="true">{g.emoji}</span>
        <span className="coll-row-text">
          <span className="coll-row-name">{g.kind === 'event' ? `${g.set?.edition ?? g.title}` : g.title}<NewCount n={g.newCount} /></span>
          <span className="coll-row-when">{info.bucket === 'soon' && chip ? <span className="chip seasonal-chip">{chip}</span> : null}<span>{when}</span></span>
        </span>
        {info.bucket === 'soon' && (
          <span className="coll-row-thumbs" aria-hidden="true">
            {g.items.slice(0, 3).map((c) => <CosmeticIcon key={c.id} id={c.id} size={24} campus={shelf.campus} locked={!shelf.have.has(c.id)} />)}
          </span>
        )}
        <span className={`coll-row-owned${g.owned ? ' some' : ''}`} aria-label={`${g.owned} of ${g.total} collected`}>{g.owned}/{g.total}</span>
        <span className="coll-chev" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
      </button>
      {expanded && (
        <div className="coll-row-body" id={bodyId}>
          {g.kind === 'event' && <p className="coll-row-sub"><b>{g.title}</b></p>}
          <Shelf g={g} compact {...shelf} />
          <p className="coll-row-about">{g.about}</p>
          <div className="coll-about-row">
            {g.kind === 'event' && g.owned > 1 && <button type="button" className="btn small blue" onClick={() => shelf.onWearAll(g)}>Try on the full set</button>}
            {g.holiday && <AboutButton h={g.holiday} onAbout={shelf.onAbout} />}
          </div>
        </div>
      )}
    </li>
  );
}

/** Tap = try on (or About when locked); press and hold = About this item. */
function SeasonalTile({ selected, locked, away, isNew, stars, label, hint, onTap, onLongPress, children, lockedNote = ' (opens About this item)' }: {
  selected: boolean;
  locked: boolean;
  /** 0041: owned, but its holiday's window is closed (greyed, "Back Dec 1", tap = About). */
  away?: boolean;
  isNew?: boolean;
  stars?: string[];
  label: string;
  hint?: string;
  onTap: () => void;
  onLongPress: () => void;
  children: React.ReactNode;
  lockedNote?: string;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <button
      type="button"
      aria-pressed={locked || away ? undefined : selected}
      className={`panel flat seasonal-tile${selected ? ' selected' : ''}${locked ? ' locked' : ''}${away ? ' away' : ''}${isNew ? ' is-new' : ''}`}
      onPointerDown={() => {
        longPressed.current = false;
        clear();
        timer.current = setTimeout(() => {
          longPressed.current = true;
          onLongPress();
        }, 550);
      }}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (longPressed.current) {
          longPressed.current = false;
          return;
        }
        onTap();
      }}
    >
      {isNew && <NewRibbon />}
      {children}
      <span className="seasonal-tile-name">{label}</span>
      <EditionStars seasons={stars} />
      {hint && <span className={away ? 'chip back-chip' : 'muted seasonal-tile-hint'}>{hint}</span>}
      {locked && <span className="sr-only">{lockedNote}</span>}
      {away && <span className="sr-only"> (in your Collection; can’t be worn until then, opens About this item)</span>}
    </button>
  );
}

function AboutModal({ holiday, have, campus, seasons, onClose }: { holiday: SeasonalHoliday; have: Set<string>; campus: Parameters<typeof CosmeticIcon>[0]['campus']; seasons: Seasons; onClose: () => void }) {
  const items = seasonalItems(holiday.id);
  const owned = items.some((c) => have.has(c.id));
  const st = holidayState(holiday, owned);
  // 0041: "Collected: 2026–27 · 2027–28": one line when every owned item has the same seasons, else one per item.
  const ownedItems = items.filter((c) => have.has(c.id) && seasons[c.id]?.length);
  const keys = new Set(ownedItems.map((c) => [...seasons[c.id]].sort().join(',')));
  return (
    <Modal open onClose={onClose} title={`About this item: ${holiday.name}`}>
      <div className="stack seasonal-about">
        <div className="seasonal-about-art">
          {items.map((c) => (
            <figure key={c.id}>
              <span className="about-art-wrap">
                {isNewThisYear(c) && <NewRibbon />}
                <CosmeticIcon id={c.id} size={96} campus={campus} locked={!have.has(c.id) && st.kind === 'returns'} />
              </span>
              <figcaption>
                <b>{c.name}</b>
                <span className="muted">{c.slot === 'hat' ? 'Hat' : c.slot === 'accessory' ? 'Accessory' : 'Background'}</span>
                {have.has(c.id) && <EditionStars seasons={seasons[c.id]} />}
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="seasonal-about-label">
          <span className="chip t1">{holiday.emoji} {holiday.name}</span>
          <StateChip st={st} holiday={holiday} />
        </div>
        {ownedItems.length > 0 && (
          keys.size === 1 ? (
            <p className="ed-collected"><span aria-hidden="true" className="ed-collected-star">★</span> {collectedText(seasons[ownedItems[0].id])}</p>
          ) : (
            <ul className="ed-collected-list">
              {ownedItems.map((c) => (
                <li key={c.id} className="ed-collected"><span aria-hidden="true" className="ed-collected-star">★</span> <b>{c.name}</b> · {collectedText(seasons[c.id])}</li>
              ))}
            </ul>
          )
        )}
        <p className="seasonal-about-text">{aboutFor(holiday)}</p>
        {holiday.itemAbout && (
          <ul className="seasonal-item-about">
            {items.filter((c) => holiday.itemAbout?.[c.id]).map((c) => (
              <li key={c.id}>
                <b>{c.name}:</b> {holiday.itemAbout![c.id]}
              </li>
            ))}
          </ul>
        )}
        {holiday.learnMore && (
          <a className="btn small blue seasonal-learn" href={holiday.learnMore.url} target="_blank" rel="noopener noreferrer">
            Learn more: {holiday.learnMore.label}<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        )}
        {holiday.links?.map((l) => (
          <a key={l.url} className="btn small blue seasonal-learn" href={l.url} target="_blank" rel="noopener noreferrer">
            {l.label}<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        ))}
        <p className="muted seasonal-about-fine">
          {st.kind === 'available' ? `${untilText(st.endsOn, st.daysLeft)}. Free for everyone. Yours to keep in your Collection, wearable every year during the holiday.` : st.kind === 'owned' ? `It’s in your Collection. ${outOfSeasonMessage(holiday)}` : returnsLabel(st, Date.now(), holiday) === 'Coming soon' && st.kind === 'returns' && st.next ? `Not here yet: free for everyone from ${shortDate(st.next[0])} to ${shortDate(st.next[1])}.` : `Not available right now. It returns next ${holiday.season === 'winter' ? 'winter' : 'year'}.`}
        </p>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}

function StaffSection({ title, note, items, have, draft, campus, onToggle, gold }: {
  title: string;
  note: string;
  items: typeof STAFF_COSMETICS;
  have: Set<string>;
  draft: Look;
  campus: Parameters<typeof CosmeticIcon>[0]['campus'];
  onToggle: (c: Pick<CosmeticDef, 'id' | 'slot'>) => void;
  gold?: boolean;
}) {
  const got = items.filter((c) => have.has(c.id)).length;
  return (
    <Panel title={title} tone={gold ? 'gold' : undefined} action={<span className="chip neutral">{got} / {items.length}</span>}>
      <p style={{ margin: '0 0 8px', fontSize: 14 }}>{note}</p>
      <div role="group" aria-label={title} className="tile-grid">
        {items.map((c) => {
          const locked = !have.has(c.id);
          return (
            <Tile key={c.id} multi={c.slot === 'accessory'} selected={wears(draft, c.slot, c.id)} locked={locked} onClick={() => onToggle(c)} label={c.name} hint={locked ? staffRequirementText(c.rule) : undefined}>
              <span style={{ position: 'relative', display: 'inline-block', lineHeight: 0 }}>
                <CosmeticIcon id={c.id} size={44} campus={campus} locked={locked} />
                {locked && <LockGlyph />}
              </span>
            </Tile>
          );
        })}
      </div>
    </Panel>
  );
}

function Tile({ selected, locked, away, isNew, stars, onClick, label, hint, children, multi }: {
  selected: boolean;
  /** 0042: accessories can be combined, so their tiles are checkboxes, not radios. */
  multi?: boolean;
  locked?: boolean;
  /** 0041: owned seasonal item outside its holiday's window: greyed with "Back Dec 1"; tapping explains. */
  away?: boolean;
  isNew?: boolean;
  stars?: string[];
  onClick: () => void;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const starText = collectedText(stars);
  return (
    <button
      type="button"
      role={multi ? 'checkbox' : 'radio'}
      aria-checked={selected}
      aria-disabled={locked || away || undefined}
      aria-label={locked ? `${label} (locked: ${hint})` : away ? `${label} (in your Collection, can’t be worn right now: ${hint})${starText ? `. ${starText}` : ''}` : `${label}${hint ? ` (${hint})` : ''}${isNew ? ', new this year' : ''}${starText ? `. ${starText}` : ''}`}
      onClick={onClick}
      className={`panel flat wd-tile${away ? ' away' : ''}${isNew ? ' is-new' : ''}`}
      style={{
        position: 'relative',
        margin: 0,
        padding: '8px 4px',
        cursor: locked ? 'not-allowed' : away ? 'help' : 'pointer',
        textAlign: 'center',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        background: selected ? 'var(--gold-300)' : locked || away ? 'repeating-linear-gradient(45deg, rgba(11,42,91,0.05) 0 6px, transparent 6px 12px), var(--surface)' : 'var(--surface)',
        color: selected ? 'var(--navy-900)' : 'var(--text)',
        boxShadow: selected ? '0 0 0 2px var(--gold-500)' : undefined,
      }}
    >
      {isNew && <NewRibbon />}
      {children}
      <span style={{ fontSize: 12, fontWeight: 800, lineHeight: 1.2, opacity: locked ? 0.7 : 1 }}>{label}</span>
      {stars && editionStars(stars) && <span className="ed-stars" aria-hidden="true">{editionStars(stars)}</span>}
      {hint && (away ? <span className="chip back-chip" aria-hidden="true">{hint}</span> : <span className="muted" style={{ fontSize: 11, lineHeight: 1.2 }} aria-hidden="true">{hint}</span>)}
    </button>
  );
}

/** Small pixel padlock in the corner of a locked tile. */
function LockGlyph() {
  return (
    <svg viewBox="0 0 5 6" width={18} height={22} shapeRendering="crispEdges" aria-hidden style={{ position: 'absolute', right: -8, bottom: -4 }}>
      <rect x={1} y={0} width={3} height={1} fill="#1b2340" />
      <rect x={0} y={1} width={1} height={2} fill="#1b2340" />
      <rect x={4} y={1} width={1} height={2} fill="#1b2340" />
      <rect x={0} y={2} width={5} height={4} fill="#1b2340" />
      <rect x={1} y={3} width={3} height={2} fill="#f6b93b" />
      <rect x={2} y={3} width={1} height={1} fill="#1b2340" />
    </svg>
  );
}
