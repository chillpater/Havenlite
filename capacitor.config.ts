/**
 * Capacitor configuration for packaging Havenlite for Android (T7.5).
 * Run `npm run build && npx cap sync android` on a machine with Android SDK installed.
 */
const config = {
  appId: 'com.havenlite.miasmahold',
  appName: 'Havenlite: Miasma Hold',
  webDir: 'dist',
  android: {
    backgroundColor: '#0c1017',
    allowMixedContent: false,
  },
};

export default config;
