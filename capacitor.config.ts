import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.kantho.studio",
  appName: "Kantho Studio",
  webDir: "dist",
  server: {
    url: "https://kantho-studio-rz7q.onrender.com",
    cleartext: false,
  },
};

export default config;
