import { existsSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.CAPACITOR_PLATFORM_NAME === 'android') {
  const mapsDir = fileURLToPath(new URL('../android/app/src/main/assets/public/presets/maps', import.meta.url));
  if (existsSync(mapsDir)) {
    for (const name of readdirSync(mapsDir)) unlinkSync(join(mapsDir, name));
    rmdirSync(mapsDir);
  }
}
