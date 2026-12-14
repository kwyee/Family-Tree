import { describe, it, expect } from 'vitest';
import { isAuthorizedStatsRequest } from '../src/lib/stats-auth';

const TOKEN = 'a'.repeat(64);

describe('isAuthorizedStatsRequest', () => {
  it('accepts the exact bearer token', () => {
    expect(isAuthorizedStatsRequest(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
  });

  it('rejects a missing header', () => {
    expect(isAuthorizedStatsRequest(null, TOKEN)).toBe(false);
  });

  it('rejects a wrong token', () => {
    expect(isAuthorizedStatsRequest(`Bearer ${'b'.repeat(64)}`, TOKEN)).toBe(false);
  });

  it('rejects the token without the Bearer scheme', () => {
    expect(isAuthorizedStatsRequest(TOKEN, TOKEN)).toBe(false);
  });

  it('rejects everything when the token is not configured', () => {
    expect(isAuthorizedStatsRequest('Bearer ', undefined)).toBe(false);
    expect(isAuthorizedStatsRequest('Bearer ', '')).toBe(false);
  });

  it('rejects everything when the configured token is too short', () => {
    expect(isAuthorizedStatsRequest('Bearer short', 'short')).toBe(false);
  });
});
