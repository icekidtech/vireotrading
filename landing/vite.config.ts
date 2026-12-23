import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Where the product app lives. Sign-in and sign-up links point there. Required: no silent default,
  // so a build can never ship links to the wrong place.
  const appUrl = loadEnv(mode, ".", "VITE_").VITE_APP_URL;
  if (!appUrl) {
    throw new Error("VITE_APP_URL is not set. Copy .env.example to .env.local and set it.");
  }
  try {
    const parsed = new URL(appUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("bad protocol");
  } catch {
    throw new Error(`VITE_APP_URL must be an http(s) URL, got "${appUrl}".`);
  }

  return {
    build: { target: "es2022", cssCodeSplit: false, sourcemap: false },
  };
});
