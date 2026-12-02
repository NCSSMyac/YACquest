import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../../api';
import type { AdminUserRow, TeamMember } from '../../api';
import { Empty, ErrorText, Loading, Modal, useToast } from '../../components/ui';
import { Accordion, Card } from '../../components/Blocks';
import { useAuth } from '../../lib/auth';
import { errorMessage, useAsync } from '../../lib/useAsync';
import { MAX_CHAIRS } from '../../config';
import { Avatar } from '../../components/Avatar';
import { parseEmailList, preapprovedStatus, summarizeAdd, PREAPPROVED_MAX, type AddSummary } from '../../lib/preapproved';
import type { PreapprovedAdmin } from '../../types';
import { AdminGuideShare } from '../../components/AdminGuideLink';

type Pick = { id: string; displayName: string; handle: string };

type SearchAction = { label: string; className?: string; onPick: (u: AdminUserRow) => void; disabled?: boolean; title?: string };

function PersonSearch({ label, actions, exclude }: { label: string; actions: SearchAction[]; exclude?: (u: AdminUserRow) => boolean }) {
  const [text, setText] = useState('');
  const list = useAsync(() => (text.trim().length >= 2 ? api.searchUsers(text.trim(), 8) : Promise.resolve([] as AdminUserRow[])), [text]);
  const rows = (list.data ?? []).filter((u) => !exclude?.(u));
  return (
    <div className="stack">
      <label className="field">
        <span>{label}</span>
        <input className="input" type="search" placeholder="Name, username or email" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {text.trim().length >= 2 && !list.loading && !rows.length && <Empty>No matches.</Empty>}
      {rows.length > 0 && (
        <ul className="list">
          {rows.map((u) => (
            <li key={u.id} className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span>{u.displayName} <span className="muted">@{u.handle}</span></span>
              <span className="btn-row">
                {actions.map((a) => (
                  <button key={a.label} className={`btn small ${a.className ?? 'ghost'}`} disabled={a.disabled} title={a.title} onClick={() => a.onPick(u)}>{a.label}</button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Team() {
  const toast = useToast();
  const nav = useNavigate();
  const { user, refresh } = useAuth();
  const team = useAsync(() => api.listTeam(), [], { live: true });
  // Staff only (0020): avatars + the Hero of the Week glow.
  const heroes = useAsync(() => api.heroBoard(), [], { live: true });
  const lookOf = (id: string) => heroes.data?.team.find((t) => t.userId === id);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [adding, setAdding] = useState<Pick | null>(null);
  const [handing, setHanding] = useState<Pick | null>(null);
  const [promoting, setPromoting] = useState<Pick | null>(null);
  const [steppingDown, setSteppingDown] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run(fn: () => Promise<void>, ok: string, done: () => void) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      toast(ok, 'success');
      done();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const chairs = team.data?.filter((m) => m.role === 'chair').length ?? 0;
  const admins = team.data?.filter((m) => m.role === 'admin').length ?? 0;
  const chairsFull = chairs >= MAX_CHAIRS;
  const fullHint = `There are already ${MAX_CHAIRS} YACquest Chairs. Someone must step down first.`;
  const openPromote = (u: Pick) => { setErr(null); setPromoting(u); };

  const handoverOk = handing && typed.trim().toLowerCase() === handing.handle.toLowerCase();

  return (
    <div className="stack">
      <AdminGuideShare onCopied={(ok) => toast(ok ? 'Guide link copied. Paste it to your new admin.' : 'Couldn’t copy. Select the link and copy it.', ok ? 'success' : 'error')} />
      <Accordion glyph="shield" title="Roles" summary={team.data ? `YACquest Chairs: ${chairs} of ${MAX_CHAIRS} · Admins: ${admins}` : 'Who can do what'}>
        {team.data && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <span className="chip t1">YACquest Chairs: {chairs} of {MAX_CHAIRS}</span>
            <span className="chip t2">Admins: {admins}</span>
          </div>
        )}
        <ul className="list" style={{ margin: 0 }}>
          <li><b>YACquest Chair</b>: can do everything: team, prizes, the action log and system settings (weekly email, reset). Up to {MAX_CHAIRS} YACquest Chairs.</li>
          <li><b>Admin</b>: a day-to-day helper. Reviews submissions, awards points, runs events and sends announcements (including email to everyone).</li>
        </ul>
      </Accordion>

      <Card glyph="people" title="Current team" action={team.data ? <span className="chip neutral">{team.data.length}</span> : undefined}>
        {team.loading && !team.data ? <Loading /> : team.error ? <ErrorText error={team.error} /> : !team.data?.length ? <Empty>No team yet.</Empty> : (
          <ul className="list">
            {team.data.map((m) => (
              <li key={m.id} className="stack" style={{ gap: 4 }}>
                <div className="spread">
                  <span className="row" style={{ gap: 8, minWidth: 0 }}>
                    {lookOf(m.id) && <Avatar id={lookOf(m.id)!.avatar} look={lookOf(m.id)!.look} campus={lookOf(m.id)!.campus} size={36} hero={lookOf(m.id)!.isHero} title={m.displayName} />}
                    <strong style={{ minWidth: 0 }}>{m.displayName} <span className="muted">@{m.handle}</span>{m.id === user?.id && <span className="muted"> (you)</span>}</strong>
                  </span>
                  <span className={`chip ${m.role === 'chair' ? 't1' : 't2'}`}>{m.role === 'chair' ? 'YACquest Chair' : 'Admin'}</span>
                </div>
                <span className="muted wrap-anywhere">{m.email}{!m.emailVerified && ' · email not confirmed'}</span>
                {m.role === 'admin' && (
                  <div className="btn-row">
                    <button className="btn small" disabled={chairsFull} title={chairsFull ? fullHint : undefined} onClick={() => openPromote(m)}>Make YACquest Chair</button>
                    <button className="btn small red" onClick={() => { setErr(null); setRemoving(m); }}>Remove admin</button>
                  </div>
                )}
                {m.role === 'admin' && chairsFull && <span className="muted" style={{ fontSize: 13 }}>{fullHint}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card glyph="userplus" title="Add someone">
        <PersonSearch
          label="Find a participant"
          exclude={(u) => u.role !== 'participant'}
          actions={[
            { label: 'Make admin', onPick: (u) => { setErr(null); setAdding(u); } },
            { label: 'Make YACquest Chair', onPick: openPromote, disabled: chairsFull, title: chairsFull ? fullHint : undefined },
          ]}
        />
        {chairsFull && <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{fullHint}</p>}
      </Card>

      <PreapprovedCard onPromoted={() => void team.reload()} />

      <Accordion glyph="crown" title="My YACquest Chair seat" summary="Step down, or hand your seat to someone">
        <div className="dash-sub" style={{ marginTop: 0 }}>Step down as YACquest Chair</div>
        <p className="muted">You become an admin. Another YACquest Chair can then remove you from the team.{chairs <= 1 && ' You’re the only YACquest Chair, so make someone else a YACquest Chair first.'}</p>
        <button className="btn red small" disabled={chairs <= 1} onClick={() => { setErr(null); setSteppingDown(true); }}>Step down as YACquest Chair</button>
        <div className="dash-sub">Hand over my YACquest Chair seat</div>
        <p className="muted">Swap places in one step: the person you pick becomes a YACquest Chair and you become an admin. Useful when all YACquest Chair seats are taken.</p>
        <PersonSearch label="Who takes your seat?" exclude={(u) => u.id === user?.id || u.role === 'chair'} actions={[{ label: 'Select', onPick: (u) => { setErr(null); setTyped(''); setHanding(u); } }]} />
      </Accordion>

      <Modal open={!!removing} onClose={() => setRemoving(null)} title="Remove admin?">
        <div className="stack">
          <p style={{ margin: 0 }}>{removing?.displayName} will go back to being a regular adventurer.</p>
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn red" disabled={busy} onClick={() => removing && run(() => api.setRole(removing.id, 'participant'), 'Admin removed.', () => { setRemoving(null); void team.reload(); })}>{busy ? 'Saving…' : 'Remove'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!adding} onClose={() => setAdding(null)} title="Make admin?">
        <div className="stack">
          <p style={{ margin: 0 }}>{adding?.displayName} (@{adding?.handle}) will be able to review submissions, award points and run events. They must have confirmed their email.</p>
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setAdding(null)}>Cancel</button>
            <button className="btn green" disabled={busy} onClick={() => adding && run(() => api.setRole(adding.id, 'admin'), 'Admin added.', () => { setAdding(null); void team.reload(); })}>{busy ? 'Saving…' : 'Make admin'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!promoting} onClose={() => setPromoting(null)} title="Make YACquest Chair?">
        <div className="stack">
          <p style={{ margin: 0 }}>{promoting?.displayName} (@{promoting?.handle}) will be able to do everything you can: manage the team, prizes, emails and the cycle reset. They must have confirmed their email. YACquest Chairs: {chairs} of {MAX_CHAIRS}.</p>
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setPromoting(null)}>Cancel</button>
            <button className="btn green" disabled={busy} onClick={() => promoting && run(() => api.setRole(promoting.id, 'chair'), 'New YACquest Chair added.', () => { setPromoting(null); void team.reload(); })}>{busy ? 'Saving…' : 'Make YACquest Chair'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={steppingDown} onClose={() => setSteppingDown(false)} title="Step down as YACquest Chair?">
        <div className="stack">
          <p style={{ margin: 0 }}>You’ll become an admin: you can still review submissions, award points and run events, but not manage the team, prizes or settings. Another YACquest Chair can remove you from the team afterwards.</p>
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setSteppingDown(false)}>Cancel</button>
            <button className="btn red" disabled={busy} onClick={() => run(() => api.stepDownChair(), 'You are now an admin.', () => { setSteppingDown(false); void refresh().then(() => nav('/admin')); })}>{busy ? 'Saving…' : 'Step down'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!handing} onClose={() => setHanding(null)} title="Hand over YACquest Chair seat?">
        <div className="stack">
          <p style={{ margin: 0 }}>{handing?.displayName} becomes a YACquest Chair and you become an admin. To confirm, type their username: <b>{handing?.handle}</b></p>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type their username" autoCapitalize="none" />
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setHanding(null)}>Cancel</button>
            <button
              className="btn red"
              disabled={busy || !handoverOk}
              onClick={() => handing && run(() => api.transferChair(handing.id), 'YACquest Chair seat handed over.', () => { setHanding(null); void refresh().then(() => nav('/admin')); })}
            >{busy ? 'Saving…' : 'Hand over'}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/**
 * 0040 "Pre-approved admins" (this whole page is YACquest Chair only, so admins never see it): paste emails, they
 * become admins automatically when they sign up and confirm their email.
 */
function PreapprovedCard({ onPromoted }: { onPromoted: () => void }) {
  const toast = useToast();
  const list = useAsync(() => api.listPreapprovedAdmins(), [], { live: true });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [summary, setSummary] = useState<AddSummary | null>(null);
  const [removing, setRemoving] = useState<PreapprovedAdmin | null>(null);
  const parsed = parseEmailList(text);
  const tooMany = parsed.emails.length > PREAPPROVED_MAX;

  async function add() {
    setBusy(true);
    setErr(null);
    setSummary(null);
    try {
      const r = parsed.emails.length ? await api.addPreapprovedAdmins(parsed.emails) : { added: [], skipped: [] };
      const sum = summarizeAdd(r, parsed.invalid, parsed.duplicates);
      setSummary(sum);
      if (sum.added) setText('');
      if (sum.promoted) onPromoted();
      void list.reload();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: PreapprovedAdmin) {
    setBusy(true);
    setErr(null);
    try {
      await api.removePreapprovedAdmin(a.email);
      toast('Removed from the list.', 'success');
      setRemoving(null);
      void list.reload();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const rows = list.data ?? [];
  return (
    <Card glyph="mail" title="Pre-approved admins" className="preapproved" action={list.data ? <span className="chip neutral">{rows.length}</span> : undefined}>
      <p className="muted preapproved-help">They become admins automatically as soon as they sign up and confirm their email.</p>
      <label className="field">
        <span>Emails (one per line or comma-separated)</span>
        <textarea className="input" rows={3} value={text} onChange={(e) => { setText(e.target.value); setSummary(null); }} placeholder={'name@ncssm.edu\nfriend@example.edu'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </label>
      <div className="btn-row preapproved-add">
        <button type="button" className="btn green small" onClick={add} disabled={busy || !text.trim() || tooMany}>{busy && !removing ? 'Adding…' : parsed.emails.length > 1 ? `Add ${parsed.emails.length} emails` : 'Add'}</button>
        {tooMany && <span className="muted" style={{ fontSize: 13 }}>At most {PREAPPROVED_MAX} at a time.</span>}
      </div>
      {summary && (
        <div className="preapproved-result" role="status">
          <b>{summary.line}</b>
          {summary.alreadyAdmin.length > 0 && <span className="muted wrap-anywhere">Already admin: {summary.alreadyAdmin.join(', ')}</span>}
          {summary.invalid.length > 0 && <span className="muted wrap-anywhere">Not an email: {summary.invalid.join(', ')}</span>}
        </div>
      )}
      <ErrorText error={!removing ? err : null} />
      {list.loading && !list.data ? <Loading lines={2} /> : list.error ? <ErrorText error={list.error} /> : rows.length === 0 ? (
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>No pre-approved emails yet.</p>
      ) : (
        <ul className="list preapproved-list">
          {rows.map((a) => {
            const st = preapprovedStatus(a);
            return (
              <li key={a.email}>
                <div className="preapproved-row">
                  <span className="preapproved-email wrap-anywhere">{a.email}</span>
                  <button type="button" className="btn small ghost" onClick={() => { setErr(null); setRemoving(a); }}>Remove<span className="sr-only"> {a.email}</span></button>
                </div>
                <span className={`chip preapproved-chip ${st.tone}`}>{st.label}</span>
                {a.displayName && <span className="muted preapproved-who">{a.displayName}{a.handle && ` @${a.handle}`}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!removing} onClose={() => setRemoving(null)} title="Remove from the list?">
        <div className="stack">
          <p style={{ margin: 0 }}><b className="wrap-anywhere">{removing?.email}</b> won’t become an admin automatically.{removing?.status === 'admin' && ' They stay an admin: remove their admin access under Current team if needed.'}</p>
          <ErrorText error={err} />
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn red" disabled={busy} onClick={() => removing && remove(removing)}>{busy ? 'Removing…' : 'Remove'}</button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
