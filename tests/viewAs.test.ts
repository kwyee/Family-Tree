import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadViewAs, saveViewAs } from '../src/lib/viewAs';

describe('view-as storage', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts from your own perspective', () => {
    expect(loadViewAs('tree', 'user')).toBeNull();
  });

  it('restores the saved person', () => {
    saveViewAs('tree', 'user', 'grandma');
    expect(loadViewAs('tree', 'user')).toBe('grandma');
  });

  it('keeps trees and users apart', () => {
    saveViewAs('tree', 'user', 'grandma');
    expect(loadViewAs('other-tree', 'user')).toBeNull();
    expect(loadViewAs('tree', 'other-user')).toBeNull();
  });

  it('clears when going back to yourself', () => {
    saveViewAs('tree', 'user', 'grandma');
    saveViewAs('tree', 'user', null);
    expect(loadViewAs('tree', 'user')).toBeNull();
  });

  it('falls back quietly when storage is blocked', () => {
    const blocked = (): never => {
      throw new Error('blocked');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(() => saveViewAs('tree', 'user', 'grandma')).not.toThrow();
    expect(loadViewAs('tree', 'user')).toBeNull();
  });
});
