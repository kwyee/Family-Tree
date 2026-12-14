import { describe, it, expect } from 'vitest';
import { normalizeFacebookUrl, facebookLabel } from '../src/lib/social';

// Mirrors the CHECK constraint in supabase/migrations/0011_facebook.sql.
const DB_CHECK = /^https:\/\/www\.facebook\.com\/\S+$/;

describe('normalizeFacebookUrl', () => {
  it.each([
    ['https://www.facebook.com/jane.doe', 'https://www.facebook.com/jane.doe'],
    ['https://www.facebook.com/jane.doe/', 'https://www.facebook.com/jane.doe'],
    ['http://facebook.com/jane.doe', 'https://www.facebook.com/jane.doe'],
    ['facebook.com/jane.doe', 'https://www.facebook.com/jane.doe'],
    ['m.facebook.com/jane.doe?ref=bookmarks', 'https://www.facebook.com/jane.doe'],
    ['https://fb.com/jane.doe#about', 'https://www.facebook.com/jane.doe'],
    ['  jane.doe  ', 'https://www.facebook.com/jane.doe'],
    ['@jane.doe', 'https://www.facebook.com/jane.doe'],
    [
      'https://www.facebook.com/profile.php?id=100012345678&mibextid=abc',
      'https://www.facebook.com/profile.php?id=100012345678',
    ],
    [
      'https://www.facebook.com/people/Jane-Doe/100012345678/',
      'https://www.facebook.com/people/Jane-Doe/100012345678',
    ],
  ])('%s → %s', (input, expected) => {
    const out = normalizeFacebookUrl(input);
    expect(out).toBe(expected);
    expect(out).toMatch(DB_CHECK);
  });

  it('treats blank input as no link', () => {
    expect(normalizeFacebookUrl('')).toBe('');
    expect(normalizeFacebookUrl('   ')).toBe('');
  });

  it.each([
    'https://instagram.com/jane.doe',
    'https://facebook.com.evil.example/jane',
    'https://user:pw@facebook.com/jane',
    'javascript:alert(1)',
    'ftp://facebook.com/jane',
    'facebook.com',
    'https://www.facebook.com/',
    'https://www.facebook.com/login',
    'https://www.facebook.com/sharer/sharer.php?u=x',
    'https://www.facebook.com/profile.php',
    'https://www.facebook.com/profile.php?id=abc',
    'jane doe',
    '...',
  ])('rejects %s', (input) => {
    expect(normalizeFacebookUrl(input)).toBeNull();
  });
});

describe('facebookLabel', () => {
  it('drops the scheme and www', () => {
    expect(facebookLabel('https://www.facebook.com/jane.doe')).toBe('facebook.com/jane.doe');
  });
});
