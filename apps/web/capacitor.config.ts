import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.caroba.rpg',
  appName: 'Caroba RPG',
  webDir: 'dist',
  server: { androidScheme: 'http' }
};

export default config;
