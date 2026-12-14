import { createHash, timingSafeEqual } from 'node:crypto';

/** Shortest STATS_TOKEN accepted; anything weaker is treated as "not configured". */
export const MIN_STATS_TOKEN_LENGTH = 32;

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

/**
 * True only when `authorization` is exactly `Bearer <expected>` and `expected` is a
 * configured, long-enough token. Compares fixed-length digests in constant time.
 */
export function isAuthorizedStatsRequest(
  authorization: string | null,
  expected: string | undefined
): boolean {
  if (!expected || expected.length < MIN_STATS_TOKEN_LENGTH) return false;
  if (!authorization?.startsWith('Bearer ')) return false;
  const given = authorization.slice('Bearer '.length);
  return timingSafeEqual(digest(given), digest(expected));
}
