import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  cache: { dir: './.vitest-cache' },
  test: { exclude: [...configDefaults.exclude, '**/.codex-backups/**', '**/.codex-audit/**', '**/recovery-backup-before-fix/**', '**/opencode/**'] },
});
