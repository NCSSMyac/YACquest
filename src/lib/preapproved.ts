/**
 * 0040 Pre-approved admins (Admin → Team, YACquest Chairs only). Pure helpers, unit tested in
 * src/__tests__/preapproved0040.test.ts. The server (add_preapproved_admins) re-checks everything and is
 * the real gatekeeper; same email rule as preapproved_norm_email().
 */
import type { PreapprovedAddResult, PreapprovedAdmin, PreapprovedSkipReason } from '../types';

/** Max emails per Add (same as the server). */
export const PREAPPROVED_MAX = 200;

const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;

/** '  Jane@Example.EDU ' → 'jane@example.edu'; null when it isn't an email. */
export function normEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

export interface ParsedEmails {
  /** Valid, normalized, first occurrence order, no duplicates. */
  emails: string[];
  /** Tokens that aren't emails (as typed). */
  invalid: string[];
  /** Normalized emails that were pasted more than once (each listed once). */
  duplicates: string[];
}

/**
 * Pasted text → emails. One per line, or separated by commas, semicolons or spaces. Understands
 * "Jane Doe <jane@x.edu>" (from an email client), "mailto:" and surrounding quotes/brackets.
 */
export function parseEmailList(text: string): ParsedEmails {
  // "Name <email>" → " email " (the name would otherwise be split into invalid words)
  const flat = text.replace(/[^,;\n<>]*<([^<>]*@[^<>]*)>/g, ' $1 ');
  const tokens = flat
    .split(/[\s,;]+/)
    .map((t) => t.replace(/^mailto:/i, '').replace(/^["'(<[]+|["')>\].]+$/g, ''))
    .filter(Boolean);
  const emails: string[] = [];
  const invalid: string[] = [];
  const dup = new Set<string>();
  for (const t of tokens) {
    const e = normEmail(t);
    if (!e) invalid.push(t);
    else if (emails.includes(e)) dup.add(e);
    else emails.push(e);
  }
  return { emails, invalid, duplicates: [...dup] };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface AddSummary {
  added: number;
  promoted: number;
  alreadyListed: string[];
  alreadyAdmin: string[];
  invalid: string[];
  /** "2 added (1 is already an admin now) · 1 already on the list · 1 already admin · 1 invalid" */
  line: string;
}

/** The result line under the Add button. `localInvalid`/`localDup` = what the parser already dropped. */
export function summarizeAdd(r: PreapprovedAddResult, localInvalid: readonly string[] = [], localDup: readonly string[] = []): AddSummary {
  const by = (reason: PreapprovedSkipReason) => r.skipped.filter((s) => s.reason === reason).map((s) => s.email);
  const promoted = r.added.filter((a) => a.promoted).length;
  const alreadyListed = by('already_listed');
  const alreadyAdmin = by('already_admin');
  const invalid = [...localInvalid, ...by('invalid')];
  const dups = localDup.length + by('duplicate').length;
  const parts = [
    `${plural(r.added.length, 'added', 'added')}${promoted ? ` (${promoted} already signed up, now ${promoted === 1 ? 'an admin' : 'admins'})` : ''}`,
    alreadyListed.length ? `${alreadyListed.length} already on the list` : '',
    alreadyAdmin.length ? `${alreadyAdmin.length} already ${alreadyAdmin.length === 1 ? 'an admin' : 'admins'}` : '',
    invalid.length ? `${invalid.length} invalid` : '',
    dups ? `${plural(dups, 'duplicate')} ignored` : '',
  ].filter(Boolean);
  return { added: r.added.length, promoted, alreadyListed, alreadyAdmin, invalid, line: parts.join(' · ') };
}

/** "Nov 27, 2026" for a timestamp. */
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });

/** The status chip for one row. */
export function preapprovedStatus(a: Pick<PreapprovedAdmin, 'status' | 'usedAt'>): { label: string; tone: 'waiting' | 'pending' | 'done' | 'muted' } {
  switch (a.status) {
    case 'admin':
      return { label: a.usedAt ? `Admin ✓ (joined ${day(a.usedAt)})` : 'Admin ✓', tone: 'done' };
    case 'needs_confirm':
      return { label: 'Signed up · needs to confirm email', tone: 'pending' };
    case 'signed_up':
      return { label: 'Signed up · not promoted yet', tone: 'pending' };
    case 'removed':
      return { label: a.usedAt ? `Was promoted ${day(a.usedAt)} · no longer admin` : 'No longer admin', tone: 'muted' };
    default:
      return { label: 'Waiting for sign-up', tone: 'waiting' };
  }
}
