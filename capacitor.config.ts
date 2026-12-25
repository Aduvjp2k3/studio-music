import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aduvjp2k3.yourmusic',
  appName: 'YOUR MUSIC',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0D0D0E',
    allowMixedContent: true,
  },
};

export default config;
