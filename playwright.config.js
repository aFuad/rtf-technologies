import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  use: {
    launchOptions: {
      // An installed Chromium, for machines that cannot download the matching one.
      executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined,
    },
  },
});
