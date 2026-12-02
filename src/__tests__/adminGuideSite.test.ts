/**
 * The standalone Admin guide (public/guide/, published at /YACquest/guide/):
 * - TOC snapshot (section order and titles),
 * - every TOC link and every problem card's "Related" link points to a guide section anchor that exists,
 * - at least 20 troubleshooting cards, each with the six parts and a known area,
 * - nothing that looks like a secret or a personal email address (the page is public),
 * - only relative, local assets (no external requests).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ADMIN_GUIDE_URL } from '../components/AdminGuideLink';

const GUIDE = new URL('../../public/guide/', import.meta.url);
const html = readFileSync(new URL('index.html', GUIDE), 'utf8');
const js = readFileSync(new URL('guide.js', GUIDE), 'utf8');
const css = readFileSync(new URL('guide.css', GUIDE), 'utf8');

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
/** Section and subsection anchors: <section class="doc" id="…"> and <div class="sub" id="…">. */
const sectionAnchors = new Set([...html.matchAll(/<(?:section|div) class="(?:doc|sub)" id="([^"]+)"/g)].map((m) => m[1]));
const tocHtml = html.slice(html.indexOf('<nav id="toc"'), html.indexOf('</nav>', html.indexOf('<nav id="toc"')));
const toc = [...tocHtml.matchAll(/<li data-for="([^"]+)"><a href="#([^"]+)">(?:<span[^>]*>[^<]*<\/span>)?([^<]+)<\/a>/g)].map((m) => ({
  dataFor: m[1],
  href: m[2],
  title: m[3].replace(/&amp;/g, '&').trim(),
}));
const problems = [...html.matchAll(/<article class="problem" id="([^"]+)" data-area="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => ({
  id: m[1],
  area: m[2],
  body: m[3],
  title: (m[3].match(/<h3[^>]*>([\s\S]*?)<\/h3>/) ?? [, ''])[1].replace(/<[^>]+>/g, '').trim(),
  related: [...(m[3].match(/<ul class="related">([\s\S]*?)<\/ul>/) ?? [, ''])[1].matchAll(/href="#([^"]+)"/g)].map((r) => r[1]),
}));

describe('Admin guide site: table of contents', () => {
  it('matches the snapshot (sections in order)', () => {
    expect(toc.map((t) => `${t.href} · ${t.title}`)).toMatchSnapshot();
  });
  it('every TOC link points to an element that exists', () => {
    expect(toc.length).toBeGreaterThan(10);
    for (const t of toc) {
      expect(t.dataFor, t.href).toBe(t.href);
      expect(ids.has(t.href), `#${t.href}`).toBe(true);
    }
  });
  it('every guide section is in the TOC and ends with "Back to top"', () => {
    const sections = [...html.matchAll(/<section class="doc" id="([^"]+)"[\s\S]*?<\/section>/g)];
    expect(sections.length).toBeGreaterThanOrEqual(15);
    for (const [block, id] of sections) {
      expect(toc.some((t) => t.href === id), `#${id} in TOC`).toBe(true);
      expect(block, id).toContain('href="#top"');
    }
  });
});

describe('Admin guide site: troubleshooting cards', () => {
  it('has at least 20 problems with unique ids', () => {
    expect(problems.length).toBeGreaterThanOrEqual(20);
    expect(new Set(problems.map((p) => p.id)).size).toBe(problems.length);
  });
  it('every problem has the six parts and a known area', () => {
    const areas = ['emails', 'events', 'points', 'wardrobe', 'accounts', 'prizes', 'technical'];
    for (const p of problems) {
      expect(areas, p.id).toContain(p.area);
      expect(p.id.startsWith('fix-'), p.id).toBe(true);
      expect(p.title.length, p.id).toBeGreaterThan(5);
      for (const h of ['What you’re seeing', 'Why it happens', 'Who/what is affected', 'How to fix it', 'How to check it’s fixed', 'Related']) {
        expect(p.body, `${p.id}: ${h}`).toContain(`<h4>${h}</h4>`);
      }
      expect(p.body, `${p.id}: numbered steps`).toContain('<ol class="fix-steps">');
    }
  });
  it('every "Related" link points to an existing guide section anchor', () => {
    for (const p of problems) {
      expect(p.related.length, `${p.id} has related links`).toBeGreaterThan(0);
      for (const r of p.related) expect(sectionAnchors.has(r), `${p.id} → #${r}`).toBe(true);
    }
  });
  it('every in-page link anywhere points to an element that exists', () => {
    const links = [...html.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);
    for (const l of links) expect(ids.has(l), `#${l}`).toBe(true);
  });
  it('covers the problems admins asked about', () => {
    const titles = problems.map((p) => p.title.toLowerCase()).join('\n');
    for (const s of ['emails aren’t going out', 'opens or clicks', 'confirmation email', 'red “confirm your email” bar', 'make someone an admin',
      'pre-approved', 'glitch', 'showing as live', 'password', 'door mode', 'coffee pass', 'delete an event', 'announcement by mistake',
      '“all members”', 'unsubscribed', 'bounced', 'greyed out', 'isn’t showing up', 'wrong points', 'piling up', 'weekly report',
      'scoreboard', 'prize winner', 'email health', 'database updates']) {
      expect(titles, s).toContain(s);
    }
  });
});

describe('Admin guide site: public and self-contained', () => {
  it('contains no email addresses, keys or secrets', () => {
    for (const src of [html, js]) {
      expect(src).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/); // no email addresses at all
      expect(src).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/); // JWT / anon or service keys
      expect(src).not.toMatch(/\.supabase\.co/); // no project URL
      expect(src).not.toMatch(/sk_|service_role/i);
    }
  });
  it('loads nothing from other sites', () => {
    const refs = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1]);
    for (const r of refs) expect(r, r).not.toMatch(/^(https?:)?\/\//);
    expect(css).not.toMatch(/url\((['"]?)(https?:)?\/\//);
    expect(js).not.toMatch(/fetch\(\s*['"]https?:/);
  });
  it('the app links to it next to its own index.html', () => {
    expect(ADMIN_GUIDE_URL.endsWith('guide/')).toBe(true);
  });
});
