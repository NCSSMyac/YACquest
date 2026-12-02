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
