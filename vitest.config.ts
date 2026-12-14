import { configDefaults, defineConfig } from 'vitest/config';

// Default export is required by Vitest's config loader (exception to the named-exports rule).
export default defineConfig({
  test: {
    // Other Claude sessions keep git worktrees (full repo copies) under .claude/worktrees/;
    // their tests belong to those branches, not this checkout.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
