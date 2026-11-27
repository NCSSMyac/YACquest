/** 0040 Pre-approved admins: email parsing, result summary, status labels, and the demo (mock) mirror of the RPCs. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/mock';
import { normEmail, parseEmailList, preapprovedStatus, summarizeAdd } from '../lib/preapproved';
import { describeAction } from '../lib/actionText';
import { isVerified } from '../lib/quickstart';

const { load, setSession } = api.__test;
const asUser = (handle: string) => setSession(load().users.find((u) => u.handle === handle)!.id);
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code);
const tokenFor = (email: string) => {
  const m = (load().messages ?? []).filter((x) => x.kind === 'verify_email' && x.email === email).slice(-1)[0];
  return m?.text.match(/#\/verify\?t=([0-9a-f]+)/)?.[1] ?? '';
};
const signup = (handle: string, email: string) =>
  api.signup({ handle, displayName: `${handle[0].toUpperCase()}${handle.slice(1)}`, email, password: 'password1', campus: 'unc', avatar: 'yak', acceptedRules: true });

describe('0040 parseEmailList', () => {
  it('one per line, commas, semicolons, spaces; trims and lower-cases', () => {
    expect(parseEmailList('  Ann@Example.EDU\nbo@x.org, cy@y.io;dee@z.com   eve@w.net ').emails).toEqual(['ann@example.edu', 'bo@x.org', 'cy@y.io', 'dee@z.com', 'eve@w.net']);
  });
  it('dedupes case-insensitively (first one wins) and reports duplicates once', () => {
    const r = parseEmailList('a@x.org\nA@X.org, a@x.org b@x.org');
    expect(r.emails).toEqual(['a@x.org', 'b@x.org']);
    expect(r.duplicates).toEqual(['a@x.org']);
  });
  it('invalid tokens are kept as typed', () => {
    const r = parseEmailList('ok@x.org, nope, @x.org, a@b, x@y.');
    expect(r.emails).toEqual(['ok@x.org']);
    expect(r.invalid).toEqual(['nope', '@x.org', 'a@b', 'x@y']);
  });
  it('understands "Name <email>", mailto: and quotes/brackets', () => {
    const r = parseEmailList('Jane Doe <Jane@X.org>, "Bo Q" <bo@y.org>\nmailto:cy@z.org\n"dee@w.org"\n(eve@v.org)');
    expect(r.emails).toEqual(['jane@x.org', 'bo@y.org', 'cy@z.org', 'dee@w.org', 'eve@v.org']);
    expect(r.invalid).toEqual([]);
  });
  it('empty / whitespace → nothing', () => {
    expect(parseEmailList('  \n , ; ')).toEqual({ emails: [], invalid: [], duplicates: [] });
  });
  it('normEmail matches the server rule', () => {
    expect(normEmail('  A@B.CO ')).toBe('a@b.co');
    expect(normEmail('a b@c.d')).toBeNull();
    expect(normEmail(`${'a'.repeat(250)}@b.co`)).toBeNull();
  });
});

describe('0040 summarizeAdd + status labels', () => {
  it('summary line', () => {
    const s = summarizeAdd(
      { added: [{ email: 'a@x.org', promoted: true }, { email: 'b@x.org', promoted: false }], skipped: [{ email: 'c@x.org', reason: 'already_listed' }, { email: 'd@x.org', reason: 'already_admin' }, { email: 'zz', reason: 'invalid' }] },
      ['nope'],
      ['a@x.org'],
    );
    expect(s.line).toBe('2 added (1 already signed up, now an admin) · 1 already on the list · 1 already an admin · 2 invalid · 1 duplicate ignored');
    expect(s.invalid).toEqual(['nope', 'zz']);
    expect(summarizeAdd({ added: [], skipped: [] }).line).toBe('0 added');
  });
  it('status labels', () => {
    expect(preapprovedStatus({ status: 'waiting' }).label).toBe('Waiting for sign-up');
    expect(preapprovedStatus({ status: 'needs_confirm' }).label).toBe('Signed up · needs to confirm email');
    expect(preapprovedStatus({ status: 'admin', usedAt: '2026-12-02T15:00:00Z' }).label).toBe('Admin ✓ (joined Dec 2, 2026)');
  });
  it('log sentences', () => {
    expect(describeAction({ id: 1, actorName: '', action: 'role_changed', targetName: 'Ann', details: { from: 'participant', to: 'admin', reason: 'pre-approved' }, createdAt: '' })).toBe('Ann became an admin (pre-approved, email confirmed)');
    expect(describeAction({ id: 2, actorName: 'Iesha L.', action: 'preapproved_admins_added', details: { count: 3, promoted: 1 }, createdAt: '' })).toBe('Iesha L. pre-approved 3 emails as admins (1 promoted right away)');
  });
});

describe('0040 demo backend (mirrors the RPCs)', () => {
  beforeEach(async () => {
    await api.resetDemoData();
  });
  afterEach(() => vi.useRealTimers());

  it('chair only', async () => {
    asUser('yak001');
    expect(await code(api.listPreapprovedAdmins())).toBe('forbidden');
    expect(await code(api.addPreapprovedAdmins(['x@example.edu']))).toBe('forbidden');
    asUser('admin');
    expect(await code(api.removePreapprovedAdmin('x@example.edu'))).toBe('forbidden');
  });

  it('add: normalize, dedupe, skip staff, promote someone already verified; verify promotes later', async () => {
    const verified = load().users.find((u) => u.role === 'participant' && isVerified(u))!;
    await signup('pending40', 'pending40@example.edu'); // signed up, not confirmed
    asUser('iesha');
    const r = await api.addPreapprovedAdmins([' New40@Example.edu', 'new40@example.edu', 'bad', 'Pending40@example.edu', verified.email.toUpperCase(), 'iesha.landis.yac@ncssm.edu']);
    expect(r.added).toEqual([
      { email: 'new40@example.edu', promoted: false },
      { email: 'pending40@example.edu', promoted: false },
      { email: verified.email.toLowerCase(), promoted: true },
    ]);
    expect(r.skipped.map((x) => x.reason)).toEqual(['duplicate', 'invalid', 'already_admin']);
    expect(load().users.find((u) => u.id === verified.id)!.role).toBe('admin');
    expect(load().notifications.some((n) => n.userId === verified.id && n.title === 'You’re now a YACquest admin')).toBe(true);
    const list = await api.listPreapprovedAdmins();
    expect(Object.fromEntries(list.map((a) => [a.email, a.status]))).toEqual({ 'new40@example.edu': 'waiting', 'pending40@example.edu': 'needs_confirm', [verified.email.toLowerCase()]: 'admin' });
    // confirming the email promotes
    expect((await api.verifyEmail(tokenFor('pending40@example.edu'))).status).toBe('verified');
    const p = load().users.find((u) => u.handle === 'pending40')!;
    expect(p.role).toBe('admin');
    expect(load().preapproved!.find((x) => x.email === 'pending40@example.edu')).toMatchObject({ usedBy: p.id });
    const log = load().actions.filter((a) => a.action === 'role_changed' && a.targetName === p.displayName);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actorName: '', details: { reason: 'pre-approved', to: 'admin' } });
    // remove never demotes
    asUser('iesha');
    await api.removePreapprovedAdmin('PENDING40@example.edu');
    expect(load().users.find((u) => u.id === p.id)!.role).toBe('admin');
    expect((await api.listPreapprovedAdmins()).map((a) => a.email)).not.toContain('pending40@example.edu');
  });

  it('an unconfirmed sign-up is not promoted', async () => {
    asUser('iesha');
    await api.addPreapprovedAdmins(['late40@example.edu']);
    await signup('late40', 'late40@example.edu');
    expect(load().users.find((u) => u.handle === 'late40')!.role).toBe('participant');
    asUser('iesha');
    expect((await api.listPreapprovedAdmins())[0].status).toBe('needs_confirm');
  });
});
