/**
 * Link to the standalone Admin guide (public/guide/, published with the app at /YACquest/guide/).
 * A plain page outside the app (no login, works from any link), so it opens in a new tab with a real URL,
 * not a hash route. BASE_URL is './' in builds, so this resolves next to the app's index.html.
 */
export const ADMIN_GUIDE_URL = `${import.meta.env.BASE_URL}guide/`;

/** "📖 Admin guide" tile for the Admin dashboard and Admin → System. */
export function AdminGuideTile({ blurb = 'How-tos and fixes for common problems' }: { blurb?: string }) {
  return (
    <a className="guide-tile" href={ADMIN_GUIDE_URL} target="_blank" rel="noopener">
      <span className="guide-tile-emoji" aria-hidden="true">📖</span>
      <span className="guide-tile-text">
        <b className="guide-tile-title">Admin guide</b>
        <span className="guide-tile-blurb">{blurb}</span>
      </span>
      <span className="guide-tile-go" aria-hidden="true">↗</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** Small "📖 Guide" button for the header on every admin page. */
export function AdminGuideButton() {
  return (
    <a className="btn small ghost guide-btn" href={ADMIN_GUIDE_URL} target="_blank" rel="noopener" title="Admin guide: how-tos and fixes (opens in a new tab)" aria-label="Admin guide (opens in a new tab)">
      <span aria-hidden="true">📖</span>
      <span className="guide-btn-text" aria-hidden="true">Guide</span>
    </a>
  );
}

/** The guide's full web address (to paste into an email or chat for a new admin). */
export function adminGuideAbsoluteUrl(): string {
  try {
    return new URL(ADMIN_GUIDE_URL, window.location.href.split('#')[0]).href;
  } catch {
    return 'https://ncssmyac.github.io/YACquest/guide/';
  }
}

/** Team page: the guide tile plus a "Copy link" button so new admins can be sent the guide. */
export function AdminGuideShare({ onCopied }: { onCopied?: (ok: boolean) => void }) {
  const url = adminGuideAbsoluteUrl();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      onCopied?.(true);
    } catch {
      onCopied?.(false);
    }
  };
  return (
    <div className="stack guide-share" style={{ gap: 8 }}>
      <AdminGuideTile blurb="Everything an admin does, and fixes for common problems. Send it to every new admin." />
      <div className="guide-share-row">
        <code className="guide-share-url wrap-anywhere">{url}</code>
        <button type="button" className="btn small navy" onClick={copy}>Copy link</button>
      </div>
    </div>
  );
}
