/**
 * Facebook profile links. We only store a URL (no Graph API): Facebook's API can't
 * look up other people's profiles, so a link is the useful, policy-safe option.
 */

const FACEBOOK_HOSTS: ReadonlySet<string> = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'web.facebook.com',
  'fb.com',
  'www.fb.com',
]);

/** First path segments that are Facebook pages, not profiles. */
const NON_PROFILE_PATHS: ReadonlySet<string> = new Set([
  'login',
  'login.php',
  'home.php',
  'sharer',
  'sharer.php',
  'share',
  'dialog',
  'help',
  'settings',
]);

/** Facebook usernames: letters, digits and periods (https://www.facebook.com/help/105399436216001). */
const USERNAME_RE = /^@?([A-Za-z0-9.]+)$/;

const CANONICAL_ORIGIN = 'https://www.facebook.com';

/**
 * Turns what a user pastes (a profile URL in any common form, or a bare username)
 * into one canonical `https://www.facebook.com/...` link, without tracking params.
 *
 * Returns '' for blank input (no link), or null when the input is not a Facebook
 * profile link. The output always matches the DB check in 0011_facebook.sql.
 */
export function normalizeFacebookUrl(input: string): string | null {
  const raw = input.trim();
  if (raw === '') return '';

  const username = USERNAME_RE.exec(raw)?.[1];
  if (username !== undefined && !/\.(com|me)$/i.test(username)) {
    return /[A-Za-z0-9]/.test(username) ? `${CANONICAL_ORIGIN}/${username}` : null;
  }

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username !== '' || url.password !== '' || url.port !== '') return null;
  if (!FACEBOOK_HOSTS.has(url.hostname.toLowerCase())) return null;

  const path = url.pathname.replace(/\/+$/, '');
  const first = path.split('/')[1]?.toLowerCase() ?? '';
  if (first === '' || NON_PROFILE_PATHS.has(first)) return null;

  // Numeric-id profiles keep their only meaningful query param.
  if (first === 'profile.php') {
    const id = url.searchParams.get('id');
    return id !== null && /^\d+$/.test(id) ? `${CANONICAL_ORIGIN}/profile.php?id=${id}` : null;
  }
  return `${CANONICAL_ORIGIN}${path}`;
}

/** Short display text for a canonical link, e.g. "facebook.com/jane.doe". */
export function facebookLabel(url: string): string {
  return url.replace(/^https:\/\/www\./, '');
}
