import { defineConfig, devices } from "@playwright/test";

const porta = process.env.E2E_PORT ?? "3100";
const baseURL = `http://localhost:${porta}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx tsx tests/e2e/apoio/preparar-dados.mts && npm run build && npm run start -- --port ${porta}`,
    url: baseURL,
    timeout: 240_000,
    reuseExistingServer: false,
    env: { APP_RUNTIME: "local", APP_LOCAL_DIR: ".local/e2e" },
  },
});
