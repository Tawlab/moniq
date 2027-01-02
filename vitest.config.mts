import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    // The app's users are in Thailand; this exposes UTC/local date mix-ups.
    env: { TZ: "Asia/Bangkok" },
  },
});
