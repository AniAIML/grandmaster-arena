import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.grandmasterarena.app",
  appName: "Grandmaster Arena",
  webDir: "public",
  server: {
    url: "http://16.178.217.215",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
