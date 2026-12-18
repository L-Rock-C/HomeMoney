import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL || 'https://home-money-jet.vercel.app';

const config: CapacitorConfig = {
  appId: 'com.homemoney.app',
  appName: 'HomeMoney',
  webDir: 'out',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
  },
};

export default config;
