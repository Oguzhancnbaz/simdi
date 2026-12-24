import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.simdi.reminder',
  appName: 'Şimdi',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#F8F7F4',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_simdi',
      iconColor: '#EA580C',
    },
  },
};

export default config;
